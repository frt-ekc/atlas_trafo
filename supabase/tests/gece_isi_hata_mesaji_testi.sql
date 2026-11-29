-- =====================================================================
-- Gece işi hata mesajı (20270103020000_gece_isi_hata_mesaji.sql, T-25)
--   * Soru atanacak kimse yoksa (departmanın amiri, vekili, üst amiri ve aktif İK yok) gece işi
--     yine o günü bütün olarak geri alır ("hatali"), ama mesaj Türkçedir: hangi adım, hangi çalışan
--     (sicil, ad), hangi gün ve ne yapılacağı. Ham İngilizce kısıt mesajı görünmez.
--   * Teknik bağlam gece_isi.ozet'te (hata_adimi, hata_baglami); ekran özetten yalnızca sayıları gösterir.
--   * Sorun giderilince (İK aktif) aynı gün yeniden çalıştırılır ve başarılı olur.
--   * Doğrudan soru ekleme: atanan kimse yoksa aynı Türkçe hata.
--   * Başarılı gecede davranış değişmedi (ozet sayıları, hata mesajı boş).
-- Testin kendi sahte verisi kullanılır; örnek veri yüklü olsun olmasın çalışır.
-- Her şey tek işlemde çalışır ve sonda geri alınır (ROLLBACK).
-- Çalıştırma: psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/gece_isi_hata_mesaji_testi.sql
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
create function test.c(p text) returns bigint language sql as $$
    select id from pdks.calisan where sicil_no = p $$;

-- Test verisi (yalnızca sahte) ---------------------------------------------
--   HM Amirsiz: amiri, vekili olmayan departman. HM01: 4 Mart 2030'da planlı ama hiç okutması yok
--   → gece işi "hiç kayıt yok" sorusu açar. HMI1: İK (sonradan pasif yapılır).
--   PDKS dosyası 3–5 Mart için yüklü (veri tam).
insert into pdks.departman (ad) values ('HM Amirsiz'), ('HM İK');
insert into pdks.calisan (sicil_no, ad, soyad, departman_id, ise_giris_tarihi) values
    ('HM01', 'Deniz', 'Kayıtsız', (select id from pdks.departman where ad = 'HM Amirsiz'), '2025-01-01'),
    ('HMI1', 'İpek',  'İK',       (select id from pdks.departman where ad = 'HM İK'),      '2025-01-01');
insert into pdks.kullanici (ad_soyad, eposta, rol, calisan_id)
values ('x', 'hm_ik@ornek.test', 'ik', test.c('HMI1'));
insert into pdks.kart (kart_no, calisan_id) values ('HM-K01', test.c('HM01'));
insert into pdks.vardiya_plani (calisan_id, tarih, vardiya_id)
values (test.c('HM01'), '2030-03-04', (select id from pdks.vardiya_tanim order by id limit 1));
insert into pdks.aktarim (kaynak, dosya_adi, dosya_ozeti, veri_tarihi, satir_sayisi)
select 'pdks', 'hm_' || g::date || '.csv', 'hm-ozet-' || g::date, g::date, 0
from generate_series('2030-03-03'::date, '2030-03-05'::date, '1 day') g;

-- Bütün İK hesapları pasif: soru kimseye atanamaz
create temp table aktif_ik on commit drop as select id from pdks.kullanici where rol = 'ik' and aktif;
update pdks.kullanici set aktif = false where id in (select id from aktif_ik);

-- 1) Gece işi hata verir; mesaj Türkçe ve çalışanı söyler -------------------------------
select pdks.gece_isi_calistir('2030-03-04');
select test.dogrula('gece işi o günü hatalı bitirdi',
    (select durum from pdks.gece_isi where islenen_gun = '2030-03-04') = 'hatali');
select test.dogrula('mesaj hangi adımda durduğunu söylüyor',
    (select hata_mesaji from pdks.gece_isi where islenen_gun = '2030-03-04') like 'Gece işi "amir sorularının açılması" adımında durdu:%');
