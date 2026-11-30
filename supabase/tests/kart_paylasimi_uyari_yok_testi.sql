-- =====================================================================
-- Art arda kart okutma uyarı üretmez (20270104010000_kart_paylasim_kaldir.sql)
--   * Aynı iki çalışan 5 gün boyunca aynı PDKS okuyucusunda 2 saniye arayla kart okutur.
--     Gece işi bu 5 günü işler; hiçbir gün hata vermez ve bu iki çalışan için uyarı oluşmaz.
--   * Uyarı tablosu "kart_paylasim_suphesi" türünü kabul etmez; ilgili fonksiyon, ayar ve
--     uyarı sütunları veritabanında yoktur; gece işinin uyarı adımı böyle bir kontrol çağırmaz.
--   * Geçici kart ile asıl kartın aynı gün birlikte okutulması yine uyarı üretir (gecici_kart_cakisma).
--   * Uyarıda görevler ayrılığı (goren_id) aynen çalışır: İK kendisiyle ilgili uyarıyı "görüldü" yapamaz.
-- Testin kendi sahte verisi kullanılır (Mart 2026); örnek veri yüklü olsun olmasın çalışır.
-- Her şey tek işlemde çalışır ve sonda geri alınır (ROLLBACK).
-- Çalıştırma: psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/kart_paylasimi_uyari_yok_testi.sql
-- =====================================================================
\pset tuples_only on
\pset format unaligned
begin;
set local timezone = 'Europe/Istanbul';
set local pdks.test_bugun = '2026-03-10';

create schema test;
create function test.dogrula(p_ad text, p_kosul boolean) returns void language plpgsql as $$
begin
    if p_kosul is not true then raise exception 'KALDI  %', p_ad; end if;
    raise notice 'GEÇTİ  %', p_ad;
end $$;
create function test.hata(p_ad text, p_kalip text, p_sql text) returns void language plpgsql as $$
begin
    begin
        execute p_sql;
    exception when others then
        if sqlerrm not like '%' || p_kalip || '%' then
            raise exception 'KALDI  %: beklenmeyen hata: %', p_ad, sqlerrm;
        end if;
        raise notice 'GEÇTİ  %  (%)', p_ad, sqlerrm;
        return;
    end;
    raise exception 'KALDI  %: hata bekleniyordu ama komut çalıştı', p_ad;
end $$;
create function test.c(p text) returns bigint language sql as $$
    select id from pdks.calisan where sicil_no = p $$;
create function test.k(p text) returns bigint language sql as $$
    select id from pdks.kullanici where eposta = p $$;

-- Test verisi (yalnızca sahte) ---------------------------------------------
--   KP01, KP02: aynı vardiya, 2–6 Mart her sabah KP-PDKS'de 2 sn arayla giriş.
--   KP03: 4 Mart'ta geçici kart KP-GK1 zimmetliyken asıl kartı kapıda okutuldu.
--   KP04: İK kullanıcısının kendi çalışan kaydı (görevler ayrılığı denetimi için).
insert into pdks.departman (ad) values ('KP Bobinaj'), ('KP İK');
insert into pdks.calisan (sicil_no, ad, soyad, departman_id, ise_giris_tarihi)
select s, 'Ad' || s, 'Soyad' || s, (select id from pdks.departman where ad = 'KP Bobinaj'), '2025-01-01'
from unnest(array['KP01', 'KP02', 'KP03']) s;
insert into pdks.calisan (sicil_no, ad, soyad, departman_id, ise_giris_tarihi)
values ('KP04', 'İpek', 'İK', (select id from pdks.departman where ad = 'KP İK'), '2025-01-01');
insert into pdks.kullanici (ad_soyad, eposta, rol, calisan_id) values
    ('KP Amir',     'kp_amir@ornek.test', 'amir', null),
    ('KP İK',       'kp_ik@ornek.test',   'ik',   test.c('KP04')),
    ('KP Güvenlik', 'kp_guv@ornek.test',  'guvenlik', null),
    ('KP İSG',      'kp_isg@ornek.test',  'isg',  null);
