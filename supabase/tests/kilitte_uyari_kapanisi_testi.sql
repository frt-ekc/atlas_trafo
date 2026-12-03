-- =====================================================================
-- Ay kilitlenince puantaja bağlı uyarıların kapanması (20270106010000_kilitte_uyari_kapanisi.sql)
--   * Kilitte o aya ait puantaja bağlı uyarı görüldü olur: goren_id = kilitleyen,
--     gorulme_zamani = kilit zamanı, kapanis_nedeni = 'Ay kilitlendi'.
--   * Ay, olusturma_zamani'ndan değil tekillik_anahtari'ndan bulunur.
--   * Durum uyarısı (sik_kart_unutma, isg_belgesi_yok) açık kalır; açık ay etkilenmez;
--     elle görülmüş uyarı değişmez; kilitleyenin kendi uyarısı açık kalır (görevler ayrılığı).
--   * Kilit hata verirse uyarılar açık kalır; kapanış tekrar çalışırsa iz bırakmaz (0 satır).
-- Testin kendi sahte verisi kullanılır; örnek veri yüklü olsun olmasın çalışır.
-- Her şey tek işlemde çalışır ve sonda geri alınır (ROLLBACK).
-- Çalıştırma: psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/kilitte_uyari_kapanisi_testi.sql
-- =====================================================================
\pset tuples_only on
\pset format unaligned
begin;
set local timezone = 'Europe/Istanbul';

create schema test;
create function test.dogrula(p_ad text, p_kosul boolean) returns void language plpgsql as $$
begin
    if p_kosul is not true then raise exception 'KALDI  %', p_ad; end if;
    raise notice 'GEÇTİ  %', p_ad;
end $$;
create function test.c(p text) returns bigint language sql security definer as $$
    select id from pdks.calisan where sicil_no = p $$;
create function test.k(p text) returns bigint language sql security definer as $$
    select id from pdks.kullanici where eposta = p $$;
-- Oturum: Supabase'in auth.uid()'i request.jwt.claims'e, yerel test veritabanındaki taklidi
-- request.jwt.claim.sub'a bakar; ikisi de kurulur
create function test.oturum(p_eposta text) returns void language sql security definer as $$
    select set_config('request.jwt.claims',
        json_build_object('sub', (select auth_kullanici_id from pdks.kullanici where eposta = p_eposta),
                          'role', 'authenticated')::text, true),
           set_config('request.jwt.claim.sub',
        (select auth_kullanici_id from pdks.kullanici where eposta = p_eposta)::text, true) $$;
create function test.hata(p_sorgu text) returns text language plpgsql as $$
begin
    execute p_sorgu;
    return null;
exception when others then
    return sqlerrm;
