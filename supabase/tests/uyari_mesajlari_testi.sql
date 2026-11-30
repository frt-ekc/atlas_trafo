-- =====================================================================
-- Uyarı mesajları (20270104020000_uyari_mesajlari.sql)
--   Her uyarı türü bu testin kendi sahte verisiyle gerçekten üretilir ve mesajı denetlenir:
--   * boş değil, doldurulmamış yer tutucu (%s) yok, kod adı (alt çizgili kelime) yok;
--   * kimin ne yapması gerektiğini söylüyor ("… gerekiyor" ya da "Yapılacak bir iş yok");
--     amirsiz_departman yalnızca olanı söyler (soruların kime açıldığı);
--   * sayı 0 olunca o cümle parçası yazılmıyor ("0 fazla mesai planı", "0 izin kaydı" yok);
--   * tarihten hemen sonra ek yok ("06.12.2026'ya" değil, "06.12.2026 gününe");
--   * soru_eskale mesajında çalışanın, amirin, üst amirin ve İK'nın adı geçiyor.
--   Yalnızca mesaj metni değişti; hangi uyarının yazıldığı ve sayısı eski testlerde denetlenir.
-- Testin kendi sahte verisi kullanılır (Şubat–Mart 2026); örnek veri yüklü olsun olmasın çalışır.
-- Her şey tek işlemde çalışır ve sonda geri alınır (ROLLBACK).
-- Çalıştırma: psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/uyari_mesajlari_testi.sql
-- =====================================================================
\pset tuples_only on
\pset format unaligned
begin;
set local timezone = 'Europe/Istanbul';
set local pdks.test_bugun = '2026-03-20';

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
create function test.hv(p_sicil text, p_gun date) returns pdks.fazla_mesai_inceleme language sql security definer as $$
    select * from pdks.fazla_mesai_inceleme where calisan_id = test.c(p_sicil) and is_gunu = p_gun $$;
-- Bu testin yazdığı uyarılar: test başında var olan en büyük uyarı numarasından sonrakiler
create temp table baslangic on commit drop as select coalesce(max(id), 0) as id from pdks.uyari;
create function test.uyarilar(p_tur text) returns setof pdks.uyari language sql security definer as $$
    select * from pdks.uyari where id > (select id from baslangic) and tur = p_tur order by id $$;
create function test.mesaj(p_tur text, p_icerir text default '') returns text language sql security definer as $$
    select mesaj from test.uyarilar(p_tur) where mesaj like '%' || p_icerir || '%' order by id limit 1 $$;
grant usage on schema test to authenticated;
grant execute on all functions in schema test to authenticated;
grant select on baslangic to authenticated;

-- Test verisi (yalnızca sahte) ---------------------------------------------
insert into pdks.departman (ad, yaka) values ('UM Montaj', 'mavi'), ('UM Bakım', 'mavi'), ('UM İdari', 'beyaz');
insert into pdks.calisan (sicil_no, ad, soyad, departman_id, ise_giris_tarihi)
select s, a, sy, (select id from pdks.departman where ad = d), '2025-01-01'
from (values
    ('UMU1', 'Levent', 'Sarıtaş', 'UM İdari'), ('UMA1', 'Aylin', 'Kaplan', 'UM İdari'),
    ('UMB1', 'Rıza', 'Kalkancı', 'UM İdari'),  ('UMI1', 'Elif', 'Şenay', 'UM İdari'),
    ('UMG1', 'Gürkan', 'Bekçi', 'UM İdari'),   ('UMS1', 'Selin', 'Güvenç', 'UM İdari'),
    ('UMY1', 'Yasin', 'Sistemci', 'UM İdari'),
    ('UM01', 'Deniz', 'Akın', 'UM Montaj'),    ('UM02', 'Ece', 'Bulut', 'UM Montaj'),
    ('UM03', 'Cem', 'Doğanay', 'UM Montaj'),   ('UM04', 'Kaan', 'Erdem', 'UM Montaj'),
    ('UM05', 'Mert', 'Yalın', 'UM Montaj'),    ('UM06', 'İlhan', 'Doğan', 'UM Montaj'),
    ('UM07', 'Berk', 'Altın', 'UM Montaj'),    ('UM08', 'Ferda', 'Kınık', 'UM Montaj'),
    ('UM09', 'Ramazan', 'Öz', 'UM Montaj'),    ('UM10', 'Tuna', 'Öz', 'UM Montaj'),
    ('UM11', 'Okan', 'Arı', 'UM Montaj'),      ('UM12', 'Nur', 'Çıkar', 'UM Montaj'),
    ('UM13', 'Barış', 'Yalçınkaya', 'UM Bakım'), ('UM14', 'Sevgi', 'Ayrık', 'UM Montaj'),
    ('UM15', 'Can', 'Gecer', 'UM Montaj')) v(s, a, sy, d);
