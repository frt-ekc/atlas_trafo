-- =====================================================================
-- Uyarı mesajları herkesin anlayacağı hâle getirildi
--
-- Sorun: Uyarılar ekranındaki mesajlar ne olduğunu anlatmıyordu. Örnek:
--   "19.11.2026 tarihli soru üst amir tarafından süresinde cevaplanmadı ve İK'ya iletildi."
-- Hangi sorunun sorulduğu, hangi amirlerin cevap vermediği, sorunun şimdi kimde olduğu ve
-- kimin ne yapması gerektiği yazmıyordu.
--
-- Çözüm: Uyarı yazan 19 fonksiyonun yalnızca mesaj metni değişir. Her mesaj üç soruyu cevaplar:
--   ne oldu (kim, hangi gün, hangi okuyucu / kart, hangi süre), neden önemli (hangi kural),
--   kimin ne yapması gerekiyor. Sayılar ve sınırlar fonksiyonun kendi değişkenlerinden ya da
--   ayar tablosundan gelir; tarihten sonra ek kullanılmaz ("06.12.2026 gününe kadar").
--   İsim ve saat ekleri pdks.yonelme_eki / pdks.saat_eki ile yazılır.
--
-- Kurallar ve davranış değişmez: hangi uyarının, ne zaman, hangi tekillik anahtarıyla yazıldığı,
-- hangi soruların açıldığı, hangi kayıtların güncellendiği aynıdır. Fonksiyonların gövdesi
-- veritabanındaki son hâlleriyle (pg_get_functiondef) aynıdır; değişen yalnızca mesaj
-- ifadeleri ve mesaj için okunan ad / okuyucu / soru bilgisidir (gece_isi_eskale'de bu bilgiler
-- döngü sorgusuna eklendi; üst amire iletilemeyen soru için bir bayrak tutulur).
-- Daha önce yazılmış uyarıların metni değişmez.
--
-- Yardımcı metin fonksiyonları (yalnızca metin döner): soru_turu_metni, rol_metni, isg_belge_metni.
-- Kalıcı test: supabase/tests/uyari_mesajlari_testi.sql
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Yardımcı metinler
-- ---------------------------------------------------------------------
create function pdks.soru_turu_metni(p_tur text)
returns text
language sql
immutable
set search_path = pdks
as $$
    select case p_tur
        when 'giris_yok'             then 'giriş okutması yok, kapı ya da servis kaydı da yok'
        when 'cikis_yok'             then 'çıkış okutması yok, kapı ya da servis kaydı da yok'
        when 'hic_kayit_yok'         then 'vardiya planı var ama izin ya da okutma kaydı yok'
        when 'kanit_vardiya_sonrasi' then 'PDKS girişi yok, kapı ya da servis kaydı vardiya başlangıcından sonra'
        when 'ariza_kaniti_yok'      then 'okuyucu arızası sırasında kanıt kaydı yok'
        when 'vardiya_uyusmazligi'   then 'okutmalar planlı vardiyayla uyuşmuyor'
        else 'kayıt eksik'
    end
$$;
comment on function pdks.soru_turu_metni(text) is 'Amir sorusu türünün uyarı mesajındaki Türkçe karşılığı.';

create function pdks.rol_metni(p_rol text)
returns text
language sql
immutable
set search_path = pdks
as $$
    select case p_rol
        when 'amir'     then 'amir'
        when 'ik'       then 'İK'
        when 'yonetici' then 'yönetici'
        when 'guvenlik' then 'güvenlik'
        when 'isg'      then 'İSG uzmanı'
        when 'admin'    then 'sistem yöneticisi'
        else 'kullanıcı'
    end
$$;
comment on function pdks.rol_metni(text) is 'Kullanıcı rolünün uyarı mesajındaki Türkçe karşılığı.';

create function pdks.isg_belge_metni(p_tur text)
returns text
language sql
immutable
set search_path = pdks
as $$
    select case p_tur when 'isg_egitimi' then 'İSG eğitimi' else 'periyodik sağlık muayenesi' end
$$;
comment on function pdks.isg_belge_metni(text) is 'İSG belge türünün uyarı mesajındaki Türkçe karşılığı.';

revoke execute on function pdks.soru_turu_metni(text) from public, anon;
revoke execute on function pdks.rol_metni(text) from public, anon;
revoke execute on function pdks.isg_belge_metni(text) from public, anon;

-- ---------------------------------------------------------------------
-- 2. gece_isi_eskale
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pdks.gece_isi_eskale(p_gun date)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'pdks'
AS $function$
declare
    v_say  integer := 0;
    v_hedef bigint;
    v_ust_yok boolean;
    v_sure  integer := pdks.ayar_al('soru_eskalasyon_gun');
    s      record;