end $$;
-- Uyarı (RLS'siz), testteki etiketine göre: etiket mesajın başındadır
create function test.u(p_etiket text) returns pdks.uyari language sql security definer as $$
    select * from pdks.uyari where mesaj like p_etiket || ' %' $$;
grant usage on schema test to authenticated;
grant execute on all functions in schema test to authenticated;

-- Test verisi (yalnızca sahte) ---------------------------------------------
--   KU Üretim: KU01 çalışan, KUA1 amir; KU İdari: KUI1 İK uzmanı. Haziran 2026 kilitlenir, Temmuz açık kalır.
insert into pdks.departman (ad) values ('KU Üretim'), ('KU İdari');
insert into pdks.calisan (sicil_no, ad, soyad, departman_id, ise_giris_tarihi)
select s, a, 'Örnek', (select id from pdks.departman where ad = d), '2025-01-01'
from (values ('KU01', 'Veli', 'KU Üretim'), ('KUA1', 'Hasan', 'KU Üretim'), ('KUI1', 'Elif', 'KU İdari')) v(s, a, d);
insert into pdks.kullanici (eposta, rol, calisan_id, auth_kullanici_id) values
    ('ku_ik@ornek.test',   'ik',   test.c('KUI1'), '00000000-0000-0000-0000-00000000a1a1'),
    ('ku_amir@ornek.test', 'amir', test.c('KUA1'), '00000000-0000-0000-0000-00000000a1a2');
update pdks.departman set amir_id = test.k('ku_amir@ornek.test') where ad = 'KU Üretim';
-- Haziran: KU01 10 Haziran açık sorulu gün; KUI1 (İK'nın kendisi) 11 Haziran. Temmuz: KU01 2 Temmuz.
insert into pdks.gun_kaydi (calisan_id, is_gunu, vardiya_id, planli_baslangic, planli_bitis, durum)
select test.c(s), g::date, (select id from pdks.vardiya_tanim where kod = 'GUNDUZ_8'),
       (g || ' 08:00+03')::timestamptz, (g || ' 16:00+03')::timestamptz, 'soru_bekliyor'
from (values ('KU01', '2026-06-10'), ('KUI1', '2026-06-11'), ('KU01', '2026-07-02')) v(s, g);
create temp table gk as
select calisan_id, is_gunu, id from pdks.gun_kaydi where calisan_id in (test.c('KU01'), test.c('KUI1'));
grant select on gk to authenticated;
insert into pdks.amir_sorusu (gun_kaydi_id, soru_turu, aciklama, atanan_id, son_cevap_tarihi)
values ((select id from gk where is_gunu = '2026-06-10'), 'hic_kayit_yok', 'Hiç okutma yok',
        test.k('ku_amir@ornek.test'), '2026-06-13');

-- Uyarılar. olusturma_zamani bilerek "yanlış" aydadır: ay anahtardan bulunmalı.
insert into pdks.uyari (tur, calisan_id, mesaj, tekillik_anahtari, olusturma_zamani, goruldu, gorulme_zamani) values
  -- Haziran'a ait, puantaja bağlı → kapanır
  ('fm_onay_yok',         test.c('KU01'), 'K1 fm',      'fm:' || (select id from gk where is_gunu = '2026-06-10'), '2026-12-01 03:00+03', false, null),
  ('dosya_gelmedi',       null,           'K2 dosya',   'pdks:2026-06-15',                                         '2026-12-01 03:00+03', false, null),
  ('plansiz_gun_calismasi', test.c('KU01'), 'K3 plansız', test.c('KU01') || ':2026-06-20',                         '2026-12-01 03:00+03', false, null),
  ('soru_eskale',         test.c('KU01'), 'K4 soru',    'soru:' || (select id from pdks.amir_sorusu where aciklama = 'Hiç okutma yok'
                                                                       and gun_kaydi_id = (select id from gk where is_gunu = '2026-06-10')),
                                                                                                                 '2026-12-01 03:00+03', false, null),
  -- Durum uyarısı (Haziran anahtarlı da olsa) → açık kalır
  ('sik_kart_unutma',     test.c('KU01'), 'A1 sık',     'gecici:2026-06:' || test.c('KU01'),                       '2026-06-20 03:00+03', false, null),
  ('isg_belgesi_yok',     test.c('KU01'), 'A2 isg',     'isg_yok:' || test.c('KU01') || ':yuksekte_calisma',       '2026-06-20 03:00+03', false, null),
  -- Açık aya (Temmuz) ait → açık kalır (biri Haziran'da oluşturulmuş görünse de)
  ('dosya_gelmedi',       null,           'A3 temmuz',  'pdks:2026-07-03',                                         '2026-06-30 03:00+03', false, null),
  ('fm_onay_yok',         test.c('KU01'), 'A4 temmuz',  'fm:' || (select id from gk where is_gunu = '2026-07-02'), '2026-06-30 03:00+03', false, null),
  -- Kilitleyen İK'nın kendi Haziran uyarısı → açık kalır (görevler ayrılığı)
  ('fm_onay_yok',         test.c('KUI1'), 'A5 kendi',   'fm:' || (select id from gk where is_gunu = '2026-06-11'), '2026-12-01 03:00+03', false, null),
  -- Haziran'a ait ama daha önce elle görülmüş → değişmez
  ('dosya_gelmedi',       null,           'G1 elle',    'kapi:2026-06-16',                                         '2026-12-01 03:00+03', true,  '2026-12-02 10:00+03');

-- 1) Ayı bulma (tekillik_anahtari) -----------------------------------------------------------
select test.dogrula('gun_kaydi anahtarları (fm:/gunluk:/gece:/gun:) günü gun_kaydi''ndan bulur',
    (select bool_and(pdks.uyari_puantaj_gunu(t, o || ':' || (select id from gk where is_gunu = '2026-06-10')) = '2026-06-10')
     from (values ('fm_onay_yok', 'fm'), ('fm_plansiz_calisma', 'fm'), ('fm_gunluk_sinir_asildi', 'gunluk'),
                  ('gece_calisma_siniri_asildi', 'gece'), ('izin_gununde_okutma', 'gun')) v(t, o)));
select test.dogrula('tarihli anahtarlar (dosya, plansız gün, izin) günü anahtardan alır',
    pdks.uyari_puantaj_gunu('dosya_gelmedi', 'yemekhane:2026-06-05') = '2026-06-05'
    and pdks.uyari_puantaj_gunu('plansiz_gun_calismasi', '42:2026-06-06') = '2026-06-06'
    and pdks.uyari_puantaj_gunu('izin_gununde_okutma', '7:2026-06-07') = '2026-06-07');
select test.dogrula('soru anahtarı (soru:/soru_ik:) günü soru → gün kaydından bulur',
    pdks.uyari_puantaj_gunu('soru_eskale', (test.u('K4')).tekillik_anahtari) = '2026-06-10'
    and pdks.uyari_puantaj_gunu('soru_eskale', replace((test.u('K4')).tekillik_anahtari, 'soru:', 'soru_ik:')) = '2026-06-10');
select test.dogrula('durum türleri ve anahtarsız uyarı için gün yok (null)',
    pdks.uyari_puantaj_gunu('sik_kart_unutma', 'gecici:2026-06:1') is null
    and pdks.uyari_puantaj_gunu('yazili_onay_eksik', 'havuz:1') is null
    and pdks.uyari_puantaj_gunu('iptal_kart_okutma', 'ham:1') is null
    and pdks.uyari_puantaj_gunu('fm_onay_yok', null) is null);

-- 2) Kilit hata verirse uyarılar açık kalır ----------------------------------------------------
set local role authenticated;
select test.oturum('ku_ik@ornek.test');
select test.dogrula('açık soru varken normal kilit reddedilir (oturum geçerli, ret açık sorudan)',
    test.hata($q$select pdks.ay_kilitle(2026::smallint, 6::smallint)$q$) ilike '%soru%');
reset role;
select test.dogrula('reddedilen kilitten sonra hiçbir uyarı kapanmadı',
    (select count(*) = 0 from pdks.uyari where kapanis_nedeni is not null));

-- 3) Kilit: puantaja bağlı Haziran uyarıları kapanır -------------------------------------------
set local role authenticated;
select test.oturum('ku_ik@ornek.test');
select pdks.ay_kilitle(2026::smallint, 6::smallint, true, 'Test: açık soru varken Haziran kilitleniyor.') is not null;
reset role;
select test.dogrula('Haziran kilitli',
    exists (select 1 from pdks.donem where yil = 2026 and ay = 6 and durum = 'kilitli'));
