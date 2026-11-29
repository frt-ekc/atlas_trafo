-- =====================================================================
-- Üst amir zinciri testleri (20270102020000_ust_amir_zinciri.sql, T-73)
--   * kullanıcı kendisinin üst amiri olamaz
--   * üst amir yalnızca 'amir' ya da 'yonetici' rolünde olabilir
--   * zincirde döngü olamaz (iki ve üç kişilik)
--   * kural RPC'de de, doğrudan tabloya yazmada da çalışır
--   * geçerli zincir ve üst amirsiz kullanıcı eskisi gibi kaydedilir
--   * yüklü veride (örnek ya da sentetik) kuralı bozan satır yok
-- Testin kendi sahte verisi kullanılır; örnek veri yüklü olsun olmasın çalışır.
-- Her şey tek işlemde çalışır ve sonda geri alınır (ROLLBACK).
-- Çalıştırma: psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/ust_amir_zinciri_testi.sql
-- =====================================================================
\pset tuples_only on
\pset format unaligned
begin;
set local timezone = 'Europe/Istanbul';
set local pdks.test_bugun = '2030-03-10';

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
create function test.oturum(p_eposta text) returns void language sql security definer as $$
    select set_config('request.jwt.claims',
        json_build_object('sub', (select auth_kullanici_id from pdks.kullanici where eposta = p_eposta),
                          'role', 'authenticated')::text, true);
$$;
create function test.c(p text) returns bigint language sql security definer as $$
    select id from pdks.calisan where sicil_no = p $$;
create function test.k(p text) returns bigint language sql security definer as $$
    select id from pdks.kullanici where eposta = p $$;
create function test.ust(p text) returns bigint language sql security definer as $$
    select ust_amir_id from pdks.kullanici where eposta = p $$;
grant usage on schema test to authenticated;
grant execute on all functions in schema test to authenticated;

-- 0) Yüklü veri kurala uyuyor (test verisinden önce) ---------------------------------------------
select test.dogrula('yüklü veride amir ya da yönetici olmayan üst amir yok',
    not exists (select 1 from pdks.kullanici k join pdks.kullanici u on u.id = k.ust_amir_id where u.rol not in ('amir', 'yonetici')));
select test.dogrula('yüklü veride üst amir döngüsü yok',
    not exists (
        with recursive z(bas, id, adim) as (
            select k.id, k.ust_amir_id, 1 from pdks.kullanici k where k.ust_amir_id is not null
            union all
            select z.bas, k.ust_amir_id, z.adim + 1 from z join pdks.kullanici k on k.id = z.id
            where z.adim < 50 and k.ust_amir_id is not null)
        select 1 from z where z.id = z.bas));

-- Test verisi (yalnızca sahte) ---------------------------------------------
--   Zincir: UZA1 (amir) → UZM1 (müdür, amir) → UZG1 (genel müdür, amir). UZB1: başka amir.
--   UZS1: güvenlik. UZD1: admin. UZK1: yönetici.
insert into pdks.departman (ad) values ('UZ Üretim');
insert into pdks.calisan (sicil_no, ad, soyad, departman_id, ise_giris_tarihi)
select s, 'Ad' || s, 'Örnek', (select id from pdks.departman where ad = 'UZ Üretim'), '2025-01-01'
from unnest(array['UZA1','UZM1','UZG1','UZB1','UZS1','UZD1','UZY1','UZK1']) s;
insert into pdks.kullanici (ad_soyad, eposta, rol, calisan_id, auth_kullanici_id) values
    ('x', 'uz_gm@ornek.test',    'amir',     test.c('UZG1'), '00000000-0000-0000-0000-000000000b71'),
    ('x', 'uz_guv@ornek.test',   'guvenlik', test.c('UZS1'), '00000000-0000-0000-0000-000000000b72'),
    ('x', 'uz_admin@ornek.test', 'admin',    test.c('UZD1'), '00000000-0000-0000-0000-000000000b73'),
    ('x', 'uz_yon@ornek.test',   'yonetici', test.c('UZK1'), '00000000-0000-0000-0000-000000000b77');

-- 1) Geçerli zincir kaydedilir (doğrudan yazma) ----------------------------------------------------
insert into pdks.kullanici (ad_soyad, eposta, rol, calisan_id, auth_kullanici_id, ust_amir_id) values
    ('x', 'uz_mudur@ornek.test', 'amir', test.c('UZM1'), '00000000-0000-0000-0000-000000000b74', test.k('uz_gm@ornek.test'));
insert into pdks.kullanici (ad_soyad, eposta, rol, calisan_id, auth_kullanici_id, ust_amir_id) values
    ('x', 'uz_amir@ornek.test',  'amir', test.c('UZA1'), '00000000-0000-0000-0000-000000000b75', test.k('uz_mudur@ornek.test')),
    ('x', 'uz_amir2@ornek.test', 'amir', test.c('UZB1'), '00000000-0000-0000-0000-000000000b76', null);
