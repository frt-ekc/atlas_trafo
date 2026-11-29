-- =====================================================================
-- Yük testi: sentetik çalışanları N katına çıkarır (YALNIZCA YEREL)
--
-- Önce: supabase db reset --local, sonra veri/sentetik/yukle.sql (180 kişilik Ekim verisi).
-- Bu betik her sentetik çalışanı (8 haneli sicil) N-1 kez kopyalar: çalışan, kart, vardiya planı,
-- izin, İSG belgesi, PDKS okutması ve kanıt kaydı (kapı, yemekhane, servis). Seed'in 4 haneli
-- demo kişileri ve geçici kart zimmetleri kopyalanmaz.
--   * Kopya k'nin sicili ve kart numarası 'Y<k>-' önekiyle başlar (ör. Y3-20180014).
--   * Kopya k'nin bütün okutmaları k × 13 saniye sonraya kaydırılır: kart paylaşımı eşiği
--     (ayar.kart_paylasim_sn = 5) altında kalıp sahte "kart paylaşımı" uyarısı üretmesinler.
--   * Kopyalar aynı departmanlardadır: departmanlar 10 kat büyür (amirin gördüğü satır da 10 kat).
--
-- Çalıştırma (repo kökünden):
--   psql "$YEREL_DB_URL" -v ON_ERROR_STOP=1 -v kat=10 -v onay=yerel -f supabase/scripts/yuk_testi_cogalt.sql
-- -v onay=yerel verilmezse hiçbir şey yazmadan durur. Canlıda ya da sunum projesinde ASLA çalıştırılmaz.
-- Tek işlemdir; hata olursa hiçbir şey yazılmaz.
-- =====================================================================
\set ON_ERROR_STOP on
\if :{?onay}
\else
    \echo 'DUR: -v onay=yerel verilmedi. Bu betik yalnızca yerel yük testi içindir.'
    \quit
\endif
\if :{?kat}
\else
    \set kat 10
\endif

begin;
select set_config('yuk.onay', :'onay', true), set_config('yuk.kat', :'kat', true);

do $$
begin
    if current_setting('yuk.onay') <> 'yerel' then
        raise exception 'DUR: onay=yerel değil.';
    end if;
    if exists (select 1 from pdks.calisan where sicil_no like 'Y%-%') then
        raise exception 'DUR: kopyalar zaten var (sicili Y ile başlayan çalışan). Önce supabase db reset --local.';
    end if;
    if not exists (select 1 from pdks.calisan where sicil_no ~ '^\d{8}$') then
        raise exception 'DUR: sentetik veri yok. Önce veri/sentetik/yukle.sql yüklenmeli.';
    end if;
end $$;

-- Kopya numaraları 1 .. kat-1
create temp table kopya on commit drop as
select k from generate_series(1, current_setting('yuk.kat')::int - 1) k;

-- 1) Çalışanlar ve eşleme
create temp table calisan_eslem (eski_id bigint, yeni_id bigint, k int) on commit drop;
with yeni as (
    insert into pdks.calisan (sicil_no, ad, soyad, departman_id, ise_giris_tarihi, isten_cikis_tarihi, aktif)
    select 'Y' || k.k || '-' || c.sicil_no, c.ad, c.soyad, c.departman_id, c.ise_giris_tarihi, c.isten_cikis_tarihi, c.aktif
    from pdks.calisan c cross join kopya k
    where c.sicil_no ~ '^\d{8}$'
    returning id, sicil_no
)
insert into calisan_eslem
select c.id, y.id, substring(y.sicil_no from '^Y(\d+)-')::int
from yeni y join pdks.calisan c on c.sicil_no = substring(y.sicil_no from '^Y\d+-(.*)$');

-- 2) Kartlar ve kart numarası eşlemesi
create temp table kart_eslem (eski_no text, yeni_no text, k int) on commit drop;
insert into pdks.kart (kart_no, calisan_id, durum, iptal_nedeni, verilis_tarihi, iptal_zamani, iptal_eden_id, tanimlayan_id)
select 'Y' || e.k || '-' || t.kart_no, e.yeni_id, t.durum, t.iptal_nedeni, t.verilis_tarihi, t.iptal_zamani, t.iptal_eden_id, t.tanimlayan_id
from pdks.kart t join calisan_eslem e on e.eski_id = t.calisan_id;
insert into kart_eslem
select t.kart_no, 'Y' || e.k || '-' || t.kart_no, e.k
from pdks.kart t join calisan_eslem e on e.eski_id = t.calisan_id;

-- 3) Vardiya planı, izin, İSG belgesi
insert into pdks.vardiya_plani (calisan_id, tarih, vardiya_id, geriye_donuk, ik_onay_durumu, giren_id, aciklama)
select e.yeni_id, p.tarih, p.vardiya_id, p.geriye_donuk, p.ik_onay_durumu, p.giren_id, p.aciklama
from pdks.vardiya_plani p join calisan_eslem e on e.eski_id = p.calisan_id;

insert into pdks.izin (calisan_id, tur, baslangic, bitis, aciklama, giren_id)
select e.yeni_id, i.tur, i.baslangic, i.bitis, i.aciklama, i.giren_id
from pdks.izin i join calisan_eslem e on e.eski_id = i.calisan_id
where i.iptal_zamani is null;

insert into pdks.isg_belge (calisan_id, tur, gecerlilik_bitis, belge_no, giren_id)
select e.yeni_id, b.tur, b.gecerlilik_bitis, b.belge_no, b.giren_id
from pdks.isg_belge b join calisan_eslem e on e.eski_id = b.calisan_id;

-- 4) Okutmalar: aynı aktarım, kopya kartı, k × 13 sn sonra
insert into pdks.ham_okutma (aktarim_id, okuyucu_id, kart_no, okutma_zamani, yon)
select h.aktarim_id, h.okuyucu_id, m.yeni_no, h.okutma_zamani + make_interval(secs => 13 * m.k), h.yon
from pdks.ham_okutma h join kart_eslem m on m.eski_no = h.kart_no;

insert into pdks.kanit_kaydi (aktarim_id, okuyucu_id, kaynak, kart_no, okutma_zamani, yon)
select h.aktarim_id, h.okuyucu_id, h.kaynak, m.yeni_no, h.okutma_zamani + make_interval(secs => 13 * m.k), h.yon
from pdks.kanit_kaydi h join kart_eslem m on m.eski_no = h.kart_no;

do $$
declare
    v_calisan bigint; v_aktif bigint; v_plan bigint; v_ham bigint; v_kanit bigint;
begin
    select count(*), count(*) filter (where aktif) into v_calisan, v_aktif from pdks.calisan;
    select count(*) into v_plan from pdks.vardiya_plani;
    select count(*) into v_ham from pdks.ham_okutma;
    select count(*) into v_kanit from pdks.kanit_kaydi;
    raise notice 'Yük testi verisi: % çalışan (% aktif), % vardiya planı, % PDKS okutması, % kanıt kaydı.',
        v_calisan, v_aktif, v_plan, v_ham, v_kanit;
end $$;

commit;
analyze;
