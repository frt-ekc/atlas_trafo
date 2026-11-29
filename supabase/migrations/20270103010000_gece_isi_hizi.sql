-- =====================================================================
-- Gece işinin hızı (T-24)
--
-- Sorun: 2000 çalışanlık yük testinde bir iş günü 1–4 dakika sürüyordu; firmanın gerçek ölçeğinde
-- (~190 çalışan) ~3 saniye. Süre çalışan sayısından çok daha hızlı büyüyor (10 kat çalışan → ~28 kat süre).
-- Sebep: "bu kart kimin?" (okutma_sahibi) sorusu her okutma için bir kez değil,
--   * gün kayıtlarında (okut adımı) her plan × penceredeki her okutma için,
--   * calisan_pdks_okuyucusu'nda her çalışan × 16 günlük bütün okutmalar için
-- soruluyordu.
--
-- Çözüm (sonuçlar birebir aynı; yalnızca hız değişir):
--   1. gece_isi_gun_kayitlari: penceredeki okutmaların sahibi bir kez bulunur (sahipli), sonra
--      çalışanla eşleştirilir. Fonksiyonun geri kalanı 20261222010000_arife.sql'deki son hâliyle aynı.
--   2. calisan_pdks_okuyucusu: bütün okutmalar yerine yalnızca çalışanın kartları (asıl ve zimmetli
--      geçici kartlar) aranır; ham_okutma(kart_no, okutma_zamani) indeksi kullanılır. Sahiplik yine
--      okutma_sahibi ile denetlenir (iptal kart, zimmet zamanı aynı kurallarla).
--   3. ham_okutma(okutma_zamani) indeksi: zaman penceresi araması tablonun tamamını taramaz.
--
-- Kalıcı test: supabase/tests/gece_isi_hizi_testi.sql (eski ve yeni sürüm aynı gün kayıtlarını üretir)
-- Ölçüm: docs/yuk_testi.md
-- =====================================================================

create index if not exists ham_okutma_zaman on pdks.ham_okutma (okutma_zamani);

-- ---------------------------------------------------------------------
-- 1. Gün kayıtları: okutmanın sahibi bir kez
-- ---------------------------------------------------------------------
create or replace function pdks.gece_isi_gun_kayitlari(p_gun date, p_gece_isi_id bigint)
returns integer
language plpgsql
set search_path = pdks, pg_temp
as $$
declare
    v_n integer;