select test.dogrula('mesaj çalışanın sicilini, adını ve gününü söylüyor',
    (select hata_mesaji from pdks.gece_isi where islenen_gun = '2030-03-04') like '%HM01 Deniz Kayıtsız%04.03.2030%');
select test.dogrula('mesaj ne yapılacağını söylüyor',
    (select hata_mesaji from pdks.gece_isi where islenen_gun = '2030-03-04') like '%İK hesabını aktif edin%');
select test.dogrula('ham İngilizce kısıt mesajı görünmüyor',
    (select hata_mesaji from pdks.gece_isi where islenen_gun = '2030-03-04') not like '%violates%');
select test.dogrula('teknik bağlam özette: hata adımı ve bağlam',
    (select ozet->>'hata_adimi' = 'amir sorularının açılması' and ozet->>'hata_baglami' like '%amir_sorusu_atanan_var%'
     from pdks.gece_isi where islenen_gun = '2030-03-04'));
select test.dogrula('özette sayı yok (ekran yalnızca sayıları gösterir; yarım iş sayılmaz)',
    not exists (select 1 from pdks.gece_isi g, jsonb_each(g.ozet) e
                where g.islenen_gun = '2030-03-04' and jsonb_typeof(e.value) = 'number'));
select test.dogrula('gün bütün olarak geri alındı: HM01''in gün kaydı yok',
    not exists (select 1 from pdks.gun_kaydi where calisan_id = test.c('HM01') and is_gunu = '2030-03-04'));

-- 2) Sorun giderilince gün yeniden çalıştırılır ve başarılı olur ------------------------
update pdks.kullanici set aktif = true where id in (select id from aktif_ik) or eposta = 'hm_ik@ornek.test';
select pdks.gece_isi_calistir('2030-03-04');
select test.dogrula('İK aktif olunca aynı gün başarılı',
    (select durum from pdks.gece_isi where islenen_gun = '2030-03-04' order by id desc limit 1) = 'basarili');
select test.dogrula('başarılı gecede hata mesajı boş, özet sayılarla dolu',
    (select hata_mesaji is null and (ozet->>'gun_kaydi')::int >= 1 and ozet ? 'soru' and not ozet ? 'hata_adimi'
     from pdks.gece_isi where islenen_gun = '2030-03-04' order by id desc limit 1));
select test.dogrula('soru aktif İK''ya atandı',
    exists (select 1 from pdks.amir_sorusu q join pdks.gun_kaydi g on g.id = q.gun_kaydi_id
            join pdks.kullanici k on k.id = q.atanan_id
            where g.calisan_id = test.c('HM01') and k.rol = 'ik' and k.aktif));

-- 3) Atanan kimse olmayan soru doğrudan da eklenemez; mesaj aynı ------------------------
update pdks.kullanici set aktif = false where rol = 'ik' and aktif;
select test.hata('atanansız soru eklenemez; mesaj Türkçe ve çalışanı söylüyor', 'Soru atanacak kimse yok: HM01 Deniz Kayıtsız',
    $$insert into pdks.amir_sorusu (gun_kaydi_id, soru_turu, durum, atanan_id, son_cevap_tarihi)
      select g.id, 'hic_kayit_yok', 'acik', null, '2030-03-08'
      from pdks.gun_kaydi g where g.calisan_id = test.c('HM01') and g.is_gunu = '2030-03-04'$$);

select test.dogrula('amir_sorusu_atanan_var herkese (PUBLIC) ve anon''a açık değil',
    not has_function_privilege('anon', 'pdks.amir_sorusu_atanan_var()', 'execute'));
select test.dogrula('gece_isi_calistir search_path''inde pg_temp var (T-03)',
    exists (select 1 from pg_proc where oid = 'pdks.gece_isi_calistir(date)'::regprocedure
            and array_to_string(proconfig, ',') like '%pg_temp%'));

do $$ begin raise notice 'TÜM TESTLER GEÇTİ'; end $$;
rollback;
