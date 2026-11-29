-- =====================================================================
-- Admin çalışan kaydını görmez (T-80)
--
--   Sorun: calisan'daki admin_okur politikası sistem yöneticisine bütün çalışanları bütün sütunlarıyla
--   veriyordu (işe giriş / çıkış tarihi, aktiflik). Ekran bunları göstermiyordu ama API'den okunabiliyordu.
--   Admin'in işi hesap açmaktır; bunun için aktif çalışanın sicil, ad, soyad ve departmanı yeter
--   (KVKK: veri en aza indirme).
--
--   Çözüm: admin_okur kaldırılır. Admin çalışanları yalnızca v_calisan_admin görünümünden okur:
--   aktif çalışanlar; id, sicil, ad, soyad, departman, hesabı var mı. Görünüm yalnızca admin oturumunda
--   satır döner; diğer rollerin erişimi değişmez (onlar calisan'ı kendi politikalarıyla okur).
--   Hesap açan kullanici_ekle (security definer) değişmez; ayrılmış çalışana hesap açılamaz (T-71).
-- =====================================================================

drop policy admin_okur on pdks.calisan;

create view pdks.v_calisan_admin
with (security_barrier = true) as
select c.id,
       c.sicil_no,
       c.ad,
       c.soyad,
       c.departman_id,
       d.ad as departman_ad,
       exists (select 1 from pdks.kullanici k where k.calisan_id = c.id) as hesabi_var
from pdks.calisan c
left join pdks.departman d on d.id = c.departman_id
-- (select …): oturum sorgu başına bir kez denetlenir (T-104)
where c.aktif
  and (select pdks.oturum_rolu()) = 'admin';

comment on view pdks.v_calisan_admin is
    'Sistem yöneticisinin hesap açmak için gördüğü çalışanlar: yalnızca aktif; sicil, ad, soyad, departman, hesabı var mı. İşe giriş / çıkış ve aktiflik yok (T-80).';

revoke all on pdks.v_calisan_admin from public, anon, authenticated;
grant select on pdks.v_calisan_admin to authenticated;