insert into pdks.kullanici (ad_soyad, eposta, rol, calisan_id, auth_kullanici_id) values
    ('x', 'um_mudur@ornek.test', 'amir',     test.c('UMU1'), '00000000-0000-0000-0000-00000000c0a1'),
    ('x', 'um_bakim@ornek.test', 'amir',     test.c('UMB1'), '00000000-0000-0000-0000-00000000c0a2'),
    ('x', 'um_ik@ornek.test',    'ik',       test.c('UMI1'), '00000000-0000-0000-0000-00000000c0a3'),
    ('x', 'um_guv@ornek.test',   'guvenlik', test.c('UMG1'), '00000000-0000-0000-0000-00000000c0a4'),
    ('x', 'um_isg@ornek.test',   'isg',      test.c('UMS1'), '00000000-0000-0000-0000-00000000c0a5'),
    ('x', 'um_admin@ornek.test', 'admin',    test.c('UMY1'), '00000000-0000-0000-0000-00000000c0a6');
insert into pdks.kullanici (ad_soyad, eposta, rol, calisan_id, auth_kullanici_id, ust_amir_id) values
    ('x', 'um_amir@ornek.test', 'amir', test.c('UMA1'), '00000000-0000-0000-0000-00000000c0a7', test.k('um_mudur@ornek.test'));
update pdks.departman set amir_id = test.k('um_amir@ornek.test')  where ad = 'UM Montaj';
update pdks.departman set amir_id = test.k('um_bakim@ornek.test') where ad = 'UM Bakım';

insert into pdks.kart (kart_no, calisan_id)
select 'UM-K' || substr(s, 3), test.c(s)
from unnest(array['UM01','UM02','UM03','UM04','UM05','UM06','UM07','UM08','UM09','UM10','UM11','UM12','UM13','UM15','UMI1']) s;
-- UM04'ün eski kartı 1 Mart'ta iptal edildi
insert into pdks.kart (kart_no, calisan_id, durum, iptal_nedeni, verilis_tarihi, iptal_zamani)
values ('UM-K04E', test.c('UM04'), 'iptal', 'kayip', '2025-01-01', '2026-03-01 09:00+03');
insert into pdks.gecici_kart (kart_no) values ('UM-GK1'), ('UM-GK2');
insert into pdks.bolge (kod, ad) values ('UM-BOYA', 'UM Boyahane');
insert into pdks.okuyucu (kod, ad, sistem, bolge_id) values
    ('UM-PDKS', 'UM montaj PDKS', 'pdks', null), ('UM-PDKS2', 'UM bakım PDKS', 'pdks', null),
    ('UM-KAPI', 'UM tesis kapısı', 'kapi', null),
    ('UM-BOYA', 'UM boyahane kapısı', 'kapi', (select id from pdks.bolge where ad = 'UM Boyahane'));

-- Vardiya planı: 2 Mart gündüz (UM07 hariç: planı yok); UM11 2–4 Mart; UM02 5 Mart (fazla mesai planı için)
insert into pdks.vardiya_plani (calisan_id, tarih, vardiya_id, giren_id)
select test.c(v.s), v.g, (select id from pdks.vardiya_tanim where kod = 'GUNDUZ'), test.k('um_ik@ornek.test')
from (select s, date '2026-03-02' as g from unnest(array['UM01','UM02','UM03','UM04','UM05','UM06','UM08','UM09','UM10','UM11']) s
      union all values ('UM11', date '2026-03-03'), ('UM11', date '2026-03-04'), ('UM02', date '2026-03-05')) v;
-- UM15 2 Mart gece vardiyasında (22:00–06:00): gece çalışması sınırı (bu işlemde 30 dk) aşılır
insert into pdks.vardiya_plani (calisan_id, tarih, vardiya_id, giren_id)
values (test.c('UM15'), '2026-03-02', (select id from pdks.vardiya_tanim where kod = 'V3'), test.k('um_ik@ornek.test'));

