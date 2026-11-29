-- =====================================================================
-- Gece işi hata mesajı (T-25)
--
-- Sorun: Gece işi bir adımda hata verince o günün hiçbir değişikliği kalmaz (bilinçli; yarım puantaj
-- oluşmasın). Ama hata kaydı yalnızca ham İngilizce kısıt mesajıydı; hangi adımda ve hangi çalışanda
-- takıldığı yazmıyordu. Örnek: soru atanacak amir ya da aktif İK yokken
--   null value in column "atanan_id" of relation "amir_sorusu" violates not-null constraint
--
-- Çözüm (davranış aynı: gün yine bütün olarak işlenir ya da hiç işlenmez):
--   1. gece_isi_calistir: her adımın adı tutulur; hata mesajı "Gece işi "<adım>" adımında durdu: <hata>".
--      Teknik bağlam (hangi fonksiyon, hangi satır) gece_isi.ozet'te hata_adimi / hata_baglami olarak saklanır.
--      Fonksiyonun geri kalanı 20261231120000_dosya_tarihi.sql'deki son hâliyle aynı.
--   2. amir_sorusu: atanacak kimse yoksa (amir, vekil, üst amir ve aktif İK yok) NOT NULL kısıtına
--      takılmadan önce çalışanın sicili, adı ve günüyle Türkçe hata verilir.
--      Trigger adı "z" ile başlar: yönlendirme ve görevler ayrılığı trigger'larından sonra çalışır.
--
-- Kalıcı test: supabase/tests/gece_isi_hata_mesaji_testi.sql
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Gece işi: adım adı
-- ---------------------------------------------------------------------
create or replace function pdks.gece_isi_calistir(p_gun date)
returns bigint
language plpgsql
security definer
set search_path = pdks, pg_temp
as $$
declare
    v_id    bigint;
    v_ozet  jsonb;
    v_adim  text;
    v_baglam text;
begin
    -- Dün her zaman işlenebilir; bugün ancak PDKS dosyası yüklendiyse (ör. demo verisi).
    -- T-18: bugünden ileri bir gün hiçbir zaman (ileri tarihli dosya takvimi ileri alıyordu; eskale
    -- o günü "bugün" sayıp soruları süresinden önce taşıyordu). Eksik veriyle yarım iş yapılmasını
    -- pdks_verisi_tam_mi() önler.
    if p_gun is null or p_gun > pdks.bugun()
       or p_gun > greatest(pdks.bugun() - 1,
                           (select max(veri_tarihi) from pdks.aktarim where kaynak = 'pdks')) then
        raise exception 'Bu gün için henüz veri yok: %', p_gun;
    end if;

    -- Aynı anda iki gece işi çalışmasın
    perform pg_advisory_xact_lock(hashtext('pdks.gece_isi'));

    insert into pdks.gece_isi (islenen_gun) values (p_gun) returning id into v_id;

    begin
        v_adim := 'mükerrer ve geçersiz okutma işaretleme';
        v_ozet := jsonb_build_object('isaret',    pdks.gece_isi_isaretle(p_gun, v_id));
        v_adim := 'gün kayıtlarının açılması';
        v_ozet := v_ozet || jsonb_build_object('gun_kaydi', pdks.gece_isi_gun_kayitlari(p_gun, v_id));
        v_adim := 'plansız gün çalışmaları';
        v_ozet := v_ozet || jsonb_build_object('plansiz',   pdks.gece_isi_plansiz(p_gun, v_id));
        v_adim := 'okuyucu arızası şüphesi';
        v_ozet := v_ozet || jsonb_build_object('ariza',     pdks.gece_isi_ariza_suphesi(p_gun));
        v_adim := 'kanıtla düzeltme';
        v_ozet := v_ozet || jsonb_build_object('duzeltme',  pdks.gece_isi_kanitla_duzelt(p_gun));
        v_adim := 'amir sorularının açılması';
        v_ozet := v_ozet || jsonb_build_object('soru',      pdks.gece_isi_sorular(p_gun));
        v_adim := 'süresi geçen soruların iletilmesi';
        v_ozet := v_ozet || jsonb_build_object('eskale',    pdks.gece_isi_eskale(p_gun));
        v_adim := 'dakika hesabı';
        v_ozet := v_ozet || jsonb_build_object('hesap',     pdks.gece_isi_hesapla());
        v_adim := 'uyarılar';
        v_ozet := v_ozet || jsonb_build_object('uyari',     pdks.gece_isi_uyarilar(p_gun));

        update pdks.gece_isi set durum = 'basarili', bitis = clock_timestamp(), ozet = v_ozet where id = v_id;
    exception when others then
        -- Bu bloktaki tüm değişiklikler geri alınır; yalnızca hata kaydı kalır.
        -- T-25: mesaj hangi adımda takıldığını söyler; ham hata ve teknik bağlam ayrıca tutulur.
        get stacked diagnostics v_baglam = pg_exception_context;
        update pdks.gece_isi
        set durum = 'hatali', bitis = clock_timestamp(),
            hata_mesaji = format('Gece işi "%s" adımında durdu: %s', v_adim, sqlerrm),
            ozet = jsonb_build_object('hata_adimi', v_adim, 'hata_baglami', left(v_baglam, 1000))
        where id = v_id;
    end;
    return v_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Atanacak kimse olmayan soru: Türkçe ve çalışanı söyleyen hata
-- ---------------------------------------------------------------------
create function pdks.amir_sorusu_atanan_var()
returns trigger
language plpgsql
set search_path = pdks, pg_temp
as $$
declare
    v_kim text;
    v_gun date;
begin
    if new.atanan_id is null then
        select c.sicil_no || ' ' || c.ad || ' ' || c.soyad, g.is_gunu into v_kim, v_gun
        from pdks.gun_kaydi g join pdks.calisan c on c.id = g.calisan_id
        where g.id = new.gun_kaydi_id;
        raise exception 'Soru atanacak kimse yok: % için % günündeki soruyu alacak amir, vekil, üst amir ya da aktif İK bulunamadı. Departmana amir atayın ya da İK hesabını aktif edin, sonra günü yeniden çalıştırın.',
            coalesce(v_kim, '?'), coalesce(to_char(v_gun, 'DD.MM.YYYY'), '?');
    end if;
    return new;
end;
$$;

comment on function pdks.amir_sorusu_atanan_var() is
    'Atanacak kimse olmayan soruda çalışanı ve günü söyleyen Türkçe hata (T-25).';
revoke execute on function pdks.amir_sorusu_atanan_var() from public, anon;

create trigger amir_sorusu_z_atanan_var
    before insert or update of atanan_id on pdks.amir_sorusu
    for each row execute function pdks.amir_sorusu_atanan_var();
