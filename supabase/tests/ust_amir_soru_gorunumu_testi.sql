-- =====================================================================
-- Üst amir kendisine gelen sorunun gününü ve çalışanını görür (20270105010000_ust_amir_soru_gorunumu.sql)
--
-- Örnek: UA Montaj'ın amiri ua_amir, onun üst amiri ua_ust (UA Üretim'in amiri).
--   * ua_amir'in kendi kaydına açılan soru doğrudan ua_ust'e atanır (görevler ayrılığı).
--   * UA01'in sorusu ua_amir'e atanmış, cevaplanmayınca ua_ust'e eskale edilmiş.
--   * UA02'nin sorusu yalnızca ua_amir'de (eskale edilmemiş).
-- Beklenen: ua_ust Sorularım'da ilk iki sorunun gününü ve çalışanını görür (v_soru_gunu);
-- UA02'yi, çalışanların başka günlerini ve calisan / gun_kaydi tablolarındaki satırlarını görmez.
--
-- Her şey tek işlemde çalışır ve sonda geri alınır (ROLLBACK).
-- Çalıştırma: psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/ust_amir_soru_gorunumu_testi.sql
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
create function test.oturum(p_eposta text) returns void language sql security definer as $$
    select set_config('request.jwt.claims',
        json_build_object('sub', (select auth_kullanici_id from pdks.kullanici where eposta = p_eposta),
                          'role', 'authenticated')::text, true);
$$;
create function test.c(p text) returns bigint language sql security definer as $$
    select id from pdks.calisan where sicil_no = p $$;
create function test.k(p text) returns bigint language sql security definer as $$
    select id from pdks.kullanici where eposta = p $$;
-- Oturumun v_soru_gunu'nda gördüğü çalışanlar (sicil sırasıyla)
create function test.siciller() returns text[] language sql as $$
    select coalesce(array_agg(sicil_no order by sicil_no), '{}') from pdks.v_soru_gunu $$;
grant usage on schema test to authenticated;
grant execute on all functions in schema test to authenticated;

-- Test verisi (yalnızca sahte) ---------------------------------------------
insert into pdks.departman (ad) values ('UA Montaj'), ('UA Üretim'), ('UA İdari');
insert into pdks.calisan (sicil_no, ad, soyad, departman_id, ise_giris_tarihi)
select s, a, 'Örnek', (select id from pdks.departman where ad = d), '2025-01-01'
from (values ('UA01', 'Bir', 'UA Montaj'), ('UA02', 'İki', 'UA Montaj'), ('UAM1', 'Amir', 'UA Montaj'),
             ('UAU1', 'Üst', 'UA Üretim'), ('UAI1', 'İK', 'UA İdari'), ('UAY1', 'Yön', 'UA İdari'),
             ('UAD1', 'Adm', 'UA İdari')) v(s, a, d);
insert into pdks.kullanici (ad_soyad, eposta, rol, calisan_id, auth_kullanici_id) values
    ('UA Üst Amir', 'ua_ust@ornek.test',   'amir',     test.c('UAU1'), '00000000-0000-0000-0000-0000000020a1'),
    ('UA Amir',     'ua_amir@ornek.test',  'amir',     test.c('UAM1'), '00000000-0000-0000-0000-0000000020a2'),
    ('UA İK',       'ua_ik@ornek.test',    'ik',       test.c('UAI1'), '00000000-0000-0000-0000-0000000020a3'),
    ('UA Yönetici', 'ua_yon@ornek.test',   'yonetici', test.c('UAY1'), '00000000-0000-0000-0000-0000000020a4'),
    ('UA Admin',    'ua_admin@ornek.test', 'admin',    test.c('UAD1'), '00000000-0000-0000-0000-0000000020a5');
update pdks.kullanici set ust_amir_id = test.k('ua_ust@ornek.test') where eposta = 'ua_amir@ornek.test';
update pdks.departman set amir_id = test.k('ua_amir@ornek.test') where ad = 'UA Montaj';
update pdks.departman set amir_id = test.k('ua_ust@ornek.test') where ad = 'UA Üretim';

-- İki gün: 14 ve 15 Ekim. Sorular yalnızca 14 Ekim'de.
insert into pdks.gun_kaydi (calisan_id, is_gunu, vardiya_id, durum, planli_baslangic, planli_bitis, giris_zamani)
select test.c(s), g, 1, 'eksik', g + time '08:00', g + time '16:00', case when s = 'UA01' then g + time '07:55' end
from unnest(array['UA01', 'UA02', 'UAM1']) s, unnest(array[date '2026-10-14', date '2026-10-15']) g;
insert into pdks.amir_sorusu (gun_kaydi_id, soru_turu, aciklama, atanan_id, eskale_edilen_id, durum, son_cevap_tarihi)
select g.id, v.tur, 'Örnek soru', test.k(v.a), test.k(v.e), v.durum, '2026-10-17'
from (values ('UAM1', 'giris_yok', 'ua_ust@ornek.test',  null,                'acik'),
             ('UA01', 'cikis_yok', 'ua_amir@ornek.test', 'ua_ust@ornek.test', 'eskale'),
             ('UA02', 'giris_yok', 'ua_amir@ornek.test', null,                'acik')) v(s, tur, a, e, durum)
