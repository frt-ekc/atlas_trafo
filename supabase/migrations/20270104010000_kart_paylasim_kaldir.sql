-- =====================================================================
-- Kart paylaşımı şüphesi kuralının kaldırılması
--
-- Neden: Kural, iki farklı kartın aynı PDKS okuyucusunda birkaç saniye arayla art arda
-- okutulmasına bakıyordu. Vardiya başında okuyucunun önünde sıra olur; arka arkaya duran iki
-- çalışan da kartını böyle okutur. Bu tek başına kanıt değildir ve İK'ya gereksiz iş çıkarır.
-- Ekip kararıyla kural sistemden çıkarılır.
--
-- Yapılanlar:
--   1. gece_isi_uyarilar: kart paylaşımı kontrolünün çağrısı çıkarılır. Fonksiyonun geri kalanı
--      20261231235000_fazla_mesai_kararlari.sql'deki son hâliyle aynıdır (geçici kart, İSG ve
--      bölge kontrolleri aynen çağrılır).
--   2. kart_paylasim_kontrol ve kart_paylasim_karar fonksiyonları silinir.
--   3. uyari: yalnızca bu kural için eklenmiş ayrıntı ve karar sütunları, kısıtları ve "karar
--      değiştirilemez" trigger'ı silinir. Görevler ayrılığı trigger'ı (uyari_gorev_ayriligi)
--      son hâlinden yalnızca karar_veren_id çıkarılarak yeniden kurulur; goren_id denetimi aynıdır.
--   4. kart_paylasim_suphesi türündeki uyarılar silinir, tür uyari_tur_check listesinden çıkar.
--   5. kart_paylasim_sn ve kart_paylasim_gun ayarları ve bu iki ayarın geçmiş satırları silinir.
--      Ayar ve ayar geçmişi normalde silinemez; korumalar yalnızca bu dosyada kısa süre kapatılır
--      ve hemen geri açılır (20261118010000_sema_temizligi.sql ile aynı yöntem).
--
-- Bu kurala ait RLS politikası yoktur. Geçici kart ile asıl kartın aynı gün birlikte okutulması
-- kontrolü (gecici_kart_kontrol, gecici_kart_cakisma) değişmez.
-- Kalıcı test: supabase/tests/kart_paylasimi_uyari_yok_testi.sql
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Gece işi uyarıları: kart paylaşımı kontrolü çağrılmaz
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pdks.gece_isi_uyarilar(p_gun date)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'pdks'
AS $function$
declare
    v_esik    integer := pdks.ayar_al('fm_plansiz_esik_dk');
    v_gunluk  integer := pdks.ayar_al('gunluk_azami_calisma_dk');
    v_say     integer := 0;
    v_brut    integer;
    v_net     integer;
    r         record;
begin
    for r in
        select g.id, g.calisan_id, g.giris_zamani, g.cikis_zamani, g.planli_baslangic, t.esnek,
               -- Arifede planlı bitiş 13:00'tür; yazılı onaylı çalışanın vardiya içi tatil çalışması plansız sayılmaz
               pdks.dakika(case when pdks.arife_siniri(p_gun) is not null and pdks.fm_onay_gecerli_mi(g.calisan_id, g.is_gunu)
                                then (pdks.vardiya_ham_araligi(g.vardiya_id, g.is_gunu)).p_bit
                                else g.planli_bitis end, g.cikis_zamani) as fazla,
               coalesce(p.planli_dk, 0) as plan,
               pdks.fm_onay_gecerli_mi(g.calisan_id, g.is_gunu) as onay
        from pdks.gun_kaydi g
        join pdks.vardiya_tanim t on t.id = g.vardiya_id
        left join pdks.fazla_mesai_plani p
          on p.calisan_id = g.calisan_id and p.is_gunu = g.is_gunu and p.durum = 'onaylandi'
        where g.is_gunu = p_gun and g.cikis_zamani is not null and g.planli_bitis is not null
    loop
        if not r.esnek and r.fazla - r.plan > v_esik then
            if r.plan = 0 and not r.onay then
                v_say := v_say + pdks.uyari_yaz('fm_onay_yok', 'fm:' || r.id,
                    format('%s tarihinde vardiya sonrası %s çalışıldı; yazılı fazla mesai onayı yok.',
                           to_char(p_gun, 'DD.MM.YYYY'), pdks.sure_metni(r.fazla::integer)), r.calisan_id);
            else
                v_say := v_say + pdks.uyari_yaz('fm_plansiz_calisma', 'fm:' || r.id,
                    format('%s tarihinde vardiya sonrası %s çalışıldı (onaylı plan %s). Aşan süre İK kararı bekliyor.',
                           to_char(p_gun, 'DD.MM.YYYY'), pdks.sure_metni(r.fazla::integer), pdks.sure_metni(r.plan::integer)), r.calisan_id);
            end if;
        end if;

        -- T-64: sınır net çalışmaya uygulanır (brüt süreden mola düşülür)
        v_brut := case when r.giris_zamani is null then 0
                       else pdks.dakika(case when r.esnek then r.giris_zamani else greatest(r.giris_zamani, r.planli_baslangic) end,
                                        r.cikis_zamani)::integer end;
        v_net := v_brut - pdks.mola_suresi(v_brut);
        if v_net > v_gunluk + v_esik then
            v_say := v_say + pdks.uyari_yaz('fm_gunluk_sinir_asildi', 'gunluk:' || r.id,
                format('%s tarihinde %s net çalışıldı (mola hariç; %ssınır %s).', to_char(p_gun, 'DD.MM.YYYY'),
                       pdks.sure_metni(v_net), case when v_gunluk = 660 then 'yasal ' else '' end, pdks.sure_metni(v_gunluk)),
                r.calisan_id);
        end if;
    end loop;

    for r in
        select k from unnest(array['pdks', 'kapi', 'yemekhane', 'servis']) k
        where not exists (select 1 from pdks.aktarim a where a.kaynak = k and a.veri_tarihi = p_gun)
    loop
        v_say := v_say + pdks.uyari_yaz('dosya_gelmedi', r.k || ':' || p_gun,
            format('%s tarihli %s dosyası yüklenmedi.', to_char(p_gun, 'DD.MM.YYYY'),
                   case r.k when 'pdks' then 'PDKS' when 'kapi' then 'kapı turnikesi' else r.k end));
    end loop;

    v_say := v_say + coalesce(pdks.gecici_kart_kontrol(p_gun), 0);
    v_say := v_say + coalesce(pdks.isg_kontrol(p_gun), 0);
    v_say := v_say + coalesce(pdks.bolge_kontrol(p_gun), 0);

    return v_say;
