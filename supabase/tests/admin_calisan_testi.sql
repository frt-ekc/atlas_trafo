-- =====================================================================
-- Admin çalışan kaydını görmez (20261231230000_admin_calisan.sql, T-80)
--   Admin hesap açmak için yalnızca aktif çalışanın sicil, ad, soyad ve departmanını görür
--   (v_calisan_admin). calisan tablosu admin'e kapalı: işe giriş / çıkış tarihi, aktiflik ve ayrılmış
--   çalışanlar görünmez. Görünüm başka rollere boş döner; İK'nın erişimi değişmez.
-- Testin kendi sahte verisi kullanılır; örnek veri yüklü olsun olmasın çalışır.
-- Her şey tek işlemde çalışır ve sonda geri alınır (ROLLBACK).
-- Çalıştırma: psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/admin_calisan_testi.sql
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
create function test.oturum(p_eposta text) returns void language sql security definer as $$
    select set_config('request.jwt.claims',
        json_build_object('sub', (select auth_kullanici_id from pdks.kullanici where eposta = p_eposta),
                          'role', 'authenticated')::text, true) $$;
-- Sorgu hata verirse mesajını döner, vermezse null
create function test.hata(p_sorgu text) returns text language plpgsql as $$
begin
    execute p_sorgu;
    return null;
exception when others then
    return sqlerrm;
end $$;
grant usage on schema test to authenticated;
grant execute on all functions in schema test to authenticated;

-- Test verisi (yalnızca sahte) ---------------------------------------------
--   AC Üretim: AC01 aktif (hesapsız), AC02 aktif (amir hesabı var), AC03 işten çıkmış (20 Kasım)
--   ACM1 admin, ACI1 İK (AC İdari)
insert into pdks.departman (ad) values ('AC Üretim'), ('AC İdari');
insert into pdks.calisan (sicil_no, ad, soyad, departman_id, ise_giris_tarihi, isten_cikis_tarihi, aktif)
select s, 'Ad' || s, 'Örnek', (select id from pdks.departman where ad = d), '2025-01-01', c::date, a
from (values ('AC01', 'AC Üretim', null, true), ('AC02', 'AC Üretim', null, true),
             ('AC03', 'AC Üretim', '2026-11-20', false),
             ('ACM1', 'AC İdari', null, true), ('ACI1', 'AC İdari', null, true)) v(s, d, c, a);
insert into pdks.kullanici (eposta, rol, calisan_id, auth_kullanici_id)
select e, r, test.c(s), u::uuid
from (values ('ac_admin@ornek.test', 'admin', 'ACM1', '00000000-0000-0000-0000-0000000080a1'),
             ('ac_ik@ornek.test',    'ik',    'ACI1', '00000000-0000-0000-0000-0000000080a2'),
             ('ac_amir@ornek.test',  'amir',  'AC02', '00000000-0000-0000-0000-0000000080a3')) v(e, r, s, u);
update pdks.departman set amir_id = test.k('ac_amir@ornek.test') where ad = 'AC Üretim';

-- 1) Admin --------------------------------------------------------------------------------------
set local role authenticated;
select test.oturum('ac_admin@ornek.test');
select test.dogrula('admin calisan tablosunda hiçbir satır görmez (ayrılanın çıkış tarihi dahil)',
    (select count(*) = 0 from pdks.calisan));
select test.dogrula('admin görünümde aktif çalışanları görür (AC01, AC02), ayrılanı (AC03) görmez',
    (select count(*) filter (where sicil_no in ('AC01', 'AC02')) = 2
            and count(*) filter (where sicil_no = 'AC03') = 0 from pdks.v_calisan_admin));
select test.dogrula('görünümde yalnızca hesap açmak için gereken sütunlar var (tarih ve aktiflik yok)',
    (select array_agg(column_name::text order by ordinal_position)
     from information_schema.columns where table_schema = 'pdks' and table_name = 'v_calisan_admin')
        = array['id', 'sicil_no', 'ad', 'soyad', 'departman_id', 'departman_ad', 'hesabi_var']);
select test.dogrula('görünüm departman adını ve hesabı olup olmadığını verir',
    (select departman_ad = 'AC Üretim' and not hesabi_var from pdks.v_calisan_admin where sicil_no = 'AC01')
    and (select hesabi_var from pdks.v_calisan_admin where sicil_no = 'AC02'));
select test.dogrula('admin görünümden bulduğu çalışana hesap açabilir (kullanici_ekle değişmedi)',
    test.hata($q$select pdks.kullanici_ekle('ac01@ornek.test', 'amir',
                 (select id from pdks.v_calisan_admin where sicil_no = 'AC01'), null)$q$) is null);
select test.dogrula('ayrılmış çalışana hesap açılamaz (T-71 kuralı sürüyor)',
    test.hata($q$select pdks.kullanici_ekle('ac03@ornek.test', 'amir', test.c('AC03'), null)$q$) is not null);

-- 2) Diğer roller --------------------------------------------------------------------------------
select test.oturum('ac_ik@ornek.test');
select test.dogrula('İK calisan tablosunu eskisi gibi görür (ayrılan dahil)',
    (select count(*) = 3 from pdks.calisan where sicil_no in ('AC01', 'AC02', 'AC03')));
select test.dogrula('görünüm İK''ya boş döner (yalnızca admin için)',
    (select count(*) = 0 from pdks.v_calisan_admin));
select test.oturum('ac_amir@ornek.test');
select test.dogrula('görünüm amire boş döner; amir kendi bölümünü calisan''dan görür',
    (select count(*) = 0 from pdks.v_calisan_admin)
    and (select count(*) >= 2 from pdks.calisan where sicil_no in ('AC01', 'AC02', 'AC03')));
reset role;
select test.dogrula('anon görünümü okuyamaz (yetki yok)',
    not has_table_privilege('anon', 'pdks.v_calisan_admin', 'select'));

\echo 'TÜM TESTLER GEÇTİ'
rollback;