begin
    with plan as (
        select vp.calisan_id, vp.vardiya_id, vt.pencere_once_dk, vt.pencere_sonra_dk,
               (p_gun + vt.baslangic) at time zone 'Europe/Istanbul' as bas,
               (p_gun + case when vt.gece_yarisini_asar then 1 else 0 end + vt.bitis) at time zone 'Europe/Istanbul' as bit,
               (pdks.vardiya_araligi(vp.vardiya_id, p_gun)).p_bit as planli_bit
        from pdks.vardiya_plani vp
        join pdks.vardiya_tanim vt on vt.id = vp.vardiya_id
        -- O gün işte miydi? (aktif alanı çıkış girilince hemen false olur; tarih son günü de kapsar)
        join pdks.calisan c on c.id = vp.calisan_id
                           and p_gun >= c.ise_giris_tarihi
                           and (c.isten_cikis_tarihi is null or p_gun <= c.isten_cikis_tarihi)
        where vp.tarih = p_gun
          -- İK onayı bekleyen ya da reddedilmiş geriye dönük plan hesapta kullanılmaz
          and vp.ik_onay_durumu in ('gerekmez', 'onaylandi')
          and not exists (select 1 from pdks.gun_kaydi g where g.calisan_id = vp.calisan_id and g.is_gunu = p_gun)
    ), tam as (
        select p.* from plan p
        where pdks.pdks_verisi_tam_mi(p.bas - make_interval(mins => p.pencere_once_dk),
                                      p.bit + make_interval(mins => p.pencere_sonra_dk))
    ), pencere as (
        -- T-24: bütün planların penceresini kapsayan tek aralık
        select min(p.bas - make_interval(mins => p.pencere_once_dk)) as bas,
               max(p.bit + make_interval(mins => p.pencere_sonra_dk)) as bit
        from tam p
    ), sahipli as materialized (
        -- T-24: her okutmanın sahibi BİR KEZ bulunur (eskiden plan × okutma kadar soruluyordu)
        select h.id, h.okutma_zamani, h.yon, pdks.okutma_sahibi(h.kart_no, h.okutma_zamani) as sahip
        from pencere w
        join pdks.ham_okutma h on h.okutma_zamani between w.bas and w.bit
    ), okut as (
        select p.calisan_id,
               min(h.okutma_zamani) filter (where h.yon is distinct from 'cikis') as giris,
               max(h.okutma_zamani) filter (where h.yon is distinct from 'giris') as cikis
        from tam p
        join sahipli h
          on h.sahip = p.calisan_id
         and h.okutma_zamani between p.bas - make_interval(mins => p.pencere_once_dk)
                                 and p.bit + make_interval(mins => p.pencere_sonra_dk)
        where not pdks.okutma_gecersiz_mi(h.id)
        group by p.calisan_id
    ), durumlu as (
        select t.calisan_id, t.vardiya_id, t.bas, t.planli_bit, o.giris,
               case when o.giris is null or o.cikis > o.giris then o.cikis end as cikis,
               (select i.tur from pdks.izin i
                where i.calisan_id = t.calisan_id and p_gun between i.baslangic and i.bitis
                  and i.iptal_zamani is null
                order by i.id limit 1) as izin_turu,
               -- Resmi tatil yalnızca hiç okutma yoksa "tatil"dir; okutma varsa çalışılmış gün işlenir
               -- (arifede 13:00'te ya da sonra başlayan vardiya da tatildir)
               (exists (select 1 from pdks.resmi_tatil r where r.tarih = p_gun and not r.yarim_gun)
                   or t.bas >= pdks.arife_siniri(p_gun)) is true
                   and o.giris is null and o.cikis is null as tatil
        from tam t
        left join okut o on o.calisan_id = t.calisan_id
    )
    insert into pdks.gun_kaydi (calisan_id, is_gunu, vardiya_id, planli_baslangic, planli_bitis,
                                giris_zamani, cikis_zamani, giris_kaynagi, cikis_kaynagi,
                                durum, hesap_tamam, gece_isi_id)
    select d.calisan_id, p_gun, d.vardiya_id, d.bas, d.planli_bit,
           d.giris, d.cikis,
           case when d.giris is not null then 'pdks' end,
           case when d.cikis is not null then 'pdks' end,
           case when d.izin_turu = 'rapor' then 'raporlu'
                when d.izin_turu is not null then 'izinli'
                when d.tatil then 'tatil'
                when d.giris is not null and d.cikis is not null then 'tamam'
                else 'eksik' end,
           (d.izin_turu is not null or d.tatil),
           p_gece_isi_id
    from durumlu d;
    get diagnostics v_n = row_count;
    return v_n;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Çalışanın PDKS okuyucusu: yalnızca kendi kartları
-- ---------------------------------------------------------------------
create or replace function pdks.calisan_pdks_okuyucusu(p_calisan_id bigint, p_gun date)
returns smallint
language sql
stable
set search_path = pdks, pg_temp
as $$
    with kartlar as (
        select k.kart_no from pdks.kart k where k.calisan_id = p_calisan_id
        union
        select g.kart_no
        from pdks.gecici_kart_zimmet z
        join pdks.gecici_kart g on g.id = z.gecici_kart_id
        where z.calisan_id = p_calisan_id
    )
    select h.okuyucu_id
    from kartlar k
    join pdks.ham_okutma h
      on h.kart_no = k.kart_no
     and h.okutma_zamani >= ((p_gun - 14)::timestamp at time zone 'Europe/Istanbul')
     and h.okutma_zamani <  ((p_gun + 2)::timestamp at time zone 'Europe/Istanbul')
    where pdks.okutma_sahibi(h.kart_no, h.okutma_zamani) = p_calisan_id
    group by h.okuyucu_id
    order by count(*) desc, h.okuyucu_id
    limit 1;
$$;