update pdks.departman set amir_id = test.k('kp_amir@ornek.test') where ad = 'KP Bobinaj';
insert into pdks.kart (kart_no, calisan_id)
select 'KP-K' || substr(s, 3), test.c(s) from unnest(array['KP01', 'KP02', 'KP03', 'KP04']) s;
insert into pdks.gecici_kart (kart_no) values ('KP-GK1');
-- Geçerli İSG eğitimi ve sağlık muayenesi (belge eksikliği uyarısı karışmasın)
insert into pdks.isg_belge (calisan_id, tur, gecerlilik_bitis, giren_id)
select test.c(s), t, '2027-01-01', test.k('kp_isg@ornek.test')
from unnest(array['KP01', 'KP02', 'KP03']) s, unnest(array['isg_egitimi', 'saglik_muayenesi']) t;
insert into pdks.okuyucu (kod, ad, sistem) values ('KP-PDKS', 'KP atölye PDKS', 'pdks'), ('KP-KAPI', 'KP tesis kapısı', 'kapi');
insert into pdks.vardiya_plani (calisan_id, tarih, vardiya_id)
select test.c(s), g::date, (select id from pdks.vardiya_tanim where kod = 'GUNDUZ')
from unnest(array['KP01', 'KP02', 'KP03']) s, generate_series('2026-03-02'::date, '2026-03-06'::date, '1 day') g;

-- Her gün dört kaynağın dosyası yüklü (veri tam)
insert into pdks.aktarim (kaynak, dosya_adi, dosya_ozeti, veri_tarihi, satir_sayisi)
select k, 'kp_' || k || '_' || g::date || '.csv', 'kp-' || k || '-' || g::date, g::date, 0
from unnest(array['pdks', 'kapi', 'yemekhane', 'servis']) k,
     generate_series('2026-03-02'::date, '2026-03-06'::date, '1 day') g;

-- PDKS okutmaları: KP01 ve KP02 art arda (2 sn), KP03 ayrı saatte; hepsi vardiya içinde çıkar
insert into pdks.ham_okutma (aktarim_id, okuyucu_id, kart_no, okutma_zamani, yon)
select (select id from pdks.aktarim where dosya_ozeti = 'kp-pdks-' || g::date),
       (select id from pdks.okuyucu where kod = 'KP-PDKS'), v.kart, (g::date || ' ' || v.saat)::timestamptz, v.yon
from generate_series('2026-03-02'::date, '2026-03-06'::date, '1 day') g,
     (values ('KP-K01', '07:50:00', 'giris'), ('KP-K02', '07:50:02', 'giris'), ('KP-K03', '07:52:00', 'giris'),
             ('KP-K01', '17:02:00', 'cikis'), ('KP-K02', '17:02:02', 'cikis'), ('KP-K03', '17:04:00', 'cikis')) v(kart, saat, yon);

-- KP03'e 4 Mart sabahı geçici kart verildi; o gün asıl kartı kapıda okutuldu
insert into pdks.gecici_kart_zimmet (gecici_kart_id, calisan_id, verilis_zamani, veren_id)
values ((select id from pdks.gecici_kart where kart_no = 'KP-GK1'), test.c('KP03'), '2026-03-04 07:30+03',
        test.k('kp_guv@ornek.test'));
insert into pdks.kanit_kaydi (aktarim_id, okuyucu_id, kaynak, kart_no, okutma_zamani, yon)
values ((select id from pdks.aktarim where dosya_ozeti = 'kp-kapi-2026-03-04'),
        (select id from pdks.okuyucu where kod = 'KP-KAPI'), 'kapi', 'KP-K03', '2026-03-04 12:00+03', 'giris');
update pdks.gecici_kart_zimmet set iade_zamani = '2026-03-04 17:10+03', iade_alan_id = test.k('kp_guv@ornek.test')
where calisan_id = test.c('KP03');

-- 1) Gece işi 5 günü işler; art arda okutma uyarı üretmez ----------------------------
select pdks.gece_isi_calistir(g::date) from generate_series('2026-03-02'::date, '2026-03-06'::date, '1 day') g;
select test.dogrula('gece işi 2–6 Mart''ın beşini de başarıyla işledi',
    (select count(*) from pdks.gece_isi where islenen_gun between '2026-03-02' and '2026-03-06' and durum = 'basarili') = 5);
select test.dogrula('art arda okutan KP01 ve KP02 için hiçbir uyarı yok',
    not exists (select 1 from pdks.uyari where calisan_id in (test.c('KP01'), test.c('KP02'))));