end;
$function$
;

-- ---------------------------------------------------------------------
-- 2. Fonksiyonlar
-- ---------------------------------------------------------------------
drop function pdks.kart_paylasim_karar(bigint, boolean, text);
drop function pdks.kart_paylasim_kontrol(date);

-- ---------------------------------------------------------------------
-- 3. Uyarıdaki karar alanları
-- ---------------------------------------------------------------------
-- Görevler ayrılığı: uyarıyı "görüldü" yapan kişi uyarının çalışanı olamaz (karar sütunu artık yok)
drop trigger uyari_gorev_ayriligi on pdks.uyari;
create trigger uyari_gorev_ayriligi
before insert or update on pdks.uyari
for each row execute function pdks.kendi_kaydi_engelle('calisan', 'goren_id');

drop trigger uyari_karar_degismez on pdks.uyari;
drop function pdks.uyari_karar_degismez();

alter table pdks.uyari
    drop constraint uyari_karar_turu,
    drop constraint uyari_karar_tam;

alter table pdks.uyari
    drop column ayrinti,
    drop column karar,
    drop column karar_gerekce,
    drop column karar_veren_id,
    drop column karar_zamani;

-- ---------------------------------------------------------------------
-- 4. Uyarı türü
-- ---------------------------------------------------------------------
delete from pdks.uyari where tur = 'kart_paylasim_suphesi';

alter table pdks.uyari drop constraint uyari_tur_check;
alter table pdks.uyari add constraint uyari_tur_check check (tur in (
    'amirsiz_departman', 'ariza_suphesi', 'cikis_kilitli_ay', 'dosya_gelmedi', 'fm_gunluk_sinir_asildi',
    'fm_onay_geri_alindi', 'fm_onay_yok', 'fm_plansiz_calisma', 'fm_yillik_sinir_asildi', 'fm_yillik_sinir_yaklasti',
    'gece_calisma_siniri_asildi', 'gece_isi_calismadi', 'gecici_kart_cakisma', 'gecici_kart_iade_edilmedi',
    'gecici_kart_zimmetsiz', 'geriye_donuk_vardiya', 'iptal_kart_okutma', 'isg_belgesi_suresi_dolmus',
    'isg_belgesi_suresi_doluyor', 'isg_belgesi_yok', 'izin_gununde_okutma',
    'kendi_okutmasi_yuklendi', 'plansiz_gun_calismasi', 'puantaj_ayari_degisti', 'sik_kart_unutma',
    'soru_eskale', 'yazili_onay_eksik', 'yetkisiz_bolge_okutmasi'));

-- ---------------------------------------------------------------------
-- 5. Ayarlar
-- ---------------------------------------------------------------------
alter table pdks.ayar disable trigger ayar_iz;
delete from pdks.ayar where anahtar in ('kart_paylasim_sn', 'kart_paylasim_gun');
alter table pdks.ayar enable trigger ayar_iz;

alter table pdks.ayar_gecmisi disable trigger ayar_gecmisi_degistirilemez;
delete from pdks.ayar_gecmisi where anahtar in ('kart_paylasim_sn', 'kart_paylasim_gun');
alter table pdks.ayar_gecmisi enable trigger ayar_gecmisi_degistirilemez;
