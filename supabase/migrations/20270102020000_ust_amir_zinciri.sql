-- =====================================================================
-- Üst amir zinciri denetimi (T-73)
--
-- Sorun: kullanici_guncelle yalnızca "kendisi kendisinin üst amiri olamaz" diye bakıyordu.
--   * Döngü kabul ediliyordu: A'nın üst amiri B, B'nin üst amiri A.
--   * Amir olmayan biri (ör. güvenlik) üst amir yapılabiliyordu.
-- Cevapsız soru üst amire giderken döngüde ya da soru alamayan kişide kalıyordu.
--
-- Çözüm: kullanici tablosunda BEFORE INSERT / UPDATE OF ust_amir_id trigger'ı.
-- Kural tabloda olduğu için hangi yoldan yazılırsa yazılsın (ekran, RPC, seed) çalışır.
--   1. Kullanıcı kendisinin üst amiri olamaz.
--   2. Üst amirin rolü 'amir' ya da 'yonetici' olmalı. Güvenlik, İSG, İK ve admin üst amir olamaz.
--      Yönetici soru alamaz (soru_alabilir_mi); onun altındaki cevapsız soru İK'ya gider, askıda kalmaz.
--   3. Zincirde döngü olamaz: yeni üst amirden yukarı çıkılırken kullanıcının kendisine varılmamalı.
--
-- Kapsam dışı: üst amiri kaldırmak (kullanici_guncelle'nin imzası değişmesin diye ayrı iş).
-- Mevcut veri trigger'dan etkilenmez; test, örnek verinin kurala uyduğunu da denetler.
-- Kalıcı test: supabase/tests/ust_amir_zinciri_testi.sql
-- =====================================================================

create function pdks.ust_amir_kontrol()
returns trigger
language plpgsql
set search_path = pdks, pg_temp
as $$
declare
    v_rol    text;
    v_ad     text;
    v_dongu  boolean;
begin
    if new.ust_amir_id is null then
        return new;
    end if;

    if new.ust_amir_id = new.id then
        raise exception 'Kullanıcı kendisinin üst amiri olamaz.';
    end if;

    select rol, ad_soyad into v_rol, v_ad from pdks.kullanici where id = new.ust_amir_id;
    if v_rol is null or v_rol not in ('amir', 'yonetici') then
        raise exception 'Üst amir olarak yalnızca amir ya da yönetici rolündeki bir kullanıcı seçilebilir (seçilen: %, rolü: %).',
            coalesce(v_ad, '?'), coalesce(v_rol, '?');
    end if;

    -- Yeni üst amirden başlayıp yukarı çık; kullanıcının kendisine varılırsa döngü var.
    -- Var olan bir döngüde sonsuza gitmemek için zincir en çok 50 adım izlenir.
    with recursive zincir(id, adim) as (
        select k.ust_amir_id, 1 from pdks.kullanici k where k.id = new.ust_amir_id
        union all
        select k.ust_amir_id, z.adim + 1
        from zincir z join pdks.kullanici k on k.id = z.id
        where z.adim < 50
    )
    select exists (select 1 from zincir where id = new.id) into v_dongu;

    if v_dongu then
        raise exception 'Üst amir zincirinde döngü oluşur: % zaten bu kullanıcının altında.', coalesce(v_ad, '?');
    end if;

    return new;
end;
$$;

comment on function pdks.ust_amir_kontrol() is
    'Üst amir kuralları: kendisi olamaz, rolü amir ya da yönetici olmalı, zincirde döngü olamaz (T-73).';

revoke execute on function pdks.ust_amir_kontrol() from public, anon;

create trigger kullanici_ust_amir_kontrol
    before insert or update of ust_amir_id on pdks.kullanici
    for each row execute function pdks.ust_amir_kontrol();