select test.dogrula('üç kademeli geçerli zincir kaydedildi',
    test.ust('uz_amir@ornek.test') = test.k('uz_mudur@ornek.test')
    and test.ust('uz_mudur@ornek.test') = test.k('uz_gm@ornek.test'));
select test.dogrula('üst amirsiz kullanıcı kaydedildi', test.ust('uz_amir2@ornek.test') is null);

-- 2) Doğrudan tabloya yazmada kural çalışır ---------------------------------------------------------
select test.hata('kendisinin üst amiri olamaz (doğrudan)', 'kendisinin üst amiri olamaz',
    $$update pdks.kullanici set ust_amir_id = id where eposta = 'uz_amir@ornek.test'$$);
select test.hata('güvenlik üst amir olamaz (doğrudan)', 'yalnızca amir ya da yönetici',
    $$update pdks.kullanici set ust_amir_id = test.k('uz_guv@ornek.test') where eposta = 'uz_amir2@ornek.test'$$);
select test.hata('iki kişilik döngü: müdürün üstü amir olamaz (doğrudan)', 'döngü',
    $$update pdks.kullanici set ust_amir_id = test.k('uz_amir@ornek.test') where eposta = 'uz_mudur@ornek.test'$$);
select test.hata('üç kişilik döngü: genel müdürün üstü amir olamaz (doğrudan)', 'döngü',
    $$update pdks.kullanici set ust_amir_id = test.k('uz_amir@ornek.test') where eposta = 'uz_gm@ornek.test'$$);
select test.hata('yeni kullanıcı amir olmayan üst amirle eklenemez', 'yalnızca amir ya da yönetici',
    $$insert into pdks.kullanici (ad_soyad, eposta, rol, calisan_id, ust_amir_id)
      values ('x', 'uz_yeni@ornek.test', 'amir', test.c('UZY1'), test.k('uz_admin@ornek.test'))$$);
select test.dogrula('reddedilen denemeler zinciri değiştirmedi',
    test.ust('uz_amir@ornek.test') = test.k('uz_mudur@ornek.test')
    and test.ust('uz_mudur@ornek.test') = test.k('uz_gm@ornek.test')
    and test.ust('uz_gm@ornek.test') is null
    and test.ust('uz_amir2@ornek.test') is null);

-- Yönetici üst amir olabilir (en üstteki genel müdür); soru alamadığı için altındaki soru İK'ya gider
update pdks.kullanici set ust_amir_id = test.k('uz_yon@ornek.test') where eposta = 'uz_gm@ornek.test';
select test.dogrula('yönetici üst amir olabilir', test.ust('uz_gm@ornek.test') = test.k('uz_yon@ornek.test'));
select test.dogrula('yönetici soru alamaz (cevapsız soru İK''ya gider)', not pdks.soru_alabilir_mi(test.k('uz_yon@ornek.test')));
update pdks.kullanici set ust_amir_id = null where eposta = 'uz_gm@ornek.test';

-- Başka alanların güncellenmesi trigger'a takılmaz
update pdks.kullanici set aktif = aktif where eposta = 'uz_amir@ornek.test';
select test.dogrula('üst amire dokunmayan güncelleme serbest', test.ust('uz_amir@ornek.test') = test.k('uz_mudur@ornek.test'));

-- 3) Ekranın kullandığı RPC'de (admin) de kural çalışır -------------------------------------------------
set local role authenticated;
select test.oturum('uz_admin@ornek.test');
select test.hata('RPC: güvenlik üst amir yapılamaz', 'yalnızca amir ya da yönetici',
    $$select pdks.kullanici_guncelle(test.k('uz_amir2@ornek.test'), null, test.k('uz_guv@ornek.test'), null)$$);
select test.hata('RPC: döngü kurulamaz', 'döngü',
    $$select pdks.kullanici_guncelle(test.k('uz_gm@ornek.test'), null, test.k('uz_amir@ornek.test'), null)$$);
select pdks.kullanici_guncelle(test.k('uz_amir2@ornek.test'), null, test.k('uz_mudur@ornek.test'), null);
reset role;
select test.dogrula('RPC: geçerli üst amir atanır', test.ust('uz_amir2@ornek.test') = test.k('uz_mudur@ornek.test'));

select test.dogrula('ust_amir_kontrol herkese (PUBLIC) ve anon''a açık değil',
    not has_function_privilege('anon', 'pdks.ust_amir_kontrol()', 'execute'));

do $$ begin raise notice 'TÜM TESTLER GEÇTİ'; end $$;
rollback;