select test.dogrula('hiçbir uyarının mesajında kart paylaşımı geçmiyor',
    not exists (select 1 from pdks.uyari where mesaj ilike '%paylaşım%' or tur like '%paylasim%'));
select test.dogrula('KP01 ve KP02''nin 5 günü de gün kaydına işlendi',
    (select count(*) from pdks.gun_kaydi where calisan_id in (test.c('KP01'), test.c('KP02'))
       and is_gunu between '2026-03-02' and '2026-03-06') = 10);

-- 2) Kuralın veritabanı nesneleri yok ----------------------------------------------
select test.hata('uyarı tablosu kart_paylasim_suphesi türünü kabul etmiyor', 'uyari_tur_check',
    $$insert into pdks.uyari (tur, calisan_id, mesaj) values ('kart_paylasim_suphesi', test.c('KP01'), 'x')$$);
select test.dogrula('kart_paylasim_kontrol ve kart_paylasim_karar fonksiyonları yok',
    to_regprocedure('pdks.kart_paylasim_kontrol(date)') is null
    and to_regprocedure('pdks.kart_paylasim_karar(bigint, boolean, text)') is null
    and to_regprocedure('pdks.uyari_karar_degismez()') is null);
select test.dogrula('gece işinin uyarı adımı ve hiçbir pdks fonksiyonu kart paylaşımı kontrolü çağırmıyor',
    not exists (select 1 from pg_proc where pronamespace = 'pdks'::regnamespace and prosrc like '%kart_paylasim%'));
select test.dogrula('kart_paylasim_sn ve kart_paylasim_gun ayarları ve geçmişleri yok',
    not exists (select 1 from pdks.ayar where anahtar like 'kart_paylasim%')
    and not exists (select 1 from pdks.ayar_gecmisi where anahtar like 'kart_paylasim%'));
select test.dogrula('uyarıda ayrıntı ve karar sütunları yok',
    not exists (select 1 from information_schema.columns where table_schema = 'pdks' and table_name = 'uyari'
                and column_name in ('ayrinti', 'karar', 'karar_gerekce', 'karar_veren_id', 'karar_zamani')));
select test.dogrula('ayar ve ayar geçmişi korumaları açık',
    (select count(*) from pg_trigger where tgenabled = 'O'
       and ((tgrelid = 'pdks.ayar'::regclass and tgname = 'ayar_iz')
            or (tgrelid = 'pdks.ayar_gecmisi'::regclass and tgname = 'ayar_gecmisi_degistirilemez'))) = 2);

-- 3) Geçici kart ile asıl kartın birlikte okutulması kontrolü aynen çalışıyor ---------------
select test.dogrula('KP03: geçici kart zimmetliyken asıl kart okutuldu → gecici_kart_cakisma uyarısı',
    exists (select 1 from pdks.uyari where tur = 'gecici_kart_cakisma' and calisan_id = test.c('KP03')));
select test.dogrula('gece işinin uyarı adımı geçici kart, İSG ve bölge kontrollerini çağırıyor',
    (select prosrc like '%gecici_kart_kontrol(p_gun)%' and prosrc like '%isg_kontrol(p_gun)%' and prosrc like '%bolge_kontrol(p_gun)%'
     from pg_proc where oid = 'pdks.gece_isi_uyarilar(date)'::regprocedure));

-- 4) Uyarıda görevler ayrılığı (goren_id) aynen çalışıyor -------------------------------
insert into pdks.uyari (tur, calisan_id, mesaj) values ('sik_kart_unutma', test.c('KP04'), 'KP örnek uyarı');
select test.hata('İK kendisiyle ilgili uyarıyı "görüldü" yapamaz', 'Görevler ayrılığı',
    $$update pdks.uyari set goruldu = true, goren_id = test.k('kp_ik@ornek.test'), gorulme_zamani = now()
      where calisan_id = test.c('KP04')$$);
select test.dogrula('uyari_gorev_ayriligi yalnızca goren_id''yi denetliyor ve açık',
    exists (select 1 from pg_trigger where tgrelid = 'pdks.uyari'::regclass and tgname = 'uyari_gorev_ayriligi'
            and tgenabled = 'O' and pg_get_triggerdef(oid) like '%kendi_kaydi_engelle(''calisan'', ''goren_id'')'));

do $$ begin raise notice 'TÜM TESTLER GEÇTİ'; end $$;
rollback;