-- İSG: UM09'un muayenesi 15 Şubat'ta bitti; UM10'unki 15 Mart'ta bitecek; diğerlerinin belgesi tam
insert into pdks.isg_belge (calisan_id, tur, gecerlilik_bitis, giren_id)
select test.c(s), t, '2027-01-01', test.k('um_isg@ornek.test')
from unnest(array['UM01','UM02','UM03','UM04','UM05','UM06','UM07','UM08','UM11','UM13','UM15']) s,
     unnest(array['isg_egitimi', 'saglik_muayenesi']) t;
insert into pdks.isg_belge (calisan_id, tur, gecerlilik_bitis, giren_id) values
    (test.c('UM09'), 'isg_egitimi', '2027-01-01', test.k('um_isg@ornek.test')),
    (test.c('UM09'), 'saglik_muayenesi', '2026-02-15', test.k('um_isg@ornek.test')),
    (test.c('UM10'), 'isg_egitimi', '2027-01-01', test.k('um_isg@ornek.test')),
    (test.c('UM10'), 'saglik_muayenesi', '2026-03-15', test.k('um_isg@ornek.test')),
    -- UM12'nin İSG eğitimi kaydı yok (belge yok uyarısı için)
    (test.c('UM12'), 'saglik_muayenesi', '2027-01-01', test.k('um_isg@ornek.test'));
insert into pdks.vardiya_plani (calisan_id, tarih, vardiya_id, giren_id)
values (test.c('UM12'), '2026-03-02', (select id from pdks.vardiya_tanim where kod = 'GUNDUZ'), test.k('um_ik@ornek.test'));

-- Yazılı fazla mesai onayı: UM02 (2026)
insert into pdks.fazla_mesai_onayi (calisan_id, yil, imza_tarihi, belge_no, giren_id)
values (test.c('UM02'), 2026, '2026-01-02', 'UM-FMO-2', test.k('um_ik@ornek.test'));
-- UM08 2 Mart'ta yıllık izinli
insert into pdks.izin (calisan_id, tur, baslangic, bitis, giren_id)
values (test.c('UM08'), 'yillik', '2026-03-02', '2026-03-02', test.k('um_ik@ornek.test'));

-- Ayarlar (yalnızca bu işlemde): arıza için tek kişi yeter, gece sınırı 30 dk, ayda 1 geçici kart bildirilir
update pdks.ayar set deger = 1  where anahtar = 'ariza_suphe_kisi';
update pdks.ayar set deger = 30 where anahtar = 'gece_calisma_sinir_dk';
update pdks.ayar set deger = 1  where anahtar = 'sik_kart_unutma_esigi';

-- Dosyalar: PDKS ve kapı 2–6 Mart; yemekhane ve servis yok (dosya_gelmedi)
insert into pdks.aktarim (kaynak, dosya_adi, dosya_ozeti, veri_tarihi, satir_sayisi)
select k, 'um_' || k || '_' || g::date || '.csv', 'um-' || k || '-' || g::date, g::date, 0
from unnest(array['pdks', 'kapi']) k, generate_series('2026-03-02'::date, '2026-03-06'::date, '1 day') g;