begin
    -- İkinci kademe (T-39): üst amire gitmiş soru, onun süresi de dolduysa İK'ya geçer.
    -- Birinci kademeden önce çalışır: bir gecede soru en çok bir kademe ilerler.
    for s in
        select q.id, g.calisan_id, g.is_gunu, q.soru_turu, q.atanan_id, q.eskale_edilen_id, q.son_cevap_tarihi
        from pdks.amir_sorusu q
        join pdks.gun_kaydi g on g.id = q.gun_kaydi_id
        where q.durum = 'eskale'
          and q.son_cevap_tarihi + v_sure <= p_gun
          and pdks.kullanici_rolu(q.eskale_edilen_id) is distinct from 'ik'
        order by q.id
    loop
        update pdks.amir_sorusu
        set durum = 'ik_karari_bekliyor', ik_eskale_zamani = now()
        where id = s.id;
        v_say := v_say + 1;
        perform pdks.uyari_yaz('soru_eskale', 'soru_ik:' || s.id,
            format('%s, %s: %s. Soru %s %s sorulmuştu, %s gününe kadar cevap gelmedi; üst amir %s iletildi, o da %s gününe kadar cevaplamadı. '
                   || 'Soru artık İK''da: İK''nın gün kaydını açıp karar vermesi gerekiyor.',
                   (select ad || ' ' || soyad from pdks.calisan where id = s.calisan_id), to_char(s.is_gunu, 'DD.MM.YYYY'), pdks.soru_turu_metni(s.soru_turu),
                   pdks.rol_metni(pdks.kullanici_rolu(s.atanan_id)),
                   pdks.yonelme_eki(coalesce((select ad_soyad from pdks.kullanici where id = s.atanan_id), 'kayıtsız kullanıcı')),
                   to_char(s.son_cevap_tarihi, 'DD.MM.YYYY'),
                   pdks.yonelme_eki(coalesce((select ad_soyad from pdks.kullanici where id = s.eskale_edilen_id), 'kayıtsız kullanıcı')),
                   to_char(s.son_cevap_tarihi + v_sure, 'DD.MM.YYYY')),
            s.calisan_id);
    end loop;

    -- Birinci kademe: amir süresinde cevaplamadıysa üst amire (üst amiri yoksa ya da üst
    -- amir çalışanın kendisiyse İK'ya)
    for s in
        select q.id, q.atanan_id, g.calisan_id, g.is_gunu, q.soru_turu, q.son_cevap_tarihi
        from pdks.amir_sorusu q
        join pdks.gun_kaydi g on g.id = q.gun_kaydi_id
        where q.durum = 'acik' and q.son_cevap_tarihi <= p_gun
        order by q.id
    loop
        select ust_amir_id into v_hedef from pdks.kullanici where id = s.atanan_id;
        -- T-70: üst amir soru cevaplayamıyorsa (hesap pasif, rol amir değil) İK'ya
        if v_hedef is null or pdks.kullanici_calisani(v_hedef) = s.calisan_id
           or not pdks.soru_alabilir_mi(v_hedef) then
            v_hedef := pdks.ik_sorumlusu(s.calisan_id);
            v_ust_yok := true;
        else
            v_ust_yok := false;
        end if;
        update pdks.amir_sorusu
        set durum = 'eskale', eskale_zamani = now(), eskale_edilen_id = v_hedef
        where id = s.id;
        v_say := v_say + 1;
        perform pdks.uyari_yaz('soru_eskale', 'soru:' || s.id,
            format('%s, %s: %s. Soru %s %s sorulmuştu, %s gününe kadar cevap gelmedi. ',
                   (select ad || ' ' || soyad from pdks.calisan where id = s.calisan_id), to_char(s.is_gunu, 'DD.MM.YYYY'), pdks.soru_turu_metni(s.soru_turu),
                   pdks.rol_metni(pdks.kullanici_rolu(s.atanan_id)),
                   pdks.yonelme_eki(coalesce((select ad_soyad from pdks.kullanici where id = s.atanan_id), 'kayıtsız kullanıcı')),
                   to_char(s.son_cevap_tarihi, 'DD.MM.YYYY'))
            || case
                 when pdks.kullanici_rolu(v_hedef) = 'ik' then
                     format('%s İK''ya (%s) geçti: İK''nın gün kaydını açıp karar vermesi gerekiyor.',
                            case when v_ust_yok then 'Üst amire iletilemediği için soru' else 'Soru' end,
                            coalesce((select ad_soyad from pdks.kullanici where id = v_hedef), 'İK'))
                 else
                     format('Soru üst amir %s iletildi; üst amirin %s gününe kadar cevaplaması gerekiyor.',
                            pdks.yonelme_eki(coalesce((select ad_soyad from pdks.kullanici where id = v_hedef), 'kayıtsız kullanıcı')),
                            to_char(s.son_cevap_tarihi + v_sure, 'DD.MM.YYYY'))
               end,
            s.calisan_id);
    end loop;
    return v_say;
end;
$function$
;

-- ---------------------------------------------------------------------
-- 3. gece_isi_ariza_suphesi
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pdks.gece_isi_ariza_suphesi(p_gun date)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'pdks'
AS $function$
declare
    v_esik   integer  := pdks.ayar_al('ariza_suphe_kisi');
    v_pay    interval := make_interval(mins => pdks.ayar_al('ariza_suphe_dk'));
    v_ariza  bigint;
    v_say    integer := 0;
    r        record;
begin
    for r in
        with eksik as (
            select g.id, g.calisan_id,
                   pdks.calisan_pdks_okuyucusu(g.calisan_id, p_gun) as okuyucu_id,
                   case when g.giris_zamani is null then (pdks.gun_kaniti(g.id, 'giris')).p_zaman end as kanit_giris,
                   case when g.cikis_zamani is null then
                       (pdks.gun_kaniti(g.id, 'cikis', coalesce(g.giris_zamani, g.planli_baslangic))).p_zaman end as kanit_cikis
            from pdks.gun_kaydi g
            where g.is_gunu = p_gun and g.durum = 'eksik'
        ), zamanlar as (
            select okuyucu_id, calisan_id, z
            from eksik, unnest(array[kanit_giris, kanit_cikis]) z
            where z is not null and okuyucu_id is not null
        )
        select okuyucu_id, min(z) as bas, max(z) as bit, count(distinct calisan_id) as kisi
        from zamanlar
        group by okuyucu_id
        having count(distinct calisan_id) >= v_esik
    loop
        -- Kanıt zamanında okuyucu gerçekten sessiz miydi? Aralıkta okutma varsa şüphe yok.
        continue when exists (select 1 from pdks.ham_okutma h
                              where h.okuyucu_id = r.okuyucu_id and h.okutma_zamani between r.bas and r.bit);

        select id into v_ariza from pdks.ariza a
        where a.okuyucu_id = r.okuyucu_id and a.kaynak = 'otomatik_suphe' and a.durum <> 'reddedildi'
          and tstzrange(a.baslangic - v_pay, coalesce(a.bitis, a.baslangic) + v_pay) && tstzrange(r.bas, r.bit, '[]')
        order by a.id limit 1;

        if v_ariza is null then
            insert into pdks.ariza (okuyucu_id, baslangic, bitis, kaynak, durum, aciklama)
            values (r.okuyucu_id, r.bas, greatest(r.bit, r.bas + interval '1 minute'), 'otomatik_suphe', 'suphe',
                    format('%s çalışanın kapı kaydı bulunmasına rağmen PDKS okutması yok; okuyucudan bu aralıkta okutma alınmadı.', r.kisi))
            returning id into v_ariza;
        else
            update pdks.ariza
            set baslangic = least(baslangic, r.bas),
                bitis     = greatest(coalesce(bitis, baslangic), r.bit, least(baslangic, r.bas) + interval '1 minute')
            where id = v_ariza;
        end if;

        v_say := v_say + pdks.uyari_yaz('ariza_suphesi', 'ariza:' || v_ariza,
            format('%s (%s) okuyucusundan %s arasında okutma gelmedi; bu okuyucuyu kullanan %s çalışanın kapı ya da servis kaydı var ama PDKS okutması yok. '
                   || 'Okuyucu arızalı olabilir: İK''nın arıza kaydını onaylaması ya da reddetmesi gerekiyor.',
                   (select kod from pdks.okuyucu where id = r.okuyucu_id),
                   (select ad from pdks.okuyucu where id = r.okuyucu_id),
                   case when to_char(r.bas at time zone 'Europe/Istanbul', 'DD.MM.YYYY') = to_char(r.bit at time zone 'Europe/Istanbul', 'DD.MM.YYYY')
                        then to_char(r.bas at time zone 'Europe/Istanbul', 'DD.MM.YYYY') || ' günü '
                             || to_char(r.bas at time zone 'Europe/Istanbul', 'HH24:MI') || '–' || to_char(r.bit at time zone 'Europe/Istanbul', 'HH24:MI')
                        else to_char(r.bas at time zone 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI') || ' – '
                             || to_char(r.bit at time zone 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI') end,
                   r.kisi),
            null, r.okuyucu_id);
    end loop;
    return v_say;
end;
$function$
;

-- ---------------------------------------------------------------------
-- 4. gece_isi_uyarilar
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
                    format('%s %s günü vardiya bitiminden sonra %s çalıştı; o gün için geçerli yazılı fazla mesai onayı ve onaylı plan yok. '
                           || 'Bu süre İK onaylamadıkça puantaja girmez: İK''nın yazılı onayı kontrol edip fazla mesai havuzunda karar vermesi gerekiyor.',
                           (select ad || ' ' || soyad from pdks.calisan where id = r.calisan_id), to_char(p_gun, 'DD.MM.YYYY'), pdks.sure_metni(r.fazla::integer)), r.calisan_id);
            else
                v_say := v_say + pdks.uyari_yaz('fm_plansiz_calisma', 'fm:' || r.id,
                    format('%s %s günü vardiya bitiminden sonra %s çalıştı; %s. '
                           || '%s İK onaylamadıkça puantaja girmez: İK''nın fazla mesai havuzunda karar vermesi gerekiyor.',
                           (select ad || ' ' || soyad from pdks.calisan where id = r.calisan_id), to_char(p_gun, 'DD.MM.YYYY'), pdks.sure_metni(r.fazla::integer),
                           case when r.plan = 0 then 'yazılı fazla mesai onayı var ama o gün için onaylı fazla mesai planı yok'
                                else format('onaylı fazla mesai planı %s', pdks.sure_metni(r.plan::integer)) end,
                           case when r.plan = 0 then 'Bu süre' else 'Planı aşan süre' end), r.calisan_id);
            end if;
        end if;

        -- T-64: sınır net çalışmaya uygulanır (brüt süreden mola düşülür)
        v_brut := case when r.giris_zamani is null then 0
                       else pdks.dakika(case when r.esnek then r.giris_zamani else greatest(r.giris_zamani, r.planli_baslangic) end,
                                        r.cikis_zamani)::integer end;
        v_net := v_brut - pdks.mola_suresi(v_brut);
        if v_net > v_gunluk + v_esik then
            v_say := v_say + pdks.uyari_yaz('fm_gunluk_sinir_asildi', 'gunluk:' || r.id,
                format('%s %s günü molalar hariç %s çalıştı; %sgünlük çalışma sınırı %s. İK''nın günü amirle birlikte incelemesi gerekiyor.',
                       (select ad || ' ' || soyad from pdks.calisan where id = r.calisan_id), to_char(p_gun, 'DD.MM.YYYY'),
                       pdks.sure_metni(v_net), case when v_gunluk = 660 then 'yasal ' else '' end, pdks.sure_metni(v_gunluk)),
                r.calisan_id);
        end if;
    end loop;

    for r in
        select k from unnest(array['pdks', 'kapi', 'yemekhane', 'servis']) k
        where not exists (select 1 from pdks.aktarim a where a.kaynak = k and a.veri_tarihi = p_gun)
    loop
        v_say := v_say + pdks.uyari_yaz('dosya_gelmedi', r.k || ':' || p_gun,
            format('%s günü için %s dosyası yüklenmedi. %sİK''nın dosyayı Veri aktarımı ekranından yüklemesi gerekiyor.', to_char(p_gun, 'DD.MM.YYYY'),
                   case r.k when 'pdks' then 'PDKS' when 'kapi' then 'kapı turnikesi' else r.k end,
                   case r.k
                       when 'pdks' then 'Dosya gelmeden o günün eksik kayıtları için amire soru açılmaz, günler eksik kalır. '
                       when 'kapi' then 'Dosya gelmeden eksik okutmalar kapı kaydıyla düzeltilemez; bu yüzden amire gereksiz soru açılabilir. '
                       when 'servis' then 'Dosya gelmeden eksik okutmalar servis kaydıyla düzeltilemez; bu yüzden amire gereksiz soru açılabilir. '
                       else '' end));
    end loop;

    v_say := v_say + coalesce(pdks.gecici_kart_kontrol(p_gun), 0);
    v_say := v_say + coalesce(pdks.isg_kontrol(p_gun), 0);
    v_say := v_say + coalesce(pdks.bolge_kontrol(p_gun), 0);

    return v_say;
end;
$function$
;

-- ---------------------------------------------------------------------
-- 5. gecici_kart_kontrol
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pdks.gecici_kart_kontrol(p_gun date)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'pdks'
AS $function$
declare
    v_bas    timestamptz := (p_gun::timestamp at time zone 'Europe/Istanbul');
    v_bit    timestamptz := ((p_gun + 1)::timestamp at time zone 'Europe/Istanbul');
    v_say    integer := 0;
    v_n      integer;
    v_esik   integer := pdks.ayar_al('sik_kart_unutma_esigi');
    v_iade_s integer := pdks.ayar_al('gecici_kart_iade_saat');
begin
    -- a) Geçici kart zimmetliyken çalışanın asıl kartı da okutuldu (PDKS ya da kanıt)
    insert into pdks.uyari (tur, calisan_id, okuyucu_id, mesaj, tekillik_anahtari)
    select distinct on (z.id)
           'gecici_kart_cakisma', z.calisan_id, o.okuyucu_id,
           format('%s adına %s geçici kartı zimmetliyken asıl kartı (%s) %s günü %s %s okuyucusunda okutuldu. '
                  || 'Asıl kart başkasında olabilir ya da çalışan kartını bulmuş olabilir: İK''nın çalışanla görüşmesi, kart bulunduysa güvenliğin geçici kartı iade alması gerekiyor.',
                  (select ad || ' ' || soyad from pdks.calisan where id = z.calisan_id), g.kart_no, k.kart_no, to_char(o.okutma_zamani at time zone 'Europe/Istanbul', 'DD.MM.YYYY'), pdks.saat_eki(o.okutma_zamani),
                  (select kod from pdks.okuyucu where id = o.okuyucu_id)),
           'zimmet:' || z.id
    from pdks.gecici_kart_zimmet z
    join pdks.gecici_kart g on g.id = z.gecici_kart_id
    join pdks.kart k on k.calisan_id = z.calisan_id
    join (select okuyucu_id, kart_no, okutma_zamani from pdks.ham_okutma
          union all
          select okuyucu_id, kart_no, okutma_zamani from pdks.kanit_kaydi) o
      on o.kart_no = k.kart_no
     and o.okutma_zamani >= z.verilis_zamani
     and (z.iade_zamani is null or o.okutma_zamani < z.iade_zamani)
    where o.okutma_zamani >= v_bas and o.okutma_zamani < v_bit
    order by z.id, o.okutma_zamani
    on conflict (tur, tekillik_anahtari) where tekillik_anahtari is not null do nothing;
    get diagnostics v_n = row_count; v_say := v_say + v_n;

    -- b) Geçici kart zimmet dışındaki bir saatte okutuldu
    insert into pdks.uyari (tur, okuyucu_id, mesaj, tekillik_anahtari)
    select 'gecici_kart_zimmetsiz', o.okuyucu_id,
           format('%s geçici kartı kimseye zimmetli değilken %s günü %s %s okuyucusunda okutuldu; okutma kimseye yazılmadı. '
                  || 'Güvenliğin kartın kimde olduğunu araştırması, İK''nın o günün eksik kaydını kontrol etmesi gerekiyor.',
                  o.kart_no, to_char(o.okutma_zamani at time zone 'Europe/Istanbul', 'DD.MM.YYYY'), pdks.saat_eki(o.okutma_zamani), (select kod from pdks.okuyucu where id = o.okuyucu_id)),
           'okutma:' || o.kaynak || ':' || o.id
    from (select 'pdks' as kaynak, id, okuyucu_id, kart_no, okutma_zamani from pdks.ham_okutma
          union all
          select 'kanit', id, okuyucu_id, kart_no, okutma_zamani from pdks.kanit_kaydi) o
    join pdks.gecici_kart g on g.kart_no = o.kart_no
    where o.okutma_zamani >= v_bas and o.okutma_zamani < v_bit
      and pdks.okutma_sahibi(o.kart_no, o.okutma_zamani) is null
    on conflict (tur, tekillik_anahtari) where tekillik_anahtari is not null do nothing;
    get diagnostics v_n = row_count; v_say := v_say + v_n;

    -- c) Zimmet, ayardaki saatten uzun süredir iade edilmedi (gün sonuna göre)
    insert into pdks.uyari (tur, calisan_id, mesaj, tekillik_anahtari)
    select 'gecici_kart_iade_edilmedi', z.calisan_id,
           format('%s %s günü %s aldığı %s geçici kartını %s saatten uzun süredir iade etmedi. '
                  || 'Kart iade edilmeden başkasına verilemez: güvenliğin kartı geri alması gerekiyor.',
                  (select ad || ' ' || soyad from pdks.calisan where id = z.calisan_id), to_char(z.verilis_zamani at time zone 'Europe/Istanbul', 'DD.MM.YYYY'), pdks.saat_eki(z.verilis_zamani), g.kart_no, v_iade_s),
           'zimmet:' || z.id
    from pdks.gecici_kart_zimmet z
    join pdks.gecici_kart g on g.id = z.gecici_kart_id
    where z.iade_zamani is null
      and z.verilis_zamani < v_bit - make_interval(hours => v_iade_s)
    on conflict (tur, tekillik_anahtari) where tekillik_anahtari is not null do nothing;
    get diagnostics v_n = row_count; v_say := v_say + v_n;

    -- d) Ayda eşik kadar ya da fazla geçici kart alan çalışan (bilgi, ceza değil)
    insert into pdks.uyari (tur, calisan_id, mesaj, tekillik_anahtari)
    select 'sik_kart_unutma', z.calisan_id,
           format('%s %s ayında %s kez geçici kart aldı (bildirim sınırı ayda %s). Kart kaybolduysa İK''nın yeni kart tanımlaması gerekiyor; değilse yapılacak bir iş yok.',
                  (select ad || ' ' || soyad from pdks.calisan where id = z.calisan_id), to_char(p_gun, 'MM.YYYY'), count(*), v_esik),
           'gecici:' || to_char(p_gun, 'YYYY-MM') || ':' || z.calisan_id
    from pdks.gecici_kart_zimmet z
    where z.verilis_zamani >= (date_trunc('month', p_gun)::timestamp at time zone 'Europe/Istanbul')
      and z.verilis_zamani < v_bit
    group by z.calisan_id
    having count(*) >= v_esik
    on conflict (tur, tekillik_anahtari) where tekillik_anahtari is not null do nothing;
    get diagnostics v_n = row_count; v_say := v_say + v_n;

    return v_say;
end;
$function$
;

-- ---------------------------------------------------------------------
-- 6. kayip_gecici_kart_okutma
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pdks.kayip_gecici_kart_okutma()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pdks', 'pg_temp'
AS $function$
declare
    v_h  pdks.ham_okutma;