join pdks.gun_kaydi g on g.calisan_id = test.c(v.s) and g.is_gunu = '2026-10-14';

-- 1) Yapı -------------------------------------------------------------------
select test.dogrula('v_soru_gunu var ve security_barrier',
    (select 'security_barrier=true' = any (reloptions) from pg_class where oid = 'pdks.v_soru_gunu'::regclass));
select test.dogrula('v_soru_gunu: oturum sorgu başına bir kez denetleniyor',
    (select regexp_count(d, 'pdks\.oturum_[a-z_]+\(') > 0
            and regexp_count(d, 'pdks\.oturum_[a-z_]+\(') = regexp_count(d, 'SELECT pdks\.oturum_[a-z_]+\(')
     from pg_get_viewdef('pdks.v_soru_gunu'::regclass) d));
select test.dogrula('anon v_soru_gunu''nu okuyamaz',
    not has_table_privilege('anon', 'pdks.v_soru_gunu', 'select'));
select test.dogrula('authenticated yalnızca okur',
    has_table_privilege('authenticated', 'pdks.v_soru_gunu', 'select')
    and not has_table_privilege('authenticated', 'pdks.v_soru_gunu', 'insert')
    and not has_table_privilege('authenticated', 'pdks.v_soru_gunu', 'update')
    and not has_table_privilege('authenticated', 'pdks.v_soru_gunu', 'delete'));

set local role authenticated;

-- 2) Üst amir -----------------------------------------------------------------
select test.oturum('ua_ust@ornek.test');
select test.dogrula('üst amir: kendisine atanan ve eskale edilen sorunun çalışanını görüyor',
    test.siciller() = array['UA01', 'UAM1']);
select test.dogrula('üst amir: alt amirde duran (eskale edilmemiş) soruyu görmüyor',
    not exists (select 1 from pdks.v_soru_gunu where sicil_no = 'UA02'));
select test.dogrula('üst amir: sorunun gününü ve planını görüyor',
    (select is_gunu = '2026-10-14' and planli_baslangic = '2026-10-14 08:00' and planli_bitis = '2026-10-14 16:00'
            and giris_zamani = '2026-10-14 07:55' and cikis_zamani is null and ad = 'Bir'
     from pdks.v_soru_gunu where sicil_no = 'UA01'));
select test.dogrula('üst amir: soru kimliği sorunun kendisiyle eşleşiyor',
    (select bool_and(v.soru_id = s.id) from pdks.v_soru_gunu v join pdks.amir_sorusu s on s.id = v.soru_id));
select test.dogrula('üst amir: görünüm çalışan kimliği vermiyor (çalışan sayfasına bağlantı yok)',
    not exists (select 1 from information_schema.columns
                where table_schema = 'pdks' and table_name = 'v_soru_gunu' and column_name in ('calisan_id', 'id')));
select test.dogrula('üst amir: calisan tablosunda başka departmanın çalışanları hâlâ görünmüyor',
    not exists (select 1 from pdks.calisan where sicil_no in ('UA01', 'UA02', 'UAM1')));
select test.dogrula('üst amir: gun_kaydi tablosunda başka departmanın günleri hâlâ görünmüyor',
    not exists (select 1 from pdks.gun_kaydi g where g.calisan_id in (test.c('UA01'), test.c('UA02'), test.c('UAM1'))));

-- 3) Alt amir -----------------------------------------------------------------
select test.oturum('ua_amir@ornek.test');
select test.dogrula('alt amir: kendisine atanan soruları görüyor, kendi kaydının sorusunu görmüyor',
    test.siciller() = array['UA01', 'UA02']);
select test.dogrula('alt amir: kendi bölümündeki çalışanı calisan tablosundan da görüyor (bağlantı çalışır)',
    (select count(*) = 2 from pdks.calisan where sicil_no in ('UA01', 'UA02')));

-- 4) Diğer roller hiçbir satır görmüyor (kendi tablolarından okurlar) -----------
do $$
declare o text;
begin
    foreach o in array array['ua_ik@ornek.test', 'ua_yon@ornek.test', 'ua_admin@ornek.test'] loop
        perform test.oturum(o);
        perform test.dogrula(o || ': v_soru_gunu boş', not exists (select 1 from pdks.v_soru_gunu));
    end loop;
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000020ff","role":"authenticated"}', true);
    perform test.dogrula('bağlı olmayan oturum: v_soru_gunu boş', not exists (select 1 from pdks.v_soru_gunu));
end $$;

rollback;