create temp table um_okutma (s text, kart text, okuyucu text, gun date, saat text, yon text) on commit drop;
insert into um_okutma values
    -- UM01: vardiyadan sonra 18:30'a kadar, onay yok; 11:00'de yetkisiz bölgeye girdi
    ('UM01', 'UM-K01', 'UM-PDKS', '2026-03-02', '07:50', 'giris'), ('UM01', 'UM-K01', 'UM-PDKS', '2026-03-02', '18:30', 'cikis'),
    ('UM01', 'UM-K01', 'UM-BOYA', '2026-03-02', '11:00', 'giris'),
    -- UM02: onay var, plan yok, 18:30
    ('UM02', 'UM-K02', 'UM-PDKS', '2026-03-02', '07:50', 'giris'), ('UM02', 'UM-K02', 'UM-PDKS', '2026-03-02', '18:30', 'cikis'),
    -- UM03: 06:50–20:40 (günlük sınır ve gece çalışması)
    ('UM03', 'UM-K03', 'UM-PDKS', '2026-03-02', '06:50', 'giris'), ('UM03', 'UM-K03', 'UM-PDKS', '2026-03-02', '20:40', 'cikis'),
    -- UM04: önce iptal edilmiş eski kart, sonra yeni kart
    ('UM04', 'UM-K04E', 'UM-PDKS', '2026-03-02', '07:45', 'giris'), ('UM04', 'UM-K04', 'UM-PDKS', '2026-03-02', '07:46', 'giris'),
    ('UM04', 'UM-K04', 'UM-PDKS', '2026-03-02', '17:05', 'cikis'),
    -- UM05: geçici kartla geldi, asıl kartı kapıda okutuldu
    ('UM05', 'UM-GK1', 'UM-PDKS', '2026-03-02', '07:52', 'giris'), ('UM05', 'UM-GK1', 'UM-PDKS', '2026-03-02', '17:06', 'cikis'),
    -- Zimmetsiz geçici kart
    ('-',    'UM-GK2', 'UM-PDKS', '2026-03-02', '09:00', 'giris'),
    -- UM07: planı yokken 4 Mart 08:00–13:00
    ('UM07', 'UM-K07', 'UM-PDKS', '2026-03-04', '08:00', 'giris'), ('UM07', 'UM-K07', 'UM-PDKS', '2026-03-04', '13:00', 'cikis'),
    -- UM08: izinli günde 08:00–17:05
    ('UM08', 'UM-K08', 'UM-PDKS', '2026-03-02', '08:00', 'giris'), ('UM08', 'UM-K08', 'UM-PDKS', '2026-03-02', '17:05', 'cikis'),
    -- UM09: muayenesi dolmuş, geldi
    ('UM09', 'UM-K09', 'UM-PDKS', '2026-03-02', '07:55', 'giris'), ('UM09', 'UM-K09', 'UM-PDKS', '2026-03-02', '17:05', 'cikis'),
    -- UM12: İSG eğitimi kaydı yok, geldi
    ('UM12', 'UM-K12', 'UM-PDKS', '2026-03-02', '07:55', 'giris'), ('UM12', 'UM-K12', 'UM-PDKS', '2026-03-02', '17:05', 'cikis'),
    -- UM11: 2–3 Mart UM-PDKS2'de okuttu; 4 Mart'ta PDKS-2 sessiz, yalnızca kapı kaydı var (arıza şüphesi)
    ('UM11', 'UM-K11', 'UM-PDKS2', '2026-03-02', '07:55', 'giris'), ('UM11', 'UM-K11', 'UM-PDKS2', '2026-03-02', '17:05', 'cikis'),
    ('UM11', 'UM-K11', 'UM-PDKS2', '2026-03-03', '07:55', 'giris'), ('UM11', 'UM-K11', 'UM-PDKS2', '2026-03-03', '17:05', 'cikis'),
    -- UM15: gece vardiyası
    ('UM15', 'UM-K15', 'UM-PDKS', '2026-03-02', '21:52', 'giris'), ('UM15', 'UM-K15', 'UM-PDKS', '2026-03-03', '06:04', 'cikis');
insert into pdks.ham_okutma (aktarim_id, okuyucu_id, kart_no, okutma_zamani, yon)
select (select id from pdks.aktarim where dosya_ozeti = 'um-pdks-' || o.gun), (select id from pdks.okuyucu where kod = o.okuyucu),
       o.kart, (o.gun || ' ' || o.saat || '+03')::timestamptz, o.yon
from um_okutma o join pdks.okuyucu ok on ok.kod = o.okuyucu and ok.sistem = 'pdks';
insert into pdks.kanit_kaydi (aktarim_id, okuyucu_id, kaynak, kart_no, okutma_zamani, yon)
select (select id from pdks.aktarim where dosya_ozeti = 'um-kapi-' || o.gun), (select id from pdks.okuyucu where kod = o.okuyucu),
       'kapi', o.kart, (o.gun || ' ' || o.saat || '+03')::timestamptz, o.yon
from um_okutma o join pdks.okuyucu ok on ok.kod = o.okuyucu and ok.sistem = 'kapi';
insert into pdks.kanit_kaydi (aktarim_id, okuyucu_id, kaynak, kart_no, okutma_zamani, yon) values
    ((select id from pdks.aktarim where dosya_ozeti = 'um-kapi-2026-03-02'), (select id from pdks.okuyucu where kod = 'UM-KAPI'),
     'kapi', 'UM-K05', '2026-03-02 12:00+03', 'giris'),
    ((select id from pdks.aktarim where dosya_ozeti = 'um-kapi-2026-03-04'), (select id from pdks.okuyucu where kod = 'UM-KAPI'),
     'kapi', 'UM-K11', '2026-03-04 07:45+03', 'giris'),
    ((select id from pdks.aktarim where dosya_ozeti = 'um-kapi-2026-03-04'), (select id from pdks.okuyucu where kod = 'UM-KAPI'),
     'kapi', 'UM-K11', '2026-03-04 17:10+03', 'cikis');

