-- =====================================================================
-- Üst amir kendisine gelen sorunun gününü ve çalışanını görür
--
--   Sorun: Soru üst amire gidince (amirin kendi kaydı ya da süresinde cevaplanmayan soru) üst amir
--   o departmanın amiri olmadığı için calisan / gun_kaydi RLS'si satırları vermiyordu. Sorularım'da
--   çalışan "Görüntülenemiyor", gün "—" çıkıyordu; cevap penceresinde plan ve kayıtlı saat yoktu.
--   Örnek: Hasan Yılmaz'ın (Montaj amiri) 26 Kasım sorusu üst amiri Levent Sarı'ya gidiyor, Levent
--   kimin hangi günü için cevap verdiğini göremiyor (backend_test_raporu.md, T-39 notu).
--
--   Çözüm (dar): calisan ve gun_kaydi politikaları değişmez. Bunlar genişlerse soru gelen kişi üst
--   amirin Vardiya planı, Fazla mesai, Departmanlar listelerine de düşerdi. Bunun yerine v_soru_gunu
--   görünümü yalnızca oturumdaki amire atanan ya da eskale edilen soruların gününü ve çalışanın
--   sicil, ad, soyadını verir (KVKK: veri en aza indirme). Çalışanın başka günleri, itirazı, izni,
--   vardiya planı açılmaz. amir_sorusu'nun amir_okur politikasıyla aynı koşul kullanılır: amir hangi
--   soruyu görüyorsa yalnızca onun gününü görür.
--   Çalışan kimliği verilmez: ekran yalnızca calisan tablosundan görebildiği (kendi bölümündeki)
--   çalışana sayfa bağlantısı verir; başka bölümün çalışan sayfası amire kapalıdır.
--
--   Görünüm sahibinin (postgres) yetkisiyle okur, RLS'yi atlar; satırları WHERE süzer.
--   security_barrier: kullanıcının eklediği süzgeç WHERE'den önce çalıştırılamaz (sızıntı olmaz).
-- Kalıcı test: supabase/tests/ust_amir_soru_gorunumu_testi.sql
-- =====================================================================

create view pdks.v_soru_gunu
with (security_barrier = true) as
select s.id as soru_id,
       g.is_gunu,
       g.planli_baslangic,
       g.planli_bitis,
       g.giris_zamani,
       g.cikis_zamani,
       c.sicil_no,
       c.ad,
       c.soyad
from pdks.amir_sorusu s
join pdks.gun_kaydi g on g.id = s.gun_kaydi_id
join pdks.calisan c on c.id = g.calisan_id
-- (select …): oturum sorgu başına bir kez denetlenir (T-104)
where (select pdks.oturum_rolu()) = 'amir'
  and (select pdks.oturum_kullanici_id()) in (s.atanan_id, s.eskale_edilen_id);

comment on view pdks.v_soru_gunu is
    'Amire atanan ya da eskale edilen soruların günü (plan, kayıtlı saat) ve çalışanın sicil, ad, soyadı. Üst amir başka departmanın çalışanını calisan tablosundan göremediği için Sorularım bunu buradan okur.';

revoke all on pdks.v_soru_gunu from public, anon, authenticated;
grant select on pdks.v_soru_gunu to authenticated;
