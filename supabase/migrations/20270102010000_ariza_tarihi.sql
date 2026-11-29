-- =====================================================================
-- Arıza kaydında tarih denetimi (T-55)
--
-- Sorun: ariza_gir ileri tarihli arızayı kabul ediyordu (ör. 2027'de başlayan arıza).
-- Bitişi başlangıçtan önce girilen arıza da tablonun CHECK kısıtına takılıp
-- ekrana ham İngilizce hata dönüyordu.
--
-- Çözüm (ariza_gir, imza değişmez; ekran aynı çağrıyı yapar):
--   1. Başlangıç günü bugünden (İstanbul) ileri olamaz.
--   2. Bitiş girildiyse başlangıçtan sonra olmalı; Türkçe mesaj.
--   3. Bitiş günü de bugünden ileri olamaz: bitişi bilinmeyen arıza bitişsiz girilir.
--
-- Kapsam dışı (bilinen sınırlılık olarak kalır): bitişsiz arızanın en uzun süresi
-- ve reddedilen şüpheye bağlı düzeltmelerin ayrıca gösterilmesi.
-- Kalıcı test: supabase/tests/ariza_tarihi_testi.sql
-- =====================================================================

create or replace function pdks.ariza_gir(p_okuyucu_id smallint, p_baslangic timestamptz, p_bitis timestamptz default null,
                                          p_aciklama text default null)
returns bigint
language plpgsql
security definer
set search_path = pdks, pg_temp
as $$
declare
    v_ben  bigint := pdks.yetki_gerekli('ik');
    v_id   bigint;
begin
    if p_baslangic is null then
        raise exception 'Arızanın başlangıç zamanı girilmelidir.';
    end if;
    if (p_baslangic at time zone 'Europe/Istanbul')::date > pdks.bugun() then
        raise exception 'Arızanın başlangıcı bugünden ileri bir tarih olamaz (girilen: %).',
            to_char(p_baslangic at time zone 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI');
    end if;
    if p_bitis is not null and p_bitis <= p_baslangic then
        raise exception 'Arızanın bitişi başlangıcından sonra olmalıdır.';
    end if;
    if p_bitis is not null and (p_bitis at time zone 'Europe/Istanbul')::date > pdks.bugun() then
        raise exception 'Arızanın bitişi bugünden ileri bir tarih olamaz; bitişi bilinmiyorsa boş bırakılır.';
    end if;

    insert into pdks.ariza (okuyucu_id, baslangic, bitis, kaynak, durum, aciklama, giren_id)
    values (p_okuyucu_id, p_baslangic, p_bitis, 'manuel', 'onaylandi', p_aciklama, v_ben)
    returning id into v_id;
    return v_id;
end;
$$;

comment on function pdks.ariza_gir(smallint, timestamptz, timestamptz, text) is
    'İK arıza girer. Başlangıç ve bitiş bugünden (İstanbul) ileri olamaz, bitiş başlangıçtan sonra olmalı (T-55).';