-- UM05'e 2 Mart 07:30'da geçici kart verildi, iade edilmedi
insert into pdks.gecici_kart_zimmet (gecici_kart_id, calisan_id, verilis_zamani, veren_id)
values ((select id from pdks.gecici_kart where kart_no = 'UM-GK1'), test.c('UM05'), '2026-03-02 07:30+03', test.k('um_guv@ornek.test'));

-- 1) Gece işi 2–6 Mart ve 9 Mart (dosyasız gün) --------------------------------
select pdks.gece_isi_calistir(g::date) from generate_series('2026-03-02'::date, '2026-03-06'::date, '1 day') g;
select test.dogrula('gece işi 2–6 Mart''ın beşini de başarıyla işledi',
    (select count(*) from pdks.gece_isi where islenen_gun between '2026-03-02' and '2026-03-06' and durum = 'basarili') = 5);
select pdks.gece_isi_uyarilar('2026-03-09');

-- 2) Soru eskalasyonu: amir → üst amir → İK; üst amiri olmayan amir → İK ----------
insert into pdks.vardiya_plani (calisan_id, tarih, vardiya_id, giren_id)
values (test.c('UM13'), '2026-03-03', (select id from pdks.vardiya_tanim where kod = 'GUNDUZ'), test.k('um_ik@ornek.test'));
insert into pdks.gun_kaydi (calisan_id, is_gunu, vardiya_id, durum, planli_baslangic, planli_bitis)
values (test.c('UM13'), '2026-03-03', (select id from pdks.vardiya_tanim where kod = 'GUNDUZ'), 'soru_bekliyor',
        '2026-03-03 08:00+03', '2026-03-03 17:00+03');
insert into pdks.amir_sorusu (gun_kaydi_id, soru_turu, aciklama, atanan_id, son_cevap_tarihi)
values ((select id from pdks.gun_kaydi where calisan_id = test.c('UM13') and is_gunu = '2026-03-03'),
        'cikis_yok', 'Çıkış yok', test.k('um_bakim@ornek.test'), '2026-03-07');
-- UM06'nın 2 Mart sorusu gece işinde amire (Aylin) açıldı (son gün 06.03); 6 Mart gecesi üst amire geçti
select test.dogrula('UM06 sorusu gece işinde amirden üst amire geçti',
    exists (select 1 from pdks.amir_sorusu q join pdks.gun_kaydi g on g.id = q.gun_kaydi_id
            where g.calisan_id = test.c('UM06') and q.durum = 'eskale' and q.atanan_id = test.k('um_amir@ornek.test')
              and q.eskale_edilen_id = test.k('um_mudur@ornek.test') and q.son_cevap_tarihi = '2026-03-06'));
select pdks.gece_isi_eskale('2026-03-07');
select pdks.gece_isi_eskale('2026-03-09');

select test.dogrula('soru_eskale (üst amire): çalışan, gün, soru, amir ve üst amir adı, üst amirin son günü',
    (select count(*) = 1 from test.uyarilar('soru_eskale')
     where mesaj = 'İlhan Doğan, 02.03.2026: vardiya planı var ama izin ya da okutma kaydı yok. Soru amir Aylin Kaplan''a sorulmuştu, 06.03.2026 gününe kadar cevap gelmedi. Soru üst amir Levent Sarıtaş''a iletildi; üst amirin 09.03.2026 gününe kadar cevaplaması gerekiyor.'));
select test.dogrula('soru_eskale (üst amiri olmayan amir): İK''nın adı ve yapılacak iş',
    (select count(*) = 1 from test.uyarilar('soru_eskale')
     -- İK'nın adı pdks.ik_sorumlusu'ndan gelir (örnek veri yüklüyse oradaki İK olabilir): adın dolu olduğu denetlenir
     where mesaj like 'Barış Yalçınkaya, 03.03.2026: çıkış okutması yok, kapı ya da servis kaydı da yok. Soru amir Rıza Kalkancı''ya sorulmuştu, 07.03.2026 gününe kadar cevap gelmedi. '
                || 'Üst amire iletilemediği için soru İK''ya (_%) geçti: İK''nın gün kaydını açıp karar vermesi gerekiyor.'
       and mesaj like '%(' || (select k.ad_soyad from pdks.kullanici k where k.rol = 'ik' and mesaj like '%(' || k.ad_soyad || ')%' limit 1) || ')%'));