begin
    select h.* into v_h from pdks.ham_okutma h where h.id = new.ham_okutma_id;
    if exists (select 1 from pdks.gecici_kart g where g.kart_no = v_h.kart_no and g.durum = 'kayip') then
        perform pdks.uyari_yaz('gecici_kart_zimmetsiz', 'kayip:' || v_h.id,
            format('Kayıp bildirilen %s geçici kartı %s günü %s %s okuyucusunda okutuldu; okutma kimseye yazılmadı. '
                   || 'Kart bulunmuş ya da başkası kullanıyor olabilir: güvenliğin kartı araştırması gerekiyor.',
                   v_h.kart_no, to_char(v_h.okutma_zamani at time zone 'Europe/Istanbul', 'DD.MM.YYYY'), pdks.saat_eki(v_h.okutma_zamani), (select kod from pdks.okuyucu where id = v_h.okuyucu_id)),
            null, v_h.okuyucu_id);
    end if;
    return null;
end;
$function$
;

-- ---------------------------------------------------------------------
-- 7. gece_isi_isaretle
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pdks.gece_isi_isaretle(p_gun date, p_gece_isi_id bigint)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'pdks'
AS $function$
declare
    v_bas   timestamptz := ((p_gun - 1)::timestamp at time zone 'Europe/Istanbul');
    v_bit   timestamptz := ((p_gun + 2)::timestamp at time zone 'Europe/Istanbul');
    v_esik  interval    := make_interval(mins => pdks.ayar_al('mukerrer_esik_dk'));
    v_say   integer := 0;
    v_n     integer;
    r       record;