select test.dogrula('4 puantaja bağlı Haziran uyarısı görüldü: kilitleyen İK, kilit zamanı, "Ay kilitlendi"',
    (select bool_and(u.goruldu and u.goren_id = test.k('ku_ik@ornek.test')
                     and u.gorulme_zamani = d.kilit_zamani and u.kapanis_nedeni = 'Ay kilitlendi')
            and count(*) = 4
     from pdks.uyari u, pdks.donem d
     where d.yil = 2026 and d.ay = 6 and (u.mesaj like 'K1 %' or u.mesaj like 'K2 %' or u.mesaj like 'K3 %' or u.mesaj like 'K4 %')));
select test.dogrula('durum uyarıları (sık kart unutma, İSG belgesi) açık kalır',
    not (test.u('A1')).goruldu and not (test.u('A2')).goruldu);
select test.dogrula('açık aya (Temmuz) ait uyarılar açık kalır; Haziran''da oluşturulmuş görünen de',
    not (test.u('A3')).goruldu and not (test.u('A4')).goruldu);
select test.dogrula('kilitleyenin kendi uyarısı açık kalır (görevler ayrılığı)',
    not (test.u('A5')).goruldu and (test.u('A5')).kapanis_nedeni is null);
select test.dogrula('elle görülmüş uyarı değişmez (gören, zaman, neden)',
    (select goruldu and goren_id is null and gorulme_zamani = '2026-12-02 10:00+03' and kapanis_nedeni is null
     from test.u('G1')));