select test.dogrula('soru_eskale (üst amir de cevaplamadı): iki amirin adı, iki son gün, soru İK''da',
    (select count(*) = 1 from test.uyarilar('soru_eskale')
     where mesaj = 'İlhan Doğan, 02.03.2026: vardiya planı var ama izin ya da okutma kaydı yok. Soru amir Aylin Kaplan''a sorulmuştu, 06.03.2026 gününe kadar cevap gelmedi; '
                || 'üst amir Levent Sarıtaş''a iletildi, o da 09.03.2026 gününe kadar cevaplamadı. Soru artık İK''da: İK''nın gün kaydını açıp karar vermesi gerekiyor.'));

-- 3) Oturumla yapılan işlemler: havuz kararı, plan onayı, ayar, dosya yükleme, onay geri alma, işten çıkış, amir ---
-- Yıllık sınır bu işlemde düşük tutulur: plan onayı yaklaşma, havuz onayı aşma uyarısı yazar
update pdks.ayar set deger = 100 where anahtar = 'fm_yillik_sinir_dk';
insert into pdks.fazla_mesai_plani (calisan_id, is_gunu, planli_dk, gerekce, talep_eden_id)
values (test.c('UM02'), '2026-03-05', 90, 'Sipariş yetiştirme', test.k('um_amir@ornek.test'));
update pdks.fazla_mesai_plani set durum = 'onaylandi', karar_veren_id = test.k('um_ik@ornek.test')
where calisan_id = test.c('UM02') and is_gunu = '2026-03-05';
update pdks.ayar set deger = 30 where anahtar = 'fm_yillik_sinir_dk';

set local role authenticated;
select test.oturum('um_ik@ornek.test');
select pdks.fazla_mesai_inceleme_karar((test.hv('UM01', '2026-03-02')).id, true);
select pdks.fazla_mesai_inceleme_karar((test.hv('UM03', '2026-03-02')).id, true);
select pdks.dosya_yukle('pdks', 'pdks_20260305.csv', '2026-03-05',
    jsonb_build_array(jsonb_build_object('okuyucu', 'UM-PDKS', 'kart_no', 'UM-KI1', 'zaman', '2026-03-05T08:01:00+03:00', 'yon', 'giris'),
                      jsonb_build_object('okuyucu', 'UM-PDKS', 'kart_no', 'UM-KI1', 'zaman', '2026-03-05T17:02:00+03:00', 'yon', 'cikis')));
select test.oturum('um_admin@ornek.test');
select pdks.ayar_guncelle('gec_kalma_tolerans_dk', '5');
reset role;

update pdks.fazla_mesai_onayi set geri_alma_bildirim_tarihi = '2026-03-10', geri_alma_giren_id = test.k('um_ik@ornek.test')
where calisan_id = test.c('UM02') and yil = 2026;

-- Şubat kilitli; UM14'ün çıkışı 20 Şubat, 23–27 Şubat planı kilitli ayda kalır
insert into pdks.vardiya_plani (calisan_id, tarih, vardiya_id, giren_id)
select test.c('UM14'), g::date, (select id from pdks.vardiya_tanim where kod = 'GUNDUZ'), test.k('um_ik@ornek.test')
from generate_series('2026-02-23'::date, '2026-02-27'::date, '1 day') g;
insert into pdks.donem (yil, ay, durum, kilitleyen_id, kilit_zamani) values (2026, 2, 'kilitli', test.k('um_ik@ornek.test'), now())
on conflict (yil, ay) do update set durum = 'kilitli';
set local role authenticated;
select test.oturum('um_ik@ornek.test');
select pdks.isten_cikis_gir(test.c('UM14'), '2026-02-20', 'İstifa');
reset role;

-- UM Bakım amirinin hesabı kapandı
update pdks.kullanici set aktif = false where eposta = 'um_bakim@ornek.test';