begin
    -- Mükerrer: aynı kart, aynı yön, eşik süresi içinde tekrar.
    -- Giriş (ve yönü belirsiz okutma): ilk okutma tutulur, sonrakiler mükerrer.
    -- T-29: Çıkış: son okutma tutulur (kişi binadan son okutmada çıkmıştır), öncekiler mükerrer.
    --       Eski kuralla (ilkini tutup sonrakini işaretleyen) işaretlenmiş bir çifte dokunulmaz: işaretler
    --       silinemediği için öbürü de işaretlenirse iki çıkış birden düşerdi (gece işi penceresi örtüşür).
    insert into pdks.okutma_isareti (ham_okutma_id, isaret, aciklama, gece_isi_id)
    select x.id, 'mukerrer',
           case when x.yon = 'cikis'
                then format('%s sn sonra aynı kart yeniden çıkış okuttu; çıkışta son okutma tutulur',
                            extract(epoch from x.sonraki - x.okutma_zamani)::int)
                else format('%s sn önce aynı kart aynı yönde okutulmuş', extract(epoch from x.okutma_zamani - x.onceki)::int)
           end,
           p_gece_isi_id
    from (select h.id, h.okutma_zamani, h.yon, h.kart_no,
                 lag(h.okutma_zamani)  over w as onceki,
                 lead(h.okutma_zamani) over w as sonraki
          from pdks.ham_okutma h
          where h.okutma_zamani >= v_bas - v_esik and h.okutma_zamani < v_bit + v_esik
          window w as (partition by h.kart_no, h.yon order by h.okutma_zamani, h.id)) x
    where x.okutma_zamani >= v_bas and x.okutma_zamani < v_bit
      and case when x.yon = 'cikis'
               then x.sonraki is not null and x.sonraki - x.okutma_zamani <= v_esik
                    and not exists (select 1 from pdks.okutma_isareti i
                                    join pdks.ham_okutma h2 on h2.id = i.ham_okutma_id
                                    where i.isaret = 'mukerrer' and h2.kart_no = x.kart_no and h2.yon = 'cikis'
                                      and h2.id <> x.id
                                      and h2.okutma_zamani between x.okutma_zamani - v_esik and x.okutma_zamani + v_esik)
               else x.onceki is not null and x.okutma_zamani - x.onceki <= v_esik
          end
    on conflict (ham_okutma_id, isaret) do nothing;
    get diagnostics v_n = row_count;
    v_say := v_say + v_n;

    -- İptal edilmiş kartla okutma (+ İK'ya uyarı)
    for r in
        select h.id, h.okuyucu_id, h.kart_no, h.okutma_zamani, k.calisan_id
        from pdks.ham_okutma h
        join pdks.kart k on k.kart_no = h.kart_no
        where k.durum = 'iptal' and h.okutma_zamani >= k.iptal_zamani
          and h.okutma_zamani >= v_bas and h.okutma_zamani < v_bit
    loop
        insert into pdks.okutma_isareti (ham_okutma_id, isaret, aciklama, gece_isi_id)
        values (r.id, 'iptal_kart', 'Kart bu okutmadan önce iptal edilmişti', p_gece_isi_id)
        on conflict (ham_okutma_id, isaret) do nothing;
        get diagnostics v_n = row_count;
        v_say := v_say + v_n;
        perform pdks.uyari_yaz('iptal_kart_okutma', 'ham:' || r.id,
            format('%s adına iptal edilmiş eski kart (%s) %s günü %s %s okuyucusunda okutuldu; bu okutma sayılmadı. '
                   || 'Kartın kimde olduğu güvenlikle birlikte araştırılmalı; İK''nın o günün kaydını kontrol etmesi gerekiyor.',
                   (select ad || ' ' || soyad from pdks.calisan where id = r.calisan_id), r.kart_no, to_char(r.okutma_zamani at time zone 'Europe/Istanbul', 'DD.MM.YYYY'), pdks.saat_eki(r.okutma_zamani), (select kod from pdks.okuyucu where id = r.okuyucu_id)),
            r.calisan_id, r.okuyucu_id);
    end loop;

    -- Bilinmeyen kart: okutma anında kimseye ait değil (tanımsız kart ya da zimmetsiz geçici kart)
    insert into pdks.okutma_isareti (ham_okutma_id, isaret, aciklama, gece_isi_id)
    select h.id, 'bilinmeyen_kart', 'Okutma anında bu kart kimseye ait değil', p_gece_isi_id
    from pdks.ham_okutma h
    where h.okutma_zamani >= v_bas and h.okutma_zamani < v_bit
      and pdks.okutma_sahibi(h.kart_no, h.okutma_zamani) is null
    on conflict (ham_okutma_id, isaret) do nothing;
    get diagnostics v_n = row_count;
    v_say := v_say + v_n;

    return v_say;
end;
$function$
;

-- ---------------------------------------------------------------------
-- 8. bolge_kontrol
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pdks.bolge_kontrol(p_gun date)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'pdks'
AS $function$
declare
    v_bas  timestamptz := (p_gun::timestamp at time zone 'Europe/Istanbul');
    v_bit  timestamptz := ((p_gun + 1)::timestamp at time zone 'Europe/Istanbul');
    v_say  integer := 0;
    r      record;
begin
    for r in
        with okutmalar as (
            select 'ham:' || h.id as anahtar, h.okuyucu_id, h.kart_no, h.okutma_zamani
            from pdks.ham_okutma h
            where h.okutma_zamani >= v_bas and h.okutma_zamani < v_bit
            union all
            select 'kanit:' || k.id, k.okuyucu_id, k.kart_no, k.okutma_zamani
            from pdks.kanit_kaydi k
            where k.okutma_zamani >= v_bas and k.okutma_zamani < v_bit
        )
        select o.anahtar, o.okuyucu_id, o.okutma_zamani, c.id as calisan_id, c.sicil_no, b.ad as bolge
        from okutmalar o
        join pdks.okuyucu ok on ok.id = o.okuyucu_id and ok.bolge_id is not null
        join pdks.bolge b on b.id = ok.bolge_id and b.aktif
        join pdks.calisan c on c.id = pdks.okutma_sahibi(o.kart_no, o.okutma_zamani)
        where not exists (select 1 from pdks.bolge_yetkisi y
                          where y.bolge_id = ok.bolge_id and y.departman_id = c.departman_id)
    loop
        v_say := v_say + pdks.uyari_yaz('yetkisiz_bolge_okutmasi', 'bolge:' || r.anahtar,
            format('%s (%s) %s günü %s %s okuyucusundan %s bölgesine girdi; departmanının bu bölgeye giriş yetkisi yok. '
                   || 'İSG uzmanının girişin nedenini araştırması, gerekiyorsa departmana yetki vermesi gerekiyor.',
                   (select ad || ' ' || soyad from pdks.calisan where id = r.calisan_id),
                   (select d.ad from pdks.calisan c2 join pdks.departman d on d.id = c2.departman_id where c2.id = r.calisan_id),
                   to_char(r.okutma_zamani at time zone 'Europe/Istanbul', 'DD.MM.YYYY'), pdks.saat_eki(r.okutma_zamani), (select kod from pdks.okuyucu where id = r.okuyucu_id), r.bolge),
            r.calisan_id, r.okuyucu_id);
    end loop;
    return v_say;
end;
$function$
;

-- ---------------------------------------------------------------------
-- 9. isg_kontrol
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pdks.isg_kontrol(p_gun date)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'pdks'
AS $function$
declare
    v_bas  timestamptz := (p_gun::timestamp at time zone 'Europe/Istanbul');
    v_bit  timestamptz := ((p_gun + 1)::timestamp at time zone 'Europe/Istanbul');
    v_say  integer := 0;
    v_ad   text;
    r      record;
begin
    for r in
        with okutan as (
            select distinct pdks.okutma_sahibi(h.kart_no, h.okutma_zamani) as calisan_id
            from pdks.ham_okutma h
            where h.okutma_zamani >= v_bas and h.okutma_zamani < v_bit and not pdks.okutma_gecersiz_mi(h.id)
            union
            select distinct pdks.okutma_sahibi(k.kart_no, k.okutma_zamani)
            from pdks.kanit_kaydi k
            where k.okutma_zamani >= v_bas and k.okutma_zamani < v_bit
        )
        select c.id as calisan_id, c.sicil_no, t.tur, b.id as belge_id, b.gecerlilik_bitis
        from okutan o
        join pdks.calisan c on c.id = o.calisan_id
        join pdks.departman d on d.id = c.departman_id and d.yaka = 'mavi'
        cross join (values ('isg_egitimi'), ('saglik_muayenesi')) t(tur)
        left join lateral (select * from pdks.isg_belge b
                           where b.calisan_id = c.id and b.tur = t.tur
                           -- T-87: geçerli belge en geç biten belgedir (son girilen değil)
                           order by b.gecerlilik_bitis desc, b.id desc limit 1) b on true
        where b.id is null or b.gecerlilik_bitis < p_gun
    loop
        v_ad := case r.tur when 'isg_egitimi' then 'İSG eğitimi' else 'Periyodik sağlık muayenesi' end;
        if r.belge_id is null then
            v_say := v_say + pdks.uyari_yaz('isg_belgesi_yok', 'isg_yok:' || r.calisan_id || ':' || r.tur,
                format('%s için %s kaydı yok, ama %s günü kart okuttu. Mavi yaka çalışanın geçerli %s kaydı olmalı: '
                       || 'İSG uzmanının belgeyi girmesi ya da planlaması gerekiyor.',
                       (select ad || ' ' || soyad from pdks.calisan where id = r.calisan_id), pdks.isg_belge_metni(r.tur), to_char(p_gun, 'DD.MM.YYYY'), pdks.isg_belge_metni(r.tur)), r.calisan_id);
        else
            v_say := v_say + pdks.uyari_yaz('isg_belgesi_suresi_dolmus', 'isg_dolmus:' || r.belge_id,
                format('%s: %s geçerliliği %s günü bitti, ama %s günü kart okuttu. İSG uzmanının yenilemeyi planlayıp yeni belgeyi girmesi gerekiyor.',
                       (select ad || ' ' || soyad from pdks.calisan where id = r.calisan_id), pdks.isg_belge_metni(r.tur), to_char(r.gecerlilik_bitis, 'DD.MM.YYYY'), to_char(p_gun, 'DD.MM.YYYY')),
                r.calisan_id);
        end if;
    end loop;

    -- Süresi yakında dolacaklar (okutma gerekmez)
    for r in
        select c.id as calisan_id, c.sicil_no, b.tur, b.id as belge_id, b.gecerlilik_bitis
        from pdks.calisan c
        join pdks.departman d on d.id = c.departman_id and d.yaka = 'mavi'
        cross join lateral (select distinct on (x.tur) x.* from pdks.isg_belge x
                            where x.calisan_id = c.id order by x.tur, x.gecerlilik_bitis desc, x.id desc) b
        where c.aktif
          and b.gecerlilik_bitis >= p_gun and b.gecerlilik_bitis < p_gun + pdks.ayar_al('isg_uyari_gun')
    loop
        v_say := v_say + pdks.uyari_yaz('isg_belgesi_suresi_doluyor', 'isg_doluyor:' || r.belge_id,
            format('%s: %s geçerliliği %s günü bitecek (%s). İSG uzmanının yenilemeyi şimdiden planlaması gerekiyor.',
                   (select ad || ' ' || soyad from pdks.calisan where id = r.calisan_id), pdks.isg_belge_metni(r.tur),
                   to_char(r.gecerlilik_bitis, 'DD.MM.YYYY'),
                   case when r.gecerlilik_bitis = p_gun then 'bugün bitiyor' else format('%s gün kaldı', r.gecerlilik_bitis - p_gun) end),
            r.calisan_id);
    end loop;
    return v_say;
end;
$function$
;

-- ---------------------------------------------------------------------
-- 10. gun_kaydi_izinli_okutma
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pdks.gun_kaydi_izinli_okutma()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pdks', 'pg_temp'
AS $function$
begin
    perform pdks.uyari_yaz('izin_gununde_okutma', 'gun:' || new.id,
        format('%s %s günü %s görünüyor ama kart okuttu (%s). Gün %s sayıldı; çalıştıysa İK''nın izni iptal edip günü düzeltmesi gerekiyor.',
               (select ad || ' ' || soyad from pdks.calisan where id = new.calisan_id), to_char(new.is_gunu, 'DD.MM.YYYY'), new.durum, 
               concat_ws('–', to_char(new.giris_zamani at time zone 'Europe/Istanbul', 'HH24:MI'),
                              to_char(new.cikis_zamani at time zone 'Europe/Istanbul', 'HH24:MI')), new.durum),
        new.calisan_id);
    return null;
end;
$function$
;

-- ---------------------------------------------------------------------
-- 11. izin_gunlere_uygula
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pdks.izin_gunlere_uygula(p_izin_id bigint, p_yapan_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'pdks'
AS $function$
declare
    v_izin   pdks.izin;
    v_hedef  text;
    v_durum  text;
    g        record;
begin
    select * into v_izin from pdks.izin where id = p_izin_id;
    v_hedef := case when v_izin.tur = 'rapor' then 'raporlu' else 'izinli' end;

    for g in
        select gk.*, w.p_bas, w.p_bit
        from pdks.gun_kaydi gk
        left join lateral pdks.gun_penceresi(gk.id) w on true
        where gk.calisan_id = v_izin.calisan_id and gk.is_gunu between v_izin.baslangic and v_izin.bitis
        order by gk.is_gunu
    loop
        -- Kilitli günde kayıt değişmez; geçerli durum son fark düzeltmesindedir
        v_durum := coalesce((select d.yeni_deger from pdks.duzeltme d
                             where d.gun_kaydi_id = g.id and d.alan = 'durum' and d.fark_satiri
                             order by d.id desc limit 1), g.durum);

        if g.giris_zamani is not null or g.cikis_zamani is not null
           or exists (select 1 from pdks.amir_sorusu q
                      where q.gun_kaydi_id = g.id and q.soru_turu = 'vardiya_uyusmazligi')
           or exists (select 1 from pdks.ham_okutma h
                      where h.okutma_zamani between g.p_bas and g.p_bit
                        and pdks.okutma_sahibi(h.kart_no, h.okutma_zamani) = g.calisan_id
                        and not pdks.okutma_gecersiz_mi(h.id)) then
            perform pdks.uyari_yaz('izin_gununde_okutma', p_izin_id || ':' || g.is_gunu,
                format('%s: %s günü için girilen izin uygulanmadı, çünkü o gün kart okutması var. '
                       || 'İK''nın izin mi çalışma mı olduğuna karar verip kaydı düzeltmesi gerekiyor.',
                       (select ad || ' ' || soyad from pdks.calisan where id = g.calisan_id), to_char(g.is_gunu, 'DD.MM.YYYY')),
                g.calisan_id);
            continue;
        end if;
        -- Tatil ve vardiyasız gün izinle değişmez
        continue when v_durum in ('tatil', 'vardiya_yok');

        if v_durum <> v_hedef then
            perform pdks.duzeltme_uygula(g.id, 'durum', v_hedef,
                format('İzin girildi (%s – %s)', to_char(v_izin.baslangic, 'DD.MM.YYYY'), to_char(v_izin.bitis, 'DD.MM.YYYY')),
                'ik', p_yapan_id, p_izin_id => p_izin_id);
        end if;
        perform pdks.soru_kapat(g.id, p_yapan_id, 'İzin girildi', p_izin_id);
    end loop;
end;
$function$
;

-- ---------------------------------------------------------------------
-- 12. gece_isi_plansiz
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pdks.gece_isi_plansiz(p_gun date, p_gece_isi_id bigint)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'pdks'
AS $function$
declare
    v_bas     timestamptz := p_gun::timestamp at time zone 'Europe/Istanbul';
    v_bit     timestamptz := (p_gun + 1)::timestamp at time zone 'Europe/Istanbul';
    v_giris   timestamptz;
    v_cikis   timestamptz;
    v_kesim   timestamptz;
    v_ertesi  timestamptz;
    v_tek     timestamptz;
    v_kom     tstzmultirange;   -- komşu günlerin vardiya pencereleri
    v_kom_gir tstzmultirange;   -- giriş okutması için (önceki vardiyanın bitişinden sonraki giriş yeni çalışmadır)
    v_gun     bigint;
    v_say     integer := 0;
    r         record;
begin
    for r in
        select distinct c.id
        from (select distinct pdks.okutma_sahibi(h.kart_no, h.okutma_zamani) as calisan_id
              from pdks.ham_okutma h
              where h.okutma_zamani >= v_bas and h.okutma_zamani < v_bit
                and not pdks.okutma_gecersiz_mi(h.id)) o
        join pdks.calisan c on c.id = o.calisan_id
        where p_gun >= c.ise_giris_tarihi
          and (c.isten_cikis_tarihi is null or p_gun <= c.isten_cikis_tarihi)
          and not exists (select 1 from pdks.vardiya_plani vp where vp.calisan_id = c.id and vp.tarih = p_gun)
          and not exists (select 1 from pdks.gun_kaydi g where g.calisan_id = c.id and g.is_gunu = p_gun)
        order by c.id
    loop
        -- Komşu günlerin okutmaları bu günün değildir (ör. önceki gece vardiyasının sabah çıkışı)
        select coalesce(range_agg(tstzrange(x.bas, x.bit, '[]')), '{}'::tstzmultirange),
               coalesce(range_agg(tstzrange(x.bas, x.giris_bit, '[]')), '{}'::tstzmultirange),
               min(x.bas) filter (where x.sonraki)
          into v_kom, v_kom_gir, v_ertesi
        from (
            select a.p_bas - make_interval(mins => t.pencere_once_dk) as bas,
                   a.p_bit + make_interval(mins => t.pencere_sonra_dk) as bit,
                   case when vp.tarih < p_gun then a.p_bit
                        else a.p_bit + make_interval(mins => t.pencere_sonra_dk) end as giris_bit,
                   vp.tarih > p_gun as sonraki
            from pdks.vardiya_plani vp
            join pdks.vardiya_tanim t on t.id = vp.vardiya_id
            cross join lateral pdks.vardiya_ham_araligi(vp.vardiya_id, vp.tarih) a
            where vp.calisan_id = r.id and vp.tarih in (p_gun - 1, p_gun + 1) and vp.ik_onay_durumu <> 'reddedildi'
            union all
            -- Önceki günün plansız çalışması gece yarısını aştıysa
            select g.giris_zamani, g.cikis_zamani, g.cikis_zamani, false
            from pdks.gun_kaydi g
            where g.calisan_id = r.id and g.is_gunu = p_gun - 1 and g.vardiya_id is null
              and g.giris_zamani is not null and g.cikis_zamani is not null
        ) x;

        select min(h.okutma_zamani) filter (where h.yon is distinct from 'cikis'
                    and not h.okutma_zamani <@ case when h.yon = 'giris' then v_kom_gir else v_kom end),
               min(h.okutma_zamani) filter (where not h.okutma_zamani <@ v_kom)
          into v_giris, v_tek
        from pdks.ham_okutma h
        where h.okutma_zamani >= v_bas and h.okutma_zamani < v_bit
          and pdks.okutma_sahibi(h.kart_no, h.okutma_zamani) = r.id
          and not pdks.okutma_gecersiz_mi(h.id);
        continue when v_giris is null and v_tek is null;

        -- Çıkış: ertesi gün 12:00'ye, ertesi günün ilk girişine ya da vardiya penceresine kadar
        v_cikis := null;
        if v_giris is not null then
            select least(v_bit + interval '12 hours',
                         case when v_ertesi > v_giris then v_ertesi end,
                         min(h.okutma_zamani))
              into v_kesim
            from pdks.ham_okutma h
            where h.okutma_zamani >= v_bit and h.okutma_zamani < v_bit + interval '12 hours' and h.yon = 'giris'
              and pdks.okutma_sahibi(h.kart_no, h.okutma_zamani) = r.id
              and not pdks.okutma_gecersiz_mi(h.id);
            select max(h.okutma_zamani) into v_cikis
            from pdks.ham_okutma h
            where h.okutma_zamani > v_giris and h.okutma_zamani < v_kesim and h.yon is distinct from 'giris'
              and pdks.okutma_sahibi(h.kart_no, h.okutma_zamani) = r.id
              and not pdks.okutma_gecersiz_mi(h.id);
            -- Çıkış ertesi sabah olabilir: o dosya gelmeden karar verilmez (gece işi günü ertesi gece yeniden işler)
            continue when v_cikis is null and not pdks.pdks_verisi_tam_mi(v_bit, v_bit);
        end if;

        if v_cikis is null or pdks.dakika(v_giris, v_cikis) <= pdks.ayar_al('fm_plansiz_esik_dk')
           or pdks.donem_kilitli_mi(p_gun) then
            v_say := v_say + pdks.uyari_yaz('plansiz_gun_calismasi', r.id || ':' || p_gun,
                format('%s %s günü vardiya planı olmadan kart okuttu (%s); gün kaydı açılmadı ve süre fazla mesai havuzuna eklenmedi: %s. %s',
                       (select ad || ' ' || soyad from pdks.calisan where id = r.id), to_char(p_gun, 'DD.MM.YYYY'),
                       to_char(coalesce(v_giris, v_tek) at time zone 'Europe/Istanbul', 'HH24:MI')
                           || coalesce('–' || to_char(v_cikis at time zone 'Europe/Istanbul', 'HH24:MI'), ''),
                       case when v_giris is null then 'giriş okutması yok'
                            when v_cikis is null then 'çıkış okutması yok'
                            when pdks.donem_kilitli_mi(p_gun) then 'ay kilitli'
                            else 'çalışma süresi kısa' end,
                       case when v_giris is null or v_cikis is null
                                 then 'Amirin çalışmanın olup olmadığını doğrulaması gerekiyor.'
                            else 'Yapılacak bir iş yok.' end),
                r.id);
            continue;
        end if;

        insert into pdks.gun_kaydi (calisan_id, is_gunu, giris_zamani, cikis_zamani, giris_kaynagi, cikis_kaynagi,
                                    durum, hesap_tamam, gece_isi_id)
        values (r.id, p_gun, v_giris, v_cikis, 'pdks', 'pdks', 'vardiya_yok', false, p_gece_isi_id)
        returning id into v_gun;
        perform pdks.gun_hesapla(v_gun);   -- havuz kaydını gun_sonrasi_kontroller açar
        v_say := v_say + pdks.uyari_yaz('plansiz_gun_calismasi', r.id || ':' || p_gun,
            format('%s %s günü vardiya planı olmadan %s–%s arasında çalıştı (%s). Gün kaydı açıldı; süre İK onaylamadıkça puantaja girmez. '
                   || 'Amirin çalışmayı doğrulaması (geriye dönük plan ya da fazla mesai talebi), İK''nın fazla mesai havuzunda karar vermesi gerekiyor.',
                   (select ad || ' ' || soyad from pdks.calisan where id = r.id), to_char(p_gun, 'DD.MM.YYYY'),
                   to_char(v_giris at time zone 'Europe/Istanbul', 'HH24:MI'),
                   to_char(v_cikis at time zone 'Europe/Istanbul', 'HH24:MI'),
                   pdks.sure_metni(pdks.dakika(v_giris, v_cikis)::integer)),
            r.id);
    end loop;
    return v_say;
end;
$function$
;

-- ---------------------------------------------------------------------
-- 13. gun_sonrasi_kontroller
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pdks.gun_sonrasi_kontroller(p_gun_kaydi_id bigint)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'pdks'
AS $function$
declare
    g       pdks.gun_kaydi;
    h       record;
    v_mevcut pdks.fazla_mesai_inceleme;
    v_tur   text;
    v_say   integer := 0;
    v_toplam integer;
begin
    select * into g from pdks.gun_kaydi where id = p_gun_kaydi_id;
    if not g.hesap_tamam or not (g.durum = 'tamam' or (g.durum = 'vardiya_yok' and g.vardiya_id is null)) then
        return 0;
    end if;
    select * into h from pdks.gun_hesabi(g.calisan_id, g.is_gunu, g.planli_baslangic, g.planli_bitis,
                                         g.giris_zamani, g.cikis_zamani);
    v_tur := case when g.vardiya_id is null   -- plansız gün (T-79)
                    or pdks.fm100_gunu_mu(g.is_gunu)   -- T-78: yazılı onay olsa da
                    or (g.cikis_zamani > pdks.arife_siniri(g.is_gunu)
                        and not pdks.fm_onay_gecerli_mi(g.calisan_id, g.is_gunu))
                  then 'tatil_calismasi' else 'vardiya_sonrasi' end;

    select * into v_mevcut from pdks.fazla_mesai_inceleme where gun_kaydi_id = g.id;
    if h.onaysiz_fm_dk > pdks.ayar_al('fm_plansiz_esik_dk') then
        if v_mevcut.id is null then
            insert into pdks.fazla_mesai_inceleme (gun_kaydi_id, calisan_id, is_gunu, tur, dakika)
            values (g.id, g.calisan_id, g.is_gunu, v_tur, h.onaysiz_fm_dk);
            v_say := v_say + 1;
        elsif v_mevcut.durum = 'inceleme_bekliyor' and (v_mevcut.dakika, v_mevcut.tur) <> (h.onaysiz_fm_dk, v_tur) then
            update pdks.fazla_mesai_inceleme set dakika = h.onaysiz_fm_dk, tur = v_tur where id = v_mevcut.id;
        end if;
    end if;

    -- Havuza düşmeden puantaja giren FM100 (arife öğleden sonrası, tatilde onaylı plan); yıllık sınırı aşarsa İK'ya bildirilir
    -- (havuzdan onaylanan gün kendi uyarısını karar anında yazar)
    if g.fm100_dk > 0 and v_mevcut.durum is distinct from 'onaylandi' then
        v_toplam := pdks.fm_yillik_toplam(g.calisan_id, extract(year from g.is_gunu)::integer);
        if v_toplam > pdks.ayar_al('fm_yillik_sinir_dk') then
            v_say := v_say + pdks.uyari_yaz('fm_yillik_sinir_asildi', 'gun:' || g.id,
                format('%s: %s yılında onaylı fazla mesai %s oldu; yıllık sınır %s. İK''nın bu yılki fazla mesai onaylarını gözden geçirmesi gerekiyor.',
                       (select ad || ' ' || soyad from pdks.calisan where id = g.calisan_id), extract(year from g.is_gunu), pdks.sure_metni(v_toplam), pdks.sure_metni(pdks.ayar_al('fm_yillik_sinir_dk'))),
                g.calisan_id);
        end if;
    end if;

    if g.gece_calisma_dk > pdks.ayar_al('gece_calisma_sinir_dk') then
        v_say := v_say + pdks.uyari_yaz('gece_calisma_siniri_asildi', 'gece:' || g.id,
            format('%s %s günü %s gece çalışması yaptı; %sgece çalışma sınırı %s. İK''nın vardiya planını amirle gözden geçirmesi gerekiyor.',
                   (select ad || ' ' || soyad from pdks.calisan where id = g.calisan_id), to_char(g.is_gunu, 'DD.MM.YYYY'), pdks.sure_metni(g.gece_calisma_dk),
                   case when pdks.ayar_al('gece_calisma_sinir_dk') = 450 then 'yasal ' else '' end,
                   pdks.sure_metni(pdks.ayar_al('gece_calisma_sinir_dk'))),
            g.calisan_id);
    end if;
    return v_say;
end;
$function$
;

-- ---------------------------------------------------------------------
-- 14. fazla_mesai_inceleme_karar
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pdks.fazla_mesai_inceleme_karar(p_inceleme_id bigint, p_onay boolean, p_aciklama text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pdks', 'pg_temp'
AS $function$
declare
    v_ben     bigint := pdks.yetki_gerekli('ik');
    v_kayit   pdks.fazla_mesai_inceleme;
    g         pdks.gun_kaydi;
    v_once    record;
    v_sonra   record;
    v_kilitli boolean;
    v_onaysiz boolean;
    v_toplam  integer;
    v_gunluk  integer;
begin
    select * into v_kayit from pdks.fazla_mesai_inceleme where id = p_inceleme_id for update;
    if not found then
        raise exception 'İnceleme kaydı bulunamadı.';
    end if;
    if v_kayit.durum <> 'inceleme_bekliyor' then
        raise exception 'Bu kayıt zaten karara bağlanmış.';
    end if;
    if p_onay is null then
        raise exception 'Karar (onay / ret) belirtilmeli.';
    end if;

    if not p_onay then
        if p_aciklama is null or length(trim(p_aciklama)) < 5 then
            raise exception 'Ret gerekçesi yazılmalı (en az 5 karakter).';
        end if;
        update pdks.fazla_mesai_inceleme
        set durum = 'reddedildi', karar_veren_id = v_ben, karar_aciklama = trim(p_aciklama)
        where id = p_inceleme_id;
        return;
    end if;

    select * into g from pdks.gun_kaydi where id = v_kayit.gun_kaydi_id;
    -- Aynı çalışanın iki onayı aynı anda gelirse toplamı sırayla görsünler (fm_plan_denetle de kilitler)
    perform 1 from pdks.calisan where id = g.calisan_id for update;
    v_onaysiz := not pdks.fm_onay_gecerli_mi(g.calisan_id, g.is_gunu);
    select * into v_once from pdks.gun_hesabi(g.calisan_id, g.is_gunu, g.planli_baslangic, g.planli_bitis,
                                              g.giris_zamani, g.cikis_zamani);
    if pdks.donem_kilitli_mi(g.is_gunu) and v_kayit.tur = 'tatil_calismasi' then
        -- Yazılı onay kilitten sonra girildiyse gun_hesabi tatil çalışmasını artık "önce"de de sayar;
        -- kilitli puantaja giren, gün kaydındaki eski dakikalardır
        v_once.fm50_dk         := coalesce(g.fm50_dk, 0);
        v_once.fm100_dk        := coalesce(g.fm100_dk, 0);
        v_once.calisma_dk      := coalesce(g.calisma_dk, 0);
        v_once.gece_calisma_dk := coalesce(g.gece_calisma_dk, 0);
    end if;
    update pdks.fazla_mesai_inceleme
    set durum = 'onaylandi', karar_veren_id = v_ben, karar_aciklama = nullif(trim(p_aciklama), ''),
        yazili_onaysiz = v_onaysiz
    where id = p_inceleme_id;
    select * into v_sonra from pdks.gun_hesabi(g.calisan_id, g.is_gunu, g.planli_baslangic, g.planli_bitis,
                                               g.giris_zamani, g.cikis_zamani);

    v_kilitli := pdks.donem_kilitli_mi(g.is_gunu);
    update pdks.fazla_mesai_inceleme
    set fm50_etki_dk    = v_sonra.fm50_dk - v_once.fm50_dk,
        fm100_etki_dk   = v_sonra.fm100_dk - v_once.fm100_dk,
        calisma_etki_dk = v_sonra.calisma_dk - v_once.calisma_dk,
        gece_etki_dk    = v_sonra.gece_calisma_dk - v_once.gece_calisma_dk,
        fark_satiri     = v_kilitli,
        hedef_donem_id  = pdks.hedef_donem(g.is_gunu)
    where id = p_inceleme_id;

    if not v_kilitli then
        perform pdks.gun_hesabini_yenile(g.id);
    end if;

    if v_onaysiz then
        perform pdks.uyari_yaz('yazili_onay_eksik', 'havuz:' || p_inceleme_id,
            format('%s için %s günü yapılan fazla mesai, yazılı onay olmadan onaylandı. İK''nın çalışandan yazılı fazla mesai onayını alıp sisteme girmesi gerekiyor.',
                   (select ad || ' ' || soyad from pdks.calisan where id = g.calisan_id), to_char(g.is_gunu, 'DD.MM.YYYY')),
            g.calisan_id);
    end if;

    -- T-58: Günlük sınır da havuzda ret sebebi değildir (iş yapılmıştır): kayıt işaretlenir, İK'ya bildirilir.
    -- Ölçü plan yoluyla aynı: net çalışma (mola hariç, T-64), onaylanan hâliyle.
    v_gunluk := coalesce(v_sonra.calisma_dk, 0);
    if v_gunluk > pdks.ayar_al('gunluk_azami_calisma_dk') then
        update pdks.fazla_mesai_inceleme set gunluk_sinir_asildi = true where id = p_inceleme_id;
        perform pdks.uyari_yaz('fm_gunluk_sinir_asildi', 'havuz:' || p_inceleme_id,
            format('%s için %s günü %s net çalışma (mola hariç) onaylandı; günlük sınır %s (İş Kanunu m.63). Onay geçerli; İK''nın aynı durumun tekrarlanmaması için amirle görüşmesi gerekiyor.',
                   (select ad || ' ' || soyad from pdks.calisan where id = g.calisan_id), to_char(g.is_gunu, 'DD.MM.YYYY'),
                   pdks.sure_metni(v_gunluk), pdks.sure_metni(pdks.ayar_al('gunluk_azami_calisma_dk'))),
            g.calisan_id);
    end if;

    -- Yıllık sınır havuzda ret sebebi değildir (iş yapılmıştır): kayıt işaretlenir, İK'ya bildirilir
    v_toplam := pdks.fm_yillik_toplam(g.calisan_id, extract(year from g.is_gunu)::integer);
    if v_toplam > pdks.ayar_al('fm_yillik_sinir_dk') then
        update pdks.fazla_mesai_inceleme set yillik_sinir_asildi = true where id = p_inceleme_id;
        perform pdks.uyari_yaz('fm_yillik_sinir_asildi', 'havuz:' || p_inceleme_id,
            format('%s: %s yılında onaylı fazla mesai %s oldu; yıllık sınır %s. İK''nın bu yılki fazla mesai onaylarını gözden geçirmesi gerekiyor.',
                   (select ad || ' ' || soyad from pdks.calisan where id = g.calisan_id), extract(year from g.is_gunu), pdks.sure_metni(v_toplam), pdks.sure_metni(pdks.ayar_al('fm_yillik_sinir_dk'))),
            g.calisan_id);
    end if;
end;
$function$
;

-- ---------------------------------------------------------------------
-- 15. fazla_mesai_plani_kontrol
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pdks.fazla_mesai_plani_kontrol()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pdks'
AS $function$
declare
    v_toplam  integer;
    v_esik    integer;
begin
    if tg_op = 'DELETE' then
        raise exception 'Fazla mesai planı silinemez; iptal edilir.';
    end if;

    if pdks.donem_kilitli_mi(case when tg_op = 'INSERT' then new.is_gunu else old.is_gunu end) then
        raise exception '% günü kilitli bir döneme ait; fazla mesai planı değişmez.', new.is_gunu;
    end if;

    -- Yeni talep -------------------------------------------------------
    if tg_op = 'INSERT' then
        if new.durum <> 'talep' then
            raise exception 'Yeni plan "talep" olarak girilir; onayı İK verir.';
        end if;
        if pdks.kullanici_rolu(new.talep_eden_id) not in ('amir', 'ik')
           or pdks.kullanici_rolu(new.talep_eden_id) is null then
            raise exception 'Fazla mesaiyi yalnızca amir ya da İK talep eder.';
        end if;
        select vardiya_id into new.vardiya_id
        from pdks.vardiya_plani where calisan_id = new.calisan_id and tarih = new.is_gunu;
        if new.vardiya_id is null then
            raise exception 'Çalışanın % günü için vardiya planı yok.', new.is_gunu;
        end if;
        new.talep_zamani := now();
        new.karar_veren_id := null;
        new.karar_aciklama := null;
        perform pdks.fm_plan_denetle(new.calisan_id, new.is_gunu, new.vardiya_id, new.planli_dk, new.id);
        return new;
    end if;

    -- Güncelleme: yalnızca durum geçişi ------------------------------
    if (new.calisan_id, new.is_gunu, new.vardiya_id, new.planli_dk, new.gerekce,
        new.talep_eden_id, new.talep_zamani)
       is distinct from
       (old.calisan_id, old.is_gunu, old.vardiya_id, old.planli_dk, old.gerekce,
        old.talep_eden_id, old.talep_zamani) then
        raise exception 'Planın içeriği değiştirilemez; iptal edip yeni talep girin.';
    end if;
    if new.durum = old.durum then
        if new is distinct from old then
            raise exception 'Plan kararı değiştirilemez.';
        end if;
        return new;
    end if;
    if old.durum in ('reddedildi', 'iptal') then
        raise exception 'Karara bağlanmış plan değiştirilemez.';
    end if;
    if old.durum = 'onaylandi' and new.durum <> 'iptal' then
        raise exception 'Onaylı plan yalnızca iptal edilebilir.';
    end if;

    if new.durum in ('onaylandi', 'reddedildi') then
        if pdks.kullanici_rolu(new.karar_veren_id) is distinct from 'ik' then
            raise exception 'Fazla mesai planını yalnızca İK onaylar veya reddeder.';
        end if;
        if new.durum = 'onaylandi' then
            v_toplam := pdks.fm_plan_denetle(new.calisan_id, new.is_gunu, new.vardiya_id, new.planli_dk, new.id);
            v_esik := pdks.ayar_al('fm_yillik_sinir_dk') * pdks.ayar_al('fm_yaklasma_uyari_yuzde') / 100;
            -- Eşiği bu onayla geçtiyse bir kez uyar
            if v_toplam >= v_esik and v_toplam - new.planli_dk < v_esik then
                insert into pdks.uyari (tur, calisan_id, mesaj)
                values ('fm_yillik_sinir_yaklasti', new.calisan_id,
                        format('%s: %s yılında onaylı fazla mesai %s oldu; yıllık sınır %s%s. Amirin ve İK''nın yeni planları kalan süreyi gözeterek onaylaması gerekiyor.',
                               (select ad || ' ' || soyad from pdks.calisan where id = new.calisan_id), extract(year from new.is_gunu),
                               pdks.sure_metni(v_toplam::integer), pdks.sure_metni(pdks.ayar_al('fm_yillik_sinir_dk')),
                               case when pdks.ayar_al('fm_yillik_sinir_dk') > v_toplam
                                    then ', kalan ' || pdks.sure_metni(pdks.ayar_al('fm_yillik_sinir_dk') - v_toplam::integer) else '' end));
            end if;
        end if;
    elsif new.durum = 'iptal' then
        if new.karar_veren_id is null then
            -- Kişisiz (sistem) iptal yalnızca yazılı onay o gün için geçersizse olur
            -- ya da ay kilidi bekleyen talebi kapatırken (T-63; ayar yalnızca ay_kilitle içinde açılır)
            if pdks.fm_onay_gecerli_mi(new.calisan_id, new.is_gunu)
               and not (old.durum = 'talep'
                        and coalesce(current_setting('pdks.kilit_kapanisi', true), '') = 'evet') then
                raise exception 'İptal eden kullanıcı belirtilmeli.';
            end if;
        else
            if pdks.kullanici_rolu(new.karar_veren_id) not in ('amir', 'ik')
               or pdks.kullanici_rolu(new.karar_veren_id) is null then
                raise exception 'Planı yalnızca amir ya da İK iptal eder.';
            end if;
            if old.durum = 'onaylandi' and old.is_gunu < pdks.bugun() then
                raise exception 'Geçmiş bir günün onaylı planı iptal edilemez.';
            end if;
        end if;
    else
        raise exception 'Geçersiz durum geçişi: % -> %', old.durum, new.durum;
    end if;

    new.karar_zamani := now();
    return new;
end;
$function$
;

-- ---------------------------------------------------------------------
-- 16. fazla_mesai_onayi_geri_alindi
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pdks.fazla_mesai_onayi_geri_alindi()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pdks'
AS $function$
declare
    v_say    integer;
    v_kalan  integer;
begin
    -- Sistem (kişisiz) iptali: karar_veren_id boşaltılır; fazla_mesai_plani_kontrol bunu
    -- "yazılı onay o gün için geçersiz" yolundan geçirir. Geçmişteki onaylı plan
    -- (çalışılmış gün) ve kilitli aydaki plan iptal edilmez; geri alma yine de kaydedilir.
    update pdks.fazla_mesai_plani
    set durum = 'iptal',
        karar_veren_id = null,
        karar_aciklama = format('Yazılı onay geri alındı (bildirim %s)', to_char(new.geri_alma_bildirim_tarihi, 'DD.MM.YYYY'))
    where calisan_id = new.calisan_id
      and extract(year from is_gunu) = new.yil
      and is_gunu >= new.gecerlilik_bitisi
      and (durum = 'talep' or (durum = 'onaylandi' and is_gunu >= pdks.bugun()))
      and not pdks.donem_kilitli_mi(is_gunu);
    get diagnostics v_say = row_count;

    select count(*) into v_kalan
    from pdks.fazla_mesai_plani
    where calisan_id = new.calisan_id
      and extract(year from is_gunu) = new.yil
      and is_gunu >= new.gecerlilik_bitisi
      and durum in ('talep', 'onaylandi');

    insert into pdks.uyari (tur, calisan_id, mesaj)
    values ('fm_onay_geri_alindi', new.calisan_id,
            format('%s için %s yılı yazılı fazla mesai onayı geri alındı; %s gününden itibaren geçersiz.%s%s',
                   (select ad || ' ' || soyad from pdks.calisan where id = new.calisan_id), new.yil, to_char(new.gecerlilik_bitisi, 'DD.MM.YYYY'),
                   case when v_say > 0 then format(' Bu tarihten sonraki %s fazla mesai planı kendiliğinden iptal edildi.', v_say) else '' end,
                   case when v_kalan > 0 then
                       format(' %s plan geçmiş güne ya da kilitli aya ait olduğu için iptal edilmedi: İK''nın bu planları incelemesi gerekiyor.', v_kalan)
                   else ' Yapılacak başka bir iş yok.' end));
    return null;
end;
$function$
;

-- ---------------------------------------------------------------------
-- 17. ayar_guncelle
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pdks.ayar_guncelle(p_anahtar text, p_deger text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pdks', 'pg_temp'
AS $function$
declare
    v_ben    bigint := pdks.yetki_gerekli('admin');
    v_metin  text := btrim(p_deger);
    v_yeni   integer;
    v_ayar   pdks.ayar;
    v_mola   jsonb;
    v_kisi   text;
begin
    -- Mola ayarları birbirine bağlıdır: iki kişi aynı anda değiştirip sırayı bozmasın
    perform 1 from pdks.ayar where anahtar = p_anahtar or (p_anahtar like 'mola\_%' and anahtar like 'mola\_%')
    order by anahtar for update;

    select * into v_ayar from pdks.ayar where anahtar = p_anahtar;
    if not found then
        raise exception 'Ayar bulunamadı.';
    end if;

    if v_metin is null or v_metin !~ '^-?[0-9]+$' then
        raise exception 'Tam sayı girilmelidir.';
    end if;
    -- numeric: integer'a sığmayan sayı da aynı Türkçe mesajı alsın
    if v_metin::numeric not between v_ayar.en_az and v_ayar.en_cok then
        raise exception 'Değer % ile % arasında olmalıdır.', v_ayar.en_az, v_ayar.en_cok;
    end if;
    v_yeni := v_metin::integer;

    if v_yeni = v_ayar.deger then
        return;   -- değişiklik yok: geçmiş ve uyarı yazılmaz
    end if;

    -- Mola sıralaması: kısa < orta < uzun süre, kısa < orta sınır
    if p_anahtar like 'mola\_%' then
        select jsonb_object_agg(anahtar, case when anahtar = p_anahtar then v_yeni else deger end)
          into v_mola
        from pdks.ayar where anahtar like 'mola\_%';
        if not ((v_mola->>'mola_kisa_dk')::int < (v_mola->>'mola_orta_dk')::int
                and (v_mola->>'mola_orta_dk')::int < (v_mola->>'mola_uzun_dk')::int) then
            raise exception 'Mola süreleri kısa, orta ve uzun sırasıyla artmalıdır.';
        end if;
        if not (v_mola->>'mola_kisa_sinir_dk')::int < (v_mola->>'mola_orta_sinir_dk')::int then
            raise exception 'Kısa mola çalışma sınırı, orta mola çalışma sınırından küçük olmalıdır.';
        end if;
    end if;

    update pdks.ayar set deger = v_yeni, guncelleyen_id = v_ben where anahtar = p_anahtar;

    if v_ayar.puantaji_etkiler then
        select ad_soyad into v_kisi from pdks.kullanici where id = v_ben;
        perform pdks.uyari_yaz('puantaj_ayari_degisti',
            'ayar_gecmisi:' || (select max(id) from pdks.ayar_gecmisi where anahtar = p_anahtar),
            format('Sistem yöneticisi %s "%s" ayarını değiştirdi: eski değer %s, yeni değer %s. Yeni değer bundan sonra hesaplanan günlere uygulanır, önceden işlenmiş günler yeniden hesaplanmaz. '
                   || 'İK''nın değişikliğin bilerek yapıldığını doğrulaması gerekiyor.',
                   v_kisi, v_ayar.ad, pdks.ayar_degeri_metni(v_ayar.deger, v_ayar.birim), pdks.ayar_degeri_metni(v_yeni, v_ayar.birim)));
    end if;
end;
$function$
;

-- ---------------------------------------------------------------------
-- 18. dosya_yukle
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pdks.dosya_yukle(p_kaynak text, p_dosya_adi text, p_veri_tarihi date, p_satirlar jsonb, p_dosya_ozeti text DEFAULT NULL::text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pdks', 'pg_temp'
AS $function$
declare
    v_kullanici  bigint;
    v_aktarim    bigint;
    v_ozet       text;
    v_satir      integer;
    v_yeni       integer;
    v_yazilan    integer;
    v_hatali     integer;
    v_deger      text;
    v_calisan    bigint;
    v_kendi      integer;
    v_tarih      date;
begin
    v_kullanici := pdks.yetki_gerekli('ik');

    -- Dosya bilgileri ---------------------------------------------------
    if p_kaynak is null or p_kaynak not in ('pdks', 'kapi', 'yemekhane', 'servis') then
        raise exception 'Dosya türü geçersiz.';
    end if;
    if nullif(btrim(p_dosya_adi), '') is null or length(p_dosya_adi) > 255 then
        raise exception 'Dosya adı boş ya da 255 karakterden uzun.';
    end if;
    if p_veri_tarihi is null then
        raise exception 'Dosyanın ait olduğu gün boş.';
    end if;
    -- T-18: ileri tarihli dosya gece işinin takvimini ileri alıyordu
    if p_veri_tarihi > pdks.bugun() then
        raise exception 'Dosyanın günü (%) bugünden ileri olamaz.', to_char(p_veri_tarihi, 'DD.MM.YYYY');
    end if;
    -- T-17: kilitli ayın verisi değişmez
    if pdks.donem_kilitli_mi(p_veri_tarihi) then
        raise exception '% kilitli bir aya ait; bu güne dosya yüklenemez.', to_char(p_veri_tarihi, 'DD.MM.YYYY');
    end if;
    if p_satirlar is null or jsonb_typeof(p_satirlar) <> 'array' or jsonb_array_length(p_satirlar) = 0 then
        raise exception 'Dosyada satır yok.';
    end if;
    v_satir := jsonb_array_length(p_satirlar);
    if v_satir > 200000 then
        raise exception 'Bir dosyada en fazla 200.000 satır olabilir (gelen: %).', v_satir;
    end if;
    if p_dosya_ozeti is not null and p_dosya_ozeti !~ '^[0-9a-f]{64}$' then
        raise exception 'Dosya doğrulanamadı. Dosya yeniden yüklenmelidir.';
    end if;

    v_ozet := coalesce(p_dosya_ozeti, md5(p_satirlar::text));
    if exists (select 1 from pdks.aktarim where kaynak = p_kaynak and dosya_ozeti = v_ozet) then
        raise exception 'Bu dosya daha önce yüklenmiş.';
    end if;

    -- Satırları geçici tabloya al; satir_no yoksa dizideki sırası kullanılır
    if to_regclass('pg_temp.dosya_satiri') is not null then
        drop table pg_temp.dosya_satiri;
    end if;
    create temp table dosya_satiri on commit drop as
    select coalesce(case when s.e ->> 'satir_no' ~ '^\d{1,9}$' then (s.e ->> 'satir_no')::integer end,
                    s.sira::integer)                        as satir_no,
           jsonb_typeof(s.e) = 'object'                     as nesne,
           upper(btrim(s.e ->> 'okuyucu'))                  as okuyucu_kod,
           upper(btrim(s.e ->> 'kart_no'))                  as kart_no,
           btrim(s.e ->> 'zaman')                           as zaman_metni,
           nullif(lower(btrim(s.e ->> 'yon')), '')          as yon,
           null::smallint                                   as okuyucu_id,
           null::timestamptz                                as okutma_zamani
    from jsonb_array_elements(p_satirlar) with ordinality as s(e, sira);

    select min(satir_no) into v_hatali from dosya_satiri where not nesne;
    if v_hatali is not null then
        raise exception '%. satır okunamadı.', v_hatali;
    end if;

    -- Okuyucu: tanımlı ve bu kaynağa ait mi? (kod büyük/küçük harf duyarsız)
    update dosya_satiri d
    set okuyucu_id = r.id
    from pdks.okuyucu r
    where upper(r.kod) = d.okuyucu_kod and r.sistem = p_kaynak;

    select satir_no, okuyucu_kod into v_hatali, v_deger
    from dosya_satiri where okuyucu_id is null order by satir_no limit 1;
    if v_hatali is not null then
        -- T-21: girdi mesajda kısaltılır
        raise exception 'Okuyucu tanımlı değil ya da bu kaynağa ait değil: % (%. satır)',
            coalesce(case when length(v_deger) > 40 then left(v_deger, 40) || '…' else v_deger end, '(boş)'), v_hatali;
    end if;

    select min(satir_no) into v_hatali from dosya_satiri
    where kart_no is null or kart_no !~ '^[A-Z0-9-]{1,32}$';
    if v_hatali is not null then
        raise exception '%. satırda kart numarası boş ya da geçersiz.', v_hatali;
    end if;

    select min(satir_no) into v_hatali from dosya_satiri
    where yon is not null and yon not in ('giris', 'cikis');
    if v_hatali is not null then
        raise exception '%. satırda yön "giris", "cikis" ya da boş olmalı.', v_hatali;
    end if;

    -- Zaman saat dilimiyle gelmeli: dilimsiz zaman sunucunun saat dilimine
    -- göre yorumlanır, Vercel / Supabase UTC'de olduğu için 3 saat kayar.
    select min(satir_no) into v_hatali from dosya_satiri
    where zaman_metni is null
       or zaman_metni !~ '^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}(:?\d{2})?)$';
    if v_hatali is not null then
        raise exception '%. satırda zaman bilgisi geçersiz.', v_hatali;
    end if;

    begin
        update dosya_satiri set okutma_zamani = zaman_metni::timestamptz
        where zaman_metni is not null;
    exception when invalid_datetime_format or datetime_field_overflow then
        raise exception 'Satırlardan birinde zaman okunamadı (ör. 31.02 gibi olmayan bir tarih).';
    end;

    -- T-17: satırlar dosyanın gününe ya da ertesi güne düşmeli (gece vardiyasının çıkışı ertesi sabah);
    -- yanlış günün dosyası o günü "hiç kayıt yok" yapıyordu. T-18: ileri tarihli satır da kabul edilmez.
    -- Önceki dosyada zaten gelmiş okutmanın tekrarı (çakışan dışa aktarım) yazılmadan atlandığı için
    -- günü yanıltmaz; o satır bu kurala takılmaz.
    select d.satir_no, (d.okutma_zamani at time zone 'Europe/Istanbul')::date into v_hatali, v_tarih
    from dosya_satiri d
    where (d.okutma_zamani at time zone 'Europe/Istanbul')::date not in (p_veri_tarihi, p_veri_tarihi + 1)
      and not exists (select 1 from pdks.ham_okutma h
                      where p_kaynak = 'pdks'
                        and (h.okuyucu_id, h.kart_no, h.okutma_zamani) = (d.okuyucu_id, d.kart_no, d.okutma_zamani))
      and not exists (select 1 from pdks.kanit_kaydi k
                      where p_kaynak <> 'pdks'
                        and (k.okuyucu_id, k.kart_no, k.okutma_zamani) = (d.okuyucu_id, d.kart_no, d.okutma_zamani))
    order by d.satir_no limit 1;
    if v_hatali is not null then
        raise exception '%. satırın tarihi (%) dosyanın günü (%) ya da ertesi gün değil. Doğru dosyayı ve günü seçin.',
            v_hatali, to_char(v_tarih, 'DD.MM.YYYY'), to_char(p_veri_tarihi, 'DD.MM.YYYY');
    end if;
    select satir_no, (okutma_zamani at time zone 'Europe/Istanbul')::date into v_hatali, v_tarih
    from dosya_satiri
    where (okutma_zamani at time zone 'Europe/Istanbul')::date > pdks.bugun()
    order by satir_no limit 1;
    if v_hatali is not null then
        raise exception '%. satırın tarihi (%) bugünden ileri.', v_hatali, to_char(v_tarih, 'DD.MM.YYYY');
    end if;

    -- Yazılacak okutmalar: dosya içi tekrarlar bir kez, daha önce gelmişler hiç
    if p_kaynak = 'pdks' then
        select count(*) into v_yeni
        from (select distinct okuyucu_id, kart_no, okutma_zamani from dosya_satiri) t
        where not exists (select 1 from pdks.ham_okutma h
                          where (h.okuyucu_id, h.kart_no, h.okutma_zamani) = (t.okuyucu_id, t.kart_no, t.okutma_zamani));
    else
        select count(*) into v_yeni
        from (select distinct okuyucu_id, kart_no, okutma_zamani from dosya_satiri) t
        where not exists (select 1 from pdks.kanit_kaydi k
                          where (k.okuyucu_id, k.kart_no, k.okutma_zamani) = (t.okuyucu_id, t.kart_no, t.okutma_zamani));
    end if;

    -- Yaz ------------------------------------------------------------------
    begin
        insert into pdks.aktarim (kaynak, dosya_adi, dosya_ozeti, veri_tarihi, satir_sayisi, yukleyen_id)
        values (p_kaynak, btrim(p_dosya_adi), v_ozet, p_veri_tarihi, v_yeni, v_kullanici)
        returning id into v_aktarim;
    exception when unique_violation then
        raise exception 'Bu dosya daha önce yüklenmiş.';
    end;

    -- Aynı okutma dosyada birden fazla geçerse ilk satırdaki yön alınır
    if p_kaynak = 'pdks' then
        insert into pdks.ham_okutma (aktarim_id, okuyucu_id, kart_no, okutma_zamani, yon)
        select distinct on (okuyucu_id, kart_no, okutma_zamani)
               v_aktarim, okuyucu_id, kart_no, okutma_zamani, yon
        from dosya_satiri
        order by okuyucu_id, kart_no, okutma_zamani, satir_no
        on conflict (okuyucu_id, kart_no, okutma_zamani) do nothing;
    else
        insert into pdks.kanit_kaydi (aktarim_id, okuyucu_id, kaynak, kart_no, okutma_zamani, yon)
        select distinct on (okuyucu_id, kart_no, okutma_zamani)
               v_aktarim, okuyucu_id, p_kaynak, kart_no, okutma_zamani, yon
        from dosya_satiri
        order by okuyucu_id, kart_no, okutma_zamani, satir_no
        on conflict (okuyucu_id, kart_no, okutma_zamani) do nothing;
    end if;
    get diagnostics v_yazilan = row_count;

    -- Sayım ile yazılan farklıysa aynı anda başka bir aktarım olmuştur;
    -- aktarim satırı silinemediği için her şey geri alınır.
    if v_yazilan <> v_yeni then
        raise exception 'Aynı anda başka bir aktarım yapıldı; lütfen dosyayı yeniden yükleyin.';
    end if;

    -- T-13: yazılan okutmalar arasında yükleyenin kendi kartı varsa (asıl kartı ya da okutma anında
    -- zimmetli geçici kartı) dosya reddedilmez; dosya başına bir uyarı yazılır. Önce kendi kart
    -- numaralarıyla süzülür ki büyük dosyada okutma_sahibi her satır için çalışmasın.
    v_calisan := pdks.kullanici_calisani(v_kullanici);
    select count(*) into v_kendi
    from (select kart_no, okutma_zamani from pdks.ham_okutma where aktarim_id = v_aktarim
          union all
          select kart_no, okutma_zamani from pdks.kanit_kaydi where aktarim_id = v_aktarim) o
    where o.kart_no in (select k.kart_no from pdks.kart k where k.calisan_id = v_calisan
                        union
                        select g.kart_no from pdks.gecici_kart g
                        join pdks.gecici_kart_zimmet z on z.gecici_kart_id = g.id
                        where z.calisan_id = v_calisan)
      and pdks.okutma_sahibi(o.kart_no, o.okutma_zamani) = v_calisan;
    if v_kendi > 0 then
        perform pdks.uyari_yaz('kendi_okutmasi_yuklendi', 'aktarim:' || v_aktarim,
            format('%s (%s), %s günü için yüklediği %s dosyasında kendi kartına ait %s okutma var. Kimse kendi kaydını işleyemez: '
                   || 'başka bir İK kullanıcısının bu okutmaları kontrol etmesi gerekiyor.',
                   (select ad || ' ' || soyad from pdks.calisan where id = v_calisan),
                   (select sicil_no from pdks.calisan where id = v_calisan),
                   to_char(p_veri_tarihi, 'DD.MM.YYYY'), btrim(p_dosya_adi), v_kendi),
            v_calisan);
    end if;

    drop table pg_temp.dosya_satiri;
    return v_aktarim;
end;
$function$
;

-- ---------------------------------------------------------------------
-- 19. isten_cikis_gir
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pdks.isten_cikis_gir(p_calisan_id bigint, p_cikis_tarihi date, p_aciklama text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pdks', 'pg_temp'
AS $function$
declare
    v_ben      bigint := pdks.yetki_gerekli('ik');
    v_bugun    date := (now() at time zone 'Europe/Istanbul')::date;
    v_c        pdks.calisan;
    v_gerekce  text;
    v_gun      record;
    v_zimmet   record;
    v_okutma   timestamptz;
    v_n        integer;
    v_ozet     jsonb := '{}'::jsonb;
    -- T-67: çıkıştan sonra kilitli aya düşen kayıtlar değişmez; sayılır ve İK'ya bildirilir
    v_kilitli_gun  integer := 0;
    v_kilitli_plan integer;
    v_kilitli_izin integer;
    v_kilitli_ay   text;
    v_uyari        text;
begin
    select * into v_c from pdks.calisan where id = p_calisan_id for update;
    if not found then
        raise exception 'Çalışan bulunamadı.';
    end if;
    if pdks.kullanici_calisani(v_ben) = p_calisan_id then
        raise exception 'Görevler ayrılığı: kimse kendi kaydında işlem yapamaz (calisan.isten_cikis).';
    end if;
    if v_c.isten_cikis_tarihi is not null or not v_c.aktif then
        raise exception 'Bu çalışanın işten çıkışı zaten girilmiş.';
    end if;
    if p_cikis_tarihi is null then
        raise exception 'Çıkış tarihi girilmeli.';
    end if;
    if p_cikis_tarihi < v_c.ise_giris_tarihi then
        raise exception 'Çıkış tarihi işe giriş tarihinden (%) önce olamaz.', to_char(v_c.ise_giris_tarihi, 'DD.MM.YYYY');
    end if;
    if p_cikis_tarihi > v_bugun then
        raise exception 'Çıkış tarihi ileri olamaz; son çalışma günü ya da sonrasında girin.';
    end if;

    -- Açık geçici kart zimmeti: önce kart iade alınmalı
    select gk.kart_no, z.verilis_zamani into v_zimmet
    from pdks.gecici_kart_zimmet z join pdks.gecici_kart gk on gk.id = z.gecici_kart_id
    where z.calisan_id = p_calisan_id and z.iade_zamani is null
    limit 1;
    if found then
        raise exception 'Çalışanda iade edilmemiş geçici kart var (%, % tarihinde verildi); önce iade alın.',
            v_zimmet.kart_no, to_char(v_zimmet.verilis_zamani at time zone 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI');
    end if;

    -- Çıkıştan sonra okutması olan gün varsa çıkış tarihi yanlıştır
    select g.is_gunu into v_gun
    from pdks.gun_kaydi g
    where g.calisan_id = p_calisan_id and g.is_gunu > p_cikis_tarihi
      and (g.giris_zamani is not null or g.cikis_zamani is not null)
    order by g.is_gunu
    limit 1;
    if found then
        raise exception 'Çıkış tarihinden sonra çalışılmış gün var (%); çıkış tarihini kontrol edin.',
            to_char(v_gun.is_gunu, 'DD.MM.YYYY');
    end if;

    -- İşlenmemiş ya da plansız günün okutması (ham kayıt)
    v_okutma := pdks.cikistan_sonraki_okutma(p_calisan_id, p_cikis_tarihi);
    if v_okutma is not null then
        raise exception 'Çıkış tarihinden sonra kart okutması var (%); çıkış tarihi kontrol edilmelidir.',
            to_char(v_okutma at time zone 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI');
    end if;

    v_gerekce := 'İşten çıkış (' || to_char(p_cikis_tarihi, 'DD.MM.YYYY') || ')'
                 || coalesce(': ' || nullif(trim(p_aciklama), ''), '');

    -- Çalışan kaydı
    update pdks.calisan set isten_cikis_tarihi = p_cikis_tarihi, aktif = false where id = p_calisan_id;

    -- Kartlar (okutma sahibi kart iptalinden etkilenmez; son günün okutmaları yine çalışana yazılır)
    update pdks.kart set durum = 'iptal', iptal_nedeni = 'isten_cikis', iptal_zamani = now(), iptal_eden_id = v_ben
    where calisan_id = p_calisan_id and durum = 'aktif';
    get diagnostics v_n = row_count;
    v_ozet := v_ozet || jsonb_build_object('iptal_edilen_kart', v_n);

    -- Çıkıştan sonra işlenmiş günler (çıkış geç girildiyse): "vardiya yok" olur, açık soruları kapanır
    v_n := 0;
    for v_gun in
        select g.id, g.is_gunu from pdks.gun_kaydi g
        where g.calisan_id = p_calisan_id and g.is_gunu > p_cikis_tarihi and g.durum <> 'vardiya_yok'
        order by g.is_gunu
    loop
        -- T-32: amirin cevabına (cevaplayan, cevap, açıklama) dokunulmaz; kapatan ve nedeni ayrı yazılır.
        -- Nedende yalnızca tarih var: İK'nın açıklaması (ör. istifa) amirin okuyamadığı düzeltme gerekçesinde.
        update pdks.amir_sorusu
        set durum = 'kapandi', kapatan_id = v_ben, kapanis_zamani = now(), onceki_durum = durum,
            kapanis_nedeni = 'İşten çıkış (' || to_char(p_cikis_tarihi, 'DD.MM.YYYY') || ')'
        where gun_kaydi_id = v_gun.id and durum in ('acik', 'eskale', 'ik_karari_bekliyor');
        perform pdks.duzeltme_uygula(v_gun.id, 'durum', 'vardiya_yok', v_gerekce, 'ik', v_ben);
        v_n := v_n + 1;
        -- Kilitli günün kendisi değişmez; düzeltme sonraki aya fark satırı olur
        if pdks.donem_kilitli_mi(v_gun.is_gunu) then
            v_kilitli_gun := v_kilitli_gun + 1;
        end if;
    end loop;
    v_ozet := v_ozet || jsonb_build_object('vardiya_yok_yapilan_gun', v_n);

    -- Çıkıştan sonraki vardiya planları (T-67: kilitli ayınki kalır; kilitli ay kaydı değişmez)
    select count(*) into v_kilitli_plan
    from pdks.vardiya_plani
    where calisan_id = p_calisan_id and tarih > p_cikis_tarihi and pdks.donem_kilitli_mi(tarih);
    delete from pdks.vardiya_plani
    where calisan_id = p_calisan_id and tarih > p_cikis_tarihi and not pdks.donem_kilitli_mi(tarih);
    get diagnostics v_n = row_count;
    v_ozet := v_ozet || jsonb_build_object('silinen_plan', v_n);

    -- Tamamı çıkıştan sonraya düşen izinler (çıkış gününü kapsayan izin olduğu gibi kalır).
    -- T-67: kilitli ayda başlayan izin kalır (kilitli puantaja girmiştir)
    select count(*) into v_kilitli_izin
    from pdks.izin
    where calisan_id = p_calisan_id and baslangic > p_cikis_tarihi and iptal_zamani is null
      and pdks.donem_kilitli_mi(baslangic);
    update pdks.izin set iptal_zamani = now(), iptal_eden_id = v_ben, iptal_nedeni = v_gerekce
    where calisan_id = p_calisan_id and baslangic > p_cikis_tarihi and iptal_zamani is null
      and not pdks.donem_kilitli_mi(baslangic);
    get diagnostics v_n = row_count;
    v_ozet := v_ozet || jsonb_build_object('iptal_edilen_izin', v_n);

    -- T-69: çıkıştan sonraki günlerin açık itirazları kapanır (o gün artık çalışma tarihi dışında)
    update pdks.itiraz i
    set durum = 'red', karar_veren_id = v_ben, karar_zamani = now(),
        karar_aciklama = v_gerekce || ': gün çalışma tarihleri dışında kaldı; itiraz kapatıldı.'
    from pdks.gun_kaydi g
    where g.id = i.gun_kaydi_id and g.calisan_id = p_calisan_id and g.is_gunu > p_cikis_tarihi
      and i.durum in ('acik', 'inceleniyor');
    get diagnostics v_n = row_count;
    v_ozet := v_ozet || jsonb_build_object('kapatilan_itiraz', v_n);

    -- Onay bekleyen fazla mesai talepleri (çıkıştan sonraki günler; kilitli ayda bekleyen talep
    -- kalmaz, kilit kapatır: T-63)
    update pdks.fazla_mesai_plani
    set durum = 'iptal', karar_veren_id = v_ben, karar_aciklama = v_gerekce
    where calisan_id = p_calisan_id and is_gunu > p_cikis_tarihi and durum = 'talep'
      and not pdks.donem_kilitli_mi(is_gunu);
    get diagnostics v_n = row_count;
    v_ozet := v_ozet || jsonb_build_object('iptal_edilen_fm_talebi', v_n);

    -- Bağlı kullanıcı hesabı
    update pdks.kullanici set aktif = false where calisan_id = p_calisan_id and aktif;
    get diagnostics v_n = row_count;
    v_ozet := v_ozet || jsonb_build_object('pasif_yapilan_hesap', v_n);

    -- T-67: çıkış kilitli aya düştüyse İK'ya bildirilir (sonuçta ve kalıcı uyarı olarak)
    v_ozet := v_ozet || jsonb_build_object('kilitli_ayda_kalan_plan', v_kilitli_plan,
                                           'kilitli_ayda_kalan_izin', v_kilitli_izin);
    if v_kilitli_gun + v_kilitli_plan + v_kilitli_izin > 0 then
        select string_agg(to_char(make_date(d.yil, d.ay, 1), 'MM/YYYY'), ', ' order by d.yil, d.ay)
          into v_kilitli_ay
        from pdks.donem d
        where d.durum = 'kilitli' and (make_date(d.yil, d.ay, 1) + interval '1 month')::date > p_cikis_tarihi + 1;
        v_uyari := format('%s %s için işten çıkış (%s) kilitli aya (%s) düşüyor; kilitli ayın kaydı değişmedi.%s%s '
                          || 'İK''nın kilitli puantajdaki izin ve çalışma günlerini gerekirse bordroda elle düzeltmesi gerekiyor.',
                          v_c.ad, v_c.soyad, to_char(p_cikis_tarihi, 'DD.MM.YYYY'), v_kilitli_ay,
                          case when v_kilitli_plan + v_kilitli_izin > 0
                               then ' Çıkıştan sonraki ' || concat_ws(' ve ',
                                        case when v_kilitli_plan > 0 then v_kilitli_plan || ' vardiya planı' end,
                                        case when v_kilitli_izin > 0 then v_kilitli_izin || ' izin kaydı' end) || ' yerinde kaldı.'
                               else '' end,
                          case when v_kilitli_gun > 0
                               then format(' %s gün kaydının düzeltmesi sonraki aya fark satırı olarak yazıldı.', v_kilitli_gun)
                               else '' end);
        v_ozet := v_ozet || jsonb_build_object('kilitli_ay_uyarisi', v_uyari);
        perform pdks.uyari_yaz('cikis_kilitli_ay', 'cikis:' || p_calisan_id, v_uyari, p_calisan_id);
    end if;

    return v_ozet;
end;
$function$
;

-- ---------------------------------------------------------------------
-- 20. kullanici_amir_gecersiz
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pdks.kullanici_amir_gecersiz()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pdks'
AS $function$
declare
    v_neden text;
    v_hedef bigint;
    v_devir jsonb;
    d       record;
begin
    if pdks.soru_alabilir_mi(new.id) then
        return new;
    end if;
    -- Devredilecek açık soruların departman başına sayısı (uyarı metni için)
    select coalesce(jsonb_object_agg(x.departman_id::text, x.n), '{}'::jsonb) into v_devir
    from (select c.departman_id, count(*) as n
          from pdks.amir_sorusu q
          join pdks.gun_kaydi g on g.id = q.gun_kaydi_id
          join pdks.calisan c on c.id = g.calisan_id
          where (q.durum = 'acik' and q.atanan_id = new.id) or (q.durum = 'eskale' and q.eskale_edilen_id = new.id)
          group by c.departman_id) x;
    perform pdks.amir_sorularini_devret(new.id);
    v_neden := case when not new.aktif then 'hesabı pasif'
                    else 'rolü ' || case new.rol when 'guvenlik' then 'güvenlik' when 'ik' then 'İK'
                                                 when 'yonetici' then 'yönetici' when 'isg' then 'İSG uzmanı'
                                                 when 'admin' then 'sistem yöneticisi' else new.rol end
               end;
    for d in
        select dp.id, dp.ad, case when dp.amir_id = new.id then 'amiri' else 'vekil amiri' end as gorev
        from pdks.departman dp
        where dp.amir_id = new.id or dp.vekil_amir_id = new.id
        order by dp.ad
    loop
        v_hedef := pdks.departman_soru_hedefi(d.id);
        perform pdks.uyari_yaz('amirsiz_departman',
            'amirsiz:' || d.id || ':' || new.id || ':' || extract(epoch from now())::bigint,
            format('%s departmanının %s %s artık soru cevaplayamıyor (%s).%s Yeni %s atanana kadar bu departmanın soruları %s açılıyor.',
                   d.ad, d.gorev, new.ad_soyad, v_neden,
                   case when coalesce((v_devir ->> d.id::text)::integer, 0) > 0
                        then format(' Bu departmandan %s açık soru devredildi.', (v_devir ->> d.id::text)::integer) else '' end,
                   case when d.gorev = 'amiri' then 'amir' else 'vekil amir' end,
                   case when v_hedef is null then 'İK''ya'
                        when pdks.kullanici_rolu(v_hedef) = 'ik' then format('İK''ya (%s)', (select ad_soyad from pdks.kullanici where id = v_hedef))
                        else coalesce(pdks.yonelme_eki((select ad_soyad from pdks.kullanici where id = v_hedef)), 'İK''ya') end));
    end loop;
    return new;
end;
$function$
;
