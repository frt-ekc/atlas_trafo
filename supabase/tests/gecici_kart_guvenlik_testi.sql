-- =====================================================================
-- Geçici kart işlemlerini yalnızca güvenlik yapar (20270101000000_gecici_kart_guvenlik.sql)
--   İK ve yönetici kart veremez, iade alamaz, durum değiştiremez; kartları ve zimmetleri görür.
-- Testin kendi sahte verisi; örnek veri yüklü olsun olmasın çalışır.
-- Her şey tek işlemde çalışır ve sonda geri alınır (ROLLBACK).
-- Çalıştırma: psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/gecici_kart_guvenlik_testi.sql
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
create function test.gkart(p text) returns bigint language sql security definer as $$
    select id from pdks.gecici_kart where kart_no = p $$;
create function test.zimmet(p text) returns pdks.gecici_kart_zimmet language sql security definer as $$
    select z.* from pdks.gecici_kart_zimmet z join pdks.gecici_kart g on g.id = z.gecici_kart_id
    where g.kart_no = p order by z.id desc limit 1 $$;
grant usage on schema test to authenticated;
grant execute on all functions in schema test to authenticated;

-- Test verisi (yalnızca sahte) ---------------------------------------------
--   GY01: kart alan çalışan. GYI1: İK. GYY1: yönetici. GYG1: güvenlik. GY-K1, GY-K2: geçici kartlar.
insert into pdks.departman (ad) values ('GY Üretim');
insert into pdks.calisan (sicil_no, ad, soyad, departman_id, ise_giris_tarihi)
select s, 'Ad' || s, 'Örnek', (select id from pdks.departman where ad = 'GY Üretim'), '2025-01-01'
from unnest(array['GY01','GYI1','GYY1','GYG1']) s;
insert into pdks.kullanici (ad_soyad, eposta, rol, calisan_id, auth_kullanici_id) values
    ('x', 'gy_ik@ornek.test',  'ik',       test.c('GYI1'), '00000000-0000-0000-0000-0000000009b1'),
    ('x', 'gy_yon@ornek.test', 'yonetici', test.c('GYY1'), '00000000-0000-0000-0000-0000000009b2'),
    ('x', 'gy_gv@ornek.test',  'guvenlik', test.c('GYG1'), '00000000-0000-0000-0000-0000000009b3');
insert into pdks.gecici_kart (kart_no) values ('GY-K1'), ('GY-K2');

set local role authenticated;

-- 1) İK kart veremez, iade alamaz, durum değiştiremez ----------------------------------------
select test.oturum('gy_ik@ornek.test');
select test.hata('İK geçici kart veremez', 'yetkiniz yok',
    $$select pdks.gecici_kart_ver(test.gkart('GY-K1'), test.c('GY01'), 'Kartını unuttu')$$);

-- Güvenlik kartı verir; zimmeti veren güvenlik kullanıcısıdır
select test.oturum('gy_gv@ornek.test');
select test.dogrula('güvenlik geçici kart verir',
    pdks.gecici_kart_ver(test.gkart('GY-K1'), test.c('GY01'), 'Kartını unuttu') is not null);
select test.dogrula('zimmeti veren güvenlik kullanıcısı',
    (test.zimmet('GY-K1')).veren_id = test.k('gy_gv@ornek.test'));

select test.oturum('gy_ik@ornek.test');
select test.dogrula('İK zimmeti görür',
    exists (select 1 from pdks.gecici_kart_zimmet where id = (test.zimmet('GY-K1')).id));
select test.hata('İK geçici kartı iade alamaz', 'yetkiniz yok',
    $$select pdks.gecici_kart_iade_al((test.zimmet('GY-K1')).id)$$);
select test.hata('İK geçici kartın durumunu değiştiremez (kayıp)', 'yetkiniz yok',
    $$select pdks.gecici_kart_durum(test.gkart('GY-K1'), 'kayip', 'Çalışan kaybettiğini bildirdi')$$);
select test.hata('İK geçici kartı iptal edemez', 'yetkiniz yok',
    $$select pdks.gecici_kart_durum(test.gkart('GY-K2'), 'iptal', 'Kart kırıldı, kullanımdan kaldırıldı')$$);

-- 2) Yönetici de yalnızca okur ----------------------------------------------------------------
select test.oturum('gy_yon@ornek.test');
select test.dogrula('yönetici kartları görür',
    exists (select 1 from pdks.gecici_kart where kart_no = 'GY-K1'));
select test.hata('yönetici geçici kart veremez', 'yetkiniz yok',
    $$select pdks.gecici_kart_ver(test.gkart('GY-K2'), test.c('GY01'))$$);
select test.hata('yönetici geçici kartı iade alamaz', 'yetkiniz yok',
    $$select pdks.gecici_kart_iade_al((test.zimmet('GY-K1')).id)$$);
select test.hata('yönetici geçici kartın durumunu değiştiremez', 'yetkiniz yok',
    $$select pdks.gecici_kart_durum(test.gkart('GY-K2'), 'iptal', 'Kart kırıldı, kullanımdan kaldırıldı')$$);

-- 3) Zimmet İK'nın denemelerinden etkilenmedi; iadeyi güvenlik alır ----------------------------
select test.oturum('gy_gv@ornek.test');
select test.dogrula('İK denemelerinden sonra zimmet hâlâ açık',
    (test.zimmet('GY-K1')).iade_zamani is null);
select test.dogrula('kartlar hâlâ aktif',
    (select count(*) from pdks.gecici_kart where kart_no in ('GY-K1', 'GY-K2') and durum = 'aktif') = 2);
select pdks.gecici_kart_iade_al((test.zimmet('GY-K1')).id);
select test.dogrula('güvenlik iade alır; iade alan güvenlik kullanıcısı',
    (test.zimmet('GY-K1')).iade_zamani is not null
    and (test.zimmet('GY-K1')).iade_alan_id = test.k('gy_gv@ornek.test'));
select pdks.gecici_kart_durum(test.gkart('GY-K2'), 'kayip', 'Çalışan kaybettiğini bildirdi');
select test.dogrula('güvenlik kartın durumunu değiştirir',
    (select durum from pdks.gecici_kart where kart_no = 'GY-K2') = 'kayip');
reset role;

do $$ begin raise notice 'TÜM TESTLER GEÇTİ'; end $$;
rollback;
