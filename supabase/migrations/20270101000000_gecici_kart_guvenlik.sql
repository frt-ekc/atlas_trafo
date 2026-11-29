-- =====================================================================
-- Geçici kart işlemlerini yalnızca güvenlik yapar
--
--   Sorun: gecici_kart_ver, gecici_kart_iade_al ve gecici_kart_durum güvenliğe ve İK'ya açıktı.
--   Kartı kapıda veren, iade alan ve kayıp bildirimini alan güvenliktir; İK'nın aynı işlemi
--   yapabilmesi zimmetin kimde olduğunu bulanıklaştırıyordu.
--
--   Çözüm: üç fonksiyonda yetki_gerekli('guvenlik', 'ik') → yetki_gerekli('guvenlik').
--   Fonksiyonların geri kalanı yerel veritabanındaki son hâlden (pg_get_functiondef) alındı;
--   tek fark yetki satırıdır. search_path = pdks, pg_temp korunur (T-03).
--   İK ve yönetici kartları ve zimmetleri görmeye devam eder (RLS okuma politikaları değişmez).
-- =====================================================================

CREATE OR REPLACE FUNCTION pdks.gecici_kart_ver(p_gecici_kart_id bigint, p_calisan_id bigint, p_aciklama text DEFAULT NULL::text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pdks', 'pg_temp'
AS $function$
declare
    v_ben    bigint := pdks.yetki_gerekli('guvenlik');
    v_c      pdks.calisan;
    v_acik   record;
    v_id     bigint;
begin
    if not exists (select 1 from pdks.gecici_kart where id = p_gecici_kart_id) then
        raise exception 'Geçici kart bulunamadı.';
    end if;
    select * into v_c from pdks.calisan where id = p_calisan_id;
    if not found then
        raise exception 'Çalışan bulunamadı.';
    end if;
    if v_c.isten_cikis_tarihi is not null and v_c.isten_cikis_tarihi < pdks.bugun() then
        raise exception 'Çalışan işten ayrılmış (son çalışma günü %); geçici kart verilemez.',
            to_char(v_c.isten_cikis_tarihi, 'DD.MM.YYYY');
    end if;
    if v_c.ise_giris_tarihi > pdks.bugun() then
        raise exception 'Çalışan henüz işe başlamadı (işe giriş %); geçici kart verilemez.',
            to_char(v_c.ise_giris_tarihi, 'DD.MM.YYYY');
    end if;
    select gk.kart_no, z.verilis_zamani into v_acik
    from pdks.gecici_kart_zimmet z join pdks.gecici_kart gk on gk.id = z.gecici_kart_id
    where z.calisan_id = p_calisan_id and z.iade_zamani is null
    order by z.verilis_zamani desc limit 1;
    if found then
        raise exception 'Bu çalışanda zaten açık bir geçici kart var (%, % verildi); önce iade alın.',
            v_acik.kart_no, to_char(v_acik.verilis_zamani at time zone 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI');
    end if;
    insert into pdks.gecici_kart_zimmet (gecici_kart_id, calisan_id, verilis_zamani, veren_id, aciklama)
    values (p_gecici_kart_id, p_calisan_id, clock_timestamp(), v_ben, p_aciklama)
    returning id into v_id;
    return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION pdks.gecici_kart_iade_al(p_zimmet_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pdks', 'pg_temp'
AS $function$
declare
    v_ben  bigint := pdks.yetki_gerekli('guvenlik');
begin
    update pdks.gecici_kart_zimmet set iade_zamani = clock_timestamp(), iade_alan_id = v_ben
    where id = p_zimmet_id and iade_zamani is null;
    if not found then
        raise exception 'Açık zimmet bulunamadı.';
    end if;
end;
$function$
;

CREATE OR REPLACE FUNCTION pdks.gecici_kart_durum(p_gecici_kart_id bigint, p_durum text, p_gerekce text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pdks', 'pg_temp'
AS $function$
declare
    v_ben    bigint := pdks.yetki_gerekli('guvenlik');
    v_kart   pdks.gecici_kart;
begin
    if p_durum is null or p_durum not in ('kayip', 'iptal', 'aktif') then
        raise exception 'Durum seçilmeli: kayıp, iptal ya da aktif (kayıp kart bulunduysa).';
    end if;
    if p_gerekce is null or length(btrim(p_gerekce)) < 5 then
        raise exception 'Durum değişikliğinin gerekçesi yazılmalı (en az 5 karakter).';
    end if;
    select * into v_kart from pdks.gecici_kart where id = p_gecici_kart_id for update;
    if not found then
        raise exception 'Geçici kart bulunamadı.';
    end if;
    if v_kart.durum = 'iptal' then
        raise exception '% iptal edilmiş; durumu değiştirilemez.', v_kart.kart_no;
    end if;
    if v_kart.durum = p_durum then
        raise exception '% zaten bu durumda.', v_kart.kart_no;
    end if;
    if p_durum = 'aktif' and v_kart.durum <> 'kayip' then
        raise exception 'Yalnızca kayıp kart yeniden aktif yapılabilir (bulundu).';
    end if;

    -- Kart kaybolduysa ya da iptal edildiyse üzerindeki açık zimmet kapanır
    if p_durum in ('kayip', 'iptal') then
        update pdks.gecici_kart_zimmet
        set iade_zamani = clock_timestamp(), iade_alan_id = v_ben,
            aciklama = concat_ws(' · ', nullif(btrim(aciklama), ''),
                                 case p_durum when 'kayip' then 'Kart kayıp bildirildi' else 'Kart iptal edildi' end
                                 || ': ' || btrim(p_gerekce))
        where gecici_kart_id = p_gecici_kart_id and iade_zamani is null;
    end if;

    update pdks.gecici_kart
    set durum = p_durum, durum_nedeni = btrim(p_gerekce), durum_degistiren_id = v_ben, durum_zamani = now()
    where id = p_gecici_kart_id;
end;
$function$
;