-- 4) Tekrar çalışma ve zaten kilitli ay (migration'daki tek seferlik kapanış) -------------------
create temp table once as select id, goruldu, goren_id, gorulme_zamani, kapanis_nedeni from pdks.uyari;
select test.dogrula('kapanış tekrar çalışırsa 0 satır, uyarılar aynı',
    pdks.ay_uyarilarini_kapat((select id from pdks.donem where yil = 2026 and ay = 6)) = 0
    and not exists (select 1 from pdks.uyari u join once o using (id)
                    where (u.goruldu, u.goren_id, u.gorulme_zamani, u.kapanis_nedeni)
                          is distinct from (o.goruldu, o.goren_id, o.gorulme_zamani, o.kapanis_nedeni)));
-- Kilitten sonra yazılan Haziran uyarısı (ör. canlıda kilitten önce kurulmuş aylar)
insert into pdks.uyari (tur, mesaj, tekillik_anahtari) values ('dosya_gelmedi', 'K5 sonradan', 'servis:2026-06-25');
select test.dogrula('zaten kilitli ayın sonradan bulunan uyarısı tek seferlik kapanışla kapanır, ikinci çalışma 0',
    pdks.ay_uyarilarini_kapat((select id from pdks.donem where yil = 2026 and ay = 6)) = 1
    and (test.u('K5')).kapanis_nedeni = 'Ay kilitlendi'
    and pdks.ay_uyarilarini_kapat((select id from pdks.donem where yil = 2026 and ay = 6)) = 0);
select test.dogrula('açık dönem için kapanış hiçbir şey yapmaz',
    pdks.ay_uyarilarini_kapat(pdks.donem_bul('2026-07-01')) = 0 and not (test.u('A3')).goruldu);

-- 5) Yetki: kapanış fonksiyonlarını kullanıcı doğrudan çağıramaz --------------------------------
set local role authenticated;
select test.oturum('ku_ik@ornek.test');
select test.dogrula('İK kapanışı doğrudan çağıramaz',
    test.hata($q$select pdks.ay_uyarilarini_kapat(1)$q$) like '%permission denied%');
select test.dogrula('İK gün çözücüsünü doğrudan çağıramaz',
    test.hata($q$select pdks.uyari_puantaj_gunu('dosya_gelmedi', 'pdks:2026-06-01')$q$) like '%permission denied%');
select test.dogrula('İK Görülenler''de kapanış nedenini okur',
    (select count(*) >= 4 from pdks.uyari where kapanis_nedeni = 'Ay kilitlendi'));
reset role;

\echo 'TÜM TESTLER GEÇTİ'
rollback;
