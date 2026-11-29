-- =====================================================================
-- Arıza tarihi testleri (20270102010000_ariza_tarihi.sql, T-55)
--   * başlangıç ya da bitiş bugünden (İstanbul) ileri olamaz
--   * bitiş başlangıçtan sonra olmalı; mesaj Türkçe
--   * geçerli arıza (bitişli, bitişsiz, bugün başlayan) eskisi gibi kaydedilir
--   * arıza girmeyi yalnızca İK yapar
-- Testin kendi sahte verisi kullanılır; örnek veri yüklü olsun olmasın çalışır.
-- Her şey tek işlemde çalışır ve sonda geri alınır (ROLLBACK).
-- Çalıştırma: psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/ariza_tarihi_testi.sql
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
create function test.okuyucu() returns smallint language sql security definer as $$
    select id from pdks.okuyucu where kod = 'AT-PDKS' $$;
create function test.ariza_sayisi() returns bigint language sql security definer as $$
    select count(*) from pdks.ariza where okuyucu_id = test.okuyucu() $$;
grant usage on schema test to authenticated;
grant execute on all functions in schema test to authenticated;

-- Test verisi (yalnızca sahte) ---------------------------------------------
--   ATI1: İK. ATA1: amir. AT-PDKS: okuyucu. Bugün: 10.03.2030.
insert into pdks.departman (ad) values ('AT Üretim');
insert into pdks.calisan (sicil_no, ad, soyad, departman_id, ise_giris_tarihi)
select s, 'Ad' || s, 'Örnek', (select id from pdks.departman where ad = 'AT Üretim'), '2025-01-01'
from unnest(array['ATI1','ATA1']) s;
insert into pdks.kullanici (ad_soyad, eposta, rol, calisan_id, auth_kullanici_id) values
    ('x', 'at_ik@ornek.test',   'ik',   test.c('ATI1'), '00000000-0000-0000-0000-000000000a51'),
    ('x', 'at_amir@ornek.test', 'amir', test.c('ATA1'), '00000000-0000-0000-0000-000000000a52');
insert into pdks.okuyucu (kod, ad, sistem) values ('AT-PDKS', 'AT PDKS okuyucusu', 'pdks');

set local role authenticated;
select test.oturum('at_ik@ornek.test');

-- 1) Reddedilenler -------------------------------------------------------------------------
select test.hata('ileri tarihli başlangıç reddedilir', 'bugünden ileri',
    $$select pdks.ariza_gir(test.okuyucu(), '2030-03-11 08:00+03', null, 'yarın')$$);
select test.hata('bir yıl sonrasına arıza reddedilir', 'bugünden ileri',
    $$select pdks.ariza_gir(test.okuyucu(), '2031-01-01 08:00+03', '2031-01-01 09:00+03', 'yanlış yıl')$$);
select test.hata('bitiş başlangıçtan önce olamaz; mesaj Türkçe', 'başlangıcından sonra olmalıdır',
    $$select pdks.ariza_gir(test.okuyucu(), '2030-03-09 10:00+03', '2030-03-09 09:00+03', 'ters')$$);
select test.hata('bitiş başlangıçla aynı olamaz', 'başlangıcından sonra olmalıdır',
    $$select pdks.ariza_gir(test.okuyucu(), '2030-03-09 10:00+03', '2030-03-09 10:00+03', 'sıfır süre')$$);
select test.hata('bitiş bugünden ileri olamaz', 'bitişi bugünden ileri',
    $$select pdks.ariza_gir(test.okuyucu(), '2030-03-09 10:00+03', '2030-03-12 10:00+03', 'tahmini bitiş')$$);
select test.hata('başlangıç boş olamaz', 'başlangıç zamanı girilmelidir',
    $$select pdks.ariza_gir(test.okuyucu(), null, null, 'boş')$$);
select test.dogrula('reddedilen denemeler hiç kayıt bırakmadı', test.ariza_sayisi() = 0);

-- 2) Geçerli arızalar eskisi gibi kaydedilir --------------------------------------------------
select test.dogrula('geçmişte başlayıp biten arıza kaydedilir',
    pdks.ariza_gir(test.okuyucu(), '2030-03-08 07:00+03', '2030-03-08 09:30+03', 'okuyucu kilitlendi') is not null);
select test.dogrula('bitişsiz arıza kaydedilir',
    pdks.ariza_gir(test.okuyucu(), '2030-03-09 14:00+03', null, 'devam ediyor') is not null);
select test.dogrula('bugün başlayıp bugün biten arıza kaydedilir',
    pdks.ariza_gir(test.okuyucu(), '2030-03-10 06:00+03', '2030-03-10 07:00+03', 'sabah') is not null);
select test.dogrula('İstanbul gece yarısı sınırı: 10.03 23:30 (UTC 20:30) bugündür',
    pdks.ariza_gir(test.okuyucu(), '2030-03-10 20:30+00', null, 'gece') is not null);
select test.hata('İstanbul gece yarısı sınırı: 11.03 00:30 (UTC 21:30, 10.03) yarındır', 'bugünden ileri',
    $$select pdks.ariza_gir(test.okuyucu(), '2030-03-10 21:30+00', null, 'gece yarısı sonrası')$$);
select test.dogrula('dört geçerli arıza kaydedildi; hepsi manuel ve onaylı',
    test.ariza_sayisi() = 4
    and (select bool_and(kaynak = 'manuel' and durum = 'onaylandi') from pdks.ariza where okuyucu_id = test.okuyucu()));

-- 3) Yetki değişmedi ---------------------------------------------------------------------------
select test.oturum('at_amir@ornek.test');
select test.hata('amir arıza giremez', 'yetkiniz yok',
    $$select pdks.ariza_gir(test.okuyucu(), '2030-03-08 07:00+03', '2030-03-08 08:00+03', 'amir')$$);
reset role;

select test.dogrula('ariza_gir herkese (PUBLIC) ve anon''a açık değil',
    not has_function_privilege('anon', 'pdks.ariza_gir(smallint, timestamptz, timestamptz, text)', 'execute'));
select test.dogrula('ariza_gir search_path''inde pg_temp var (T-03)',
    exists (select 1 from pg_proc where oid = 'pdks.ariza_gir(smallint, timestamptz, timestamptz, text)'::regprocedure
            and array_to_string(proconfig, ',') like '%pg_temp%'));

do $$ begin raise notice 'TÜM TESTLER GEÇTİ'; end $$;
rollback;