-- 4) Her tür: mesaj üretildi ve okunur ---------------------------------------------
create temp table beklenen (tur text, icerir text) on commit drop;
insert into beklenen values
    ('ariza_suphesi',              'UM-PDKS2 (UM bakım PDKS) okuyucusundan 04.03.2026 günü 07:45'),
    ('dosya_gelmedi',              '09.03.2026 günü için PDKS dosyası yüklenmedi. Dosya gelmeden o günün eksik kayıtları için amire soru açılmaz'),
    ('fm_onay_yok',                'Deniz Akın 02.03.2026 günü vardiya bitiminden sonra'),
    ('fm_plansiz_calisma',         'Ece Bulut 02.03.2026 günü vardiya bitiminden sonra'),
    ('fm_gunluk_sinir_asildi',     'Cem Doğanay 02.03.2026 günü molalar hariç'),
    ('fm_gunluk_sinir_asildi',     'Cem Doğanay için 02.03.2026 günü'),
    ('fm_yillik_sinir_asildi',     'Deniz Akın: 2026 yılında onaylı fazla mesai'),
    ('fm_yillik_sinir_yaklasti',   'Ece Bulut: 2026 yılında onaylı fazla mesai 1 sa 30 dk oldu; yıllık sınır 1 sa 40 dk, kalan 10 dk.'),
    ('fm_onay_geri_alindi',        'Ece Bulut için 2026 yılı yazılı fazla mesai onayı geri alındı; 09.04.2026 gününden itibaren geçersiz. Yapılacak başka bir iş yok.'),
    ('yazili_onay_eksik',          'Deniz Akın için 02.03.2026 günü yapılan fazla mesai, yazılı onay olmadan onaylandı.'),
    ('plansiz_gun_calismasi',      'Berk Altın 04.03.2026 günü vardiya planı olmadan 08:00–13:00 arasında çalıştı (5 sa).'),
    ('gece_calisma_siniri_asildi', 'Can Gecer 02.03.2026 günü'),
    ('izin_gununde_okutma',        'Ferda Kınık 02.03.2026 günü izinli görünüyor ama kart okuttu (08:00–17:05).'),
    ('iptal_kart_okutma',          'Kaan Erdem adına iptal edilmiş eski kart (UM-K04E) 02.03.2026 günü 07:45''te UM-PDKS okuyucusunda okutuldu'),
    ('gecici_kart_cakisma',        'Mert Yalın adına UM-GK1 geçici kartı zimmetliyken asıl kartı (UM-K05) 02.03.2026 günü 12:00''de UM-KAPI okuyucusunda okutuldu.'),
    ('gecici_kart_zimmetsiz',      'UM-GK2 geçici kartı kimseye zimmetli değilken 02.03.2026 günü 09:00''da UM-PDKS okuyucusunda okutuldu'),
    ('gecici_kart_iade_edilmedi',  'Mert Yalın 02.03.2026 günü 07:30''da aldığı UM-GK1 geçici kartını'),
    ('sik_kart_unutma',            'Mert Yalın 03.2026 ayında 1 kez geçici kart aldı (bildirim sınırı ayda 1). Kart kaybolduysa'),
    ('isg_belgesi_yok',            'Nur Çıkar için İSG eğitimi kaydı yok, ama 02.03.2026 günü kart okuttu.'),
    ('isg_belgesi_suresi_dolmus',  'Ramazan Öz: periyodik sağlık muayenesi geçerliliği 15.02.2026 günü bitti, ama 02.03.2026 günü kart okuttu.'),
    ('isg_belgesi_suresi_doluyor', 'Tuna Öz: periyodik sağlık muayenesi geçerliliği 15.03.2026 günü bitecek'),
    ('yetkisiz_bolge_okutmasi',    'Deniz Akın (UM Montaj) 02.03.2026 günü 11:00''de UM-BOYA okuyucusundan UM Boyahane bölgesine girdi'),
    ('puantaj_ayari_degisti',      'Sistem yöneticisi Yasin Sistemci "Geç kalma toleransı" ayarını değiştirdi'),
    ('kendi_okutmasi_yuklendi',    'Elif Şenay (UMI1), 05.03.2026 günü için yüklediği pdks_20260305.csv dosyasında kendi kartına ait 2 okutma var.'),
    ('cikis_kilitli_ay',           'Sevgi Ayrık için işten çıkış (20.02.2026) kilitli aya (02/2026) düşüyor; kilitli ayın kaydı değişmedi. Çıkıştan sonraki 5 vardiya planı yerinde kaldı. İK''nın'),
    ('amirsiz_departman',          'UM Bakım departmanının amiri Rıza Kalkancı artık soru cevaplayamıyor (hesabı pasif). Yeni amir atanana kadar bu departmanın soruları İK''ya');
