-- =====================================================================
-- Ay kilitlenince puantaja bağlı uyarılar kapanır
--   * Bir ay kilitlenince (pdks.ay_kilitle → pdks.donem_kilitle → donem.durum = 'kilitli') o aya ait,
--     PUANTAJA BAĞLI ve henüz görülmemiş uyarılar "görüldü" olur:
--       goruldu = true, goren_id = kilitleyen, gorulme_zamani = kilit zamanı,
--       kapanis_nedeni = 'Ay kilitlendi'.
--   * Kapanan türler (Fırat onayı, 03.12.2026):
--       fm_onay_yok, fm_plansiz_calisma, fm_gunluk_sinir_asildi, gece_calisma_siniri_asildi,
--       izin_gununde_okutma, plansiz_gun_calismasi, soru_eskale, dosya_gelmedi
--     Duruma bağlı türler (İSG belgesi, geçici kart, arıza, amirsiz departman, yıllık fazla mesai,
--     yazılı onay eksikliği, güvenlik ve denetim uyarıları) açık kalır.
--   * Uyarının ait olduğu gün olusturma_zamani'ndan DEĞİL, uyarıyı yazan fonksiyonun bıraktığı
--     tekillik_anahtari'ndan bulunur (canlıda geçmiş günler aynı gece işlendi):
--       fm:/gunluk:/gece:/gun:<gun_kaydi.id>  → gun_kaydi.is_gunu
--       havuz:<fazla_mesai_inceleme.id>        → fazla_mesai_inceleme.is_gunu
--       soru:/soru_ik:<amir_sorusu.id>         → amir_sorusu.gun_kaydi_id → gun_kaydi.is_gunu
--       <...>:YYYY-MM-DD                       → anahtardaki tarih
--   * Görevler ayrılığı: kilitleyenin kendi çalışan kaydına ait uyarı kapatılmaz (açık kalır).
--   * Kapanış dönemin kilitlendiği UPDATE'e bağlı bir trigger'dadır: ay_kilitle sonradan hata
--     verirse (ör. kodsuz gün) kapanış da geri alınır.
--   * Daha önce kilitlenmiş aylar (Ekim 2026) için kapanış bu migration'da bir kez uygulanır;
--     yalnızca görülmemiş uyarıları seçtiği için tekrar çalışırsa iz bırakmaz.
-- =====================================================================

-- 1) Kapanış nedeni (elle "görüldü" yapılan uyarıda boş kalır)
alter table pdks.uyari add column kapanis_nedeni text;
comment on column pdks.uyari.kapanis_nedeni is
    'Uyarıyı sistem kapattıysa nedeni (ör. ''Ay kilitlendi''); elle görüldü yapılanlarda boş.';

-- 2) Puantaja bağlı uyarının ait olduğu gün (kapanmayan türlerde ve çözülemeyen anahtarda null)
create function pdks.uyari_puantaj_gunu(p_tur text, p_anahtar text)
returns date
language plpgsql
stable
set search_path = pdks
as $$
declare
    v_on  text := split_part(p_anahtar, ':', 1);
    v_id  text := split_part(p_anahtar, ':', 2);
    v_gun date;
begin
    if p_tur not in ('fm_onay_yok', 'fm_plansiz_calisma', 'fm_gunluk_sinir_asildi',
                     'gece_calisma_siniri_asildi', 'izin_gununde_okutma', 'plansiz_gun_calismasi',
                     'soru_eskale', 'dosya_gelmedi')
       or p_anahtar is null then
        return null;
    end if;

    -- Anahtar bir tarihle bitiyorsa (dosya_gelmedi, plansiz_gun_calismasi, izin_gununde_okutma)
    if p_anahtar ~ ':\d{4}-\d{2}-\d{2}$' then
        return right(p_anahtar, 10)::date;
    end if;

    if v_id !~ '^\d+$' then
        return null;
    end if;

    if v_on in ('fm', 'gunluk', 'gece', 'gun') then
        select is_gunu into v_gun from pdks.gun_kaydi where id = v_id::bigint;
    elsif v_on = 'havuz' then
        select is_gunu into v_gun from pdks.fazla_mesai_inceleme where id = v_id::bigint;
    elsif v_on in ('soru', 'soru_ik') then
        select g.is_gunu into v_gun
        from pdks.amir_sorusu s join pdks.gun_kaydi g on g.id = s.gun_kaydi_id
        where s.id = v_id::bigint;
    end if;
    return v_gun;
end;
$$;

-- 3) Kilitli bir dönemin puantaja bağlı, görülmemiş uyarılarını kapatır; kapanan sayıyı döner
create function pdks.ay_uyarilarini_kapat(p_donem_id bigint)
returns integer
language plpgsql
set search_path = pdks
as $$
declare
    v_n integer;
begin
    update pdks.uyari u
    set goruldu = true,
        goren_id = d.kilitleyen_id,
        gorulme_zamani = d.kilit_zamani,
        kapanis_nedeni = 'Ay kilitlendi'
    from pdks.donem d
    where d.id = p_donem_id
      and d.durum = 'kilitli'
      and not u.goruldu
      and pdks.uyari_puantaj_gunu(u.tur, u.tekillik_anahtari)
          between make_date(d.yil, d.ay, 1) and (make_date(d.yil, d.ay, 1) + interval '1 month - 1 day')::date
      -- Görevler ayrılığı: kilitleyen kendi kaydındaki uyarıyı kapatmaz
      and (u.calisan_id is null or d.kilitleyen_id is null
           or pdks.kullanici_calisani(d.kilitleyen_id) is distinct from u.calisan_id);
    get diagnostics v_n = row_count;
    return v_n;
end;
$$;

-- 4) Dönem kilitlenince (aynı işlemde) kapanış
create function pdks.donem_kilit_uyari_kapanisi()
returns trigger
language plpgsql
set search_path = pdks
as $$
begin
    perform pdks.ay_uyarilarini_kapat(new.id);
    return null;
end;
$$;

create trigger donem_kilit_uyari_kapanisi
    after update of durum on pdks.donem
    for each row
    when (old.durum = 'acik' and new.durum = 'kilitli')
    execute function pdks.donem_kilit_uyari_kapanisi();

-- Yalnızca içeriden çağrılır (trigger ve migration)
revoke execute on function pdks.uyari_puantaj_gunu(text, text) from public, anon, authenticated;
revoke execute on function pdks.ay_uyarilarini_kapat(bigint) from public, anon, authenticated;
revoke execute on function pdks.donem_kilit_uyari_kapanisi() from public, anon, authenticated;

-- 5) Zaten kilitli aylar (ör. Ekim 2026): bir kez uygula (tekrar çalışırsa 0 satır)
select pdks.ay_uyarilarini_kapat(id) from pdks.donem where durum = 'kilitli' order by id;