select test.dogrula('amirsiz_departman: hedef kişi yoksa "İK''ya" yazılır ("İK''e" değil)',
    not exists (select 1 from test.uyarilar('amirsiz_departman') where mesaj like '%İK''e%'));

select test.dogrula(format('%s: beklenen mesaj yazıldı (%s…)', b.tur, left(b.icerir, 60)),
                    test.mesaj(b.tur, b.icerir) is not null)
from beklenen b;

-- Uyarı türlerinin tamamı (yazan fonksiyonu olanlar) bu testte üretildi
select test.dogrula('yazılan 26 uyarı türünün hepsi bu testte üretildi',
    (select count(distinct tur) from pdks.uyari where id > (select id from baslangic)
       and tur in (select tur from beklenen union select 'soru_eskale')) = 26);

-- 5) Bütün mesajlar okunur: boş değil, kod adı ve yer tutucu yok, yapılacak iş yazıyor, tarihte ek yok ---
select test.dogrula(format('%s: mesaj boş değil, yer tutucu yok', u.tur),
                    length(btrim(u.mesaj)) > 20 and u.mesaj not like '%\%s%')
from pdks.uyari u where u.id > (select id from baslangic);
select test.dogrula(format('%s: kod adı (alt çizgili kelime) yok — %s', u.tur, left(u.mesaj, 50)),
                    u.mesaj !~ '\m[a-zçğıöşü]+_[a-zçğıöşü_]+\M')
from pdks.uyari u where u.id > (select id from baslangic);
select test.dogrula(format('%s: kimin ne yapacağı yazıyor', u.tur),
                    u.mesaj ~ '(gerekiyor|[Yy]apılacak (başka )?bir iş yok)')
from pdks.uyari u where u.id > (select id from baslangic) and u.tur <> 'amirsiz_departman';
select test.dogrula('amirsiz_departman yalnızca olanı söyler: soruların kime açıldığı, "atanması gerekiyor" yok',
    (select bool_and(mesaj like '%atanana kadar bu departmanın soruları % açılıyor.' and mesaj not like '%gerekiyor%')
     from test.uyarilar('amirsiz_departman')));
-- Sayı 0 olunca o parça yazılmaz (bu testte 0 iptal edilen plan, 0 izin, 0 fark günü, 0 devredilen soru oluşur)
select test.dogrula(format('%s: 0 sayılı cümle parçası yok', u.tur),
                    u.mesaj !~ '(^|[^0-9,.])0 (fazla mesai planı|vardiya planı|izin kaydı|gün kaydının|açık soru|plan |gün kaldı)'
                    and u.mesaj !~ 'planı 0 dk')
from pdks.uyari u where u.id > (select id from baslangic);
select test.dogrula('0 durumu: geri alınan onayda iptal edilen plan cümlesi yok',
    (select mesaj not like '%iptal edildi%' from test.uyarilar('fm_onay_geri_alindi') limit 1));
select test.dogrula('0 durumu: işten çıkışta izin ve fark günü parçası yok, plan sayısı var',
    (select mesaj like '%5 vardiya planı yerinde kaldı.%' and mesaj not like '%izin kaydı%' and mesaj not like '%fark satırı%'
     from test.uyarilar('cikis_kilitli_ay') limit 1));
select test.dogrula('0 durumu: devredilen soru yoksa devir cümlesi yok',
    (select mesaj not like '%devredildi%' from test.uyarilar('amirsiz_departman') limit 1));
select test.dogrula('plan 0 iken "planı 0 dk" yazılmaz',
    (select mesaj like '%yazılı fazla mesai onayı var ama o gün için onaylı fazla mesai planı yok. Bu süre İK onaylamadıkça%'
     from test.uyarilar('fm_plansiz_calisma') limit 1));
select test.dogrula(format('%s: tarihten hemen sonra ek yok', u.tur),
                    u.mesaj !~ '\d{2}\.\d{2}\.\d{4}''')
from pdks.uyari u where u.id > (select id from baslangic);
select test.dogrula('soru_eskale mesajlarında amir adları geçiyor',
    (select bool_and(mesaj like '%Aylin Kaplan%' or mesaj like '%Rıza Kalkancı%') from test.uyarilar('soru_eskale')));

do $$ begin raise notice 'UYARI MESAJLARI TESTLERİ GEÇTİ'; end $$;
rollback;
