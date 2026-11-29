-- =====================================================================
-- Gece işinin hızı (20270103010000_gece_isi_hizi.sql, T-24)
--   * Yapı: ham_okutma(okutma_zamani) indeksi var; gün kayıtları adımı okutmanın sahibini
--     bir kez bulur (sahipli); calisan_pdks_okuyucusu yalnızca çalışanın kartlarını arar.
--   * Eşdeğerlik (asıl test): Kasım 2026 (örnek veri) yeni kodla gece işinden geçirilir, sonuç alınır
--     ve geri alınır; sonra eski kod (20261222010000_arife.sql ve 20261120010000_gece_isi.sql'deki
--     son hâller) geri kurulup aynı ay yeniden işlenir. Gün kayıtları, sorular, düzeltmeler, işaretler
--     ve uyarılar birebir aynı olmalı.
--   * calisan_pdks_okuyucusu: örnek verideki her çalışan ve Kasım'ın her günü için eski ve yeni aynı.
--   * Hız: yeni kodla Kasım, eski kodla Kasım'dan uzun sürmez (bilgi olarak yazılır).
-- Örnek veri (seed) yüklü değilse eşdeğerlik ve hız bölümleri atlanır.
-- Her şey tek işlemde çalışır ve sonda geri alınır (ROLLBACK); eski kod da geri alınır.
-- Çalıştırma: psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/gece_isi_hizi_testi.sql
-- =====================================================================
\pset tuples_only on
\pset format unaligned
begin;
set local timezone = 'Europe/Istanbul';
-- T-18: gece işi bugünden ileri bir günü işlemez; örnek veri Kasım'ın tamamını kapsar, demo günü esas alınır
set local pdks.test_bugun = '2026-12-07';

create schema test;
create function test.dogrula(p_ad text, p_kosul boolean) returns void language plpgsql as $$
begin
    if p_kosul is not true then raise exception 'KALDI  %', p_ad; end if;
    raise notice 'GEÇTİ  %', p_ad;
end $$;

-- Gece işinin bıraktığı iz: sıralı ve numarasız. Geri alınan çalıştırma numara sayaçlarını geri almaz;
-- bu yüzden gece işinin açtığı kayıtların (arıza şüphesi, gün kaydı, soru) numaraları ikinci çalıştırmada
-- farklıdır. Kayıtlar numarayla değil içerikle karşılaştırılır.
create function test.goruntu() returns jsonb language sql as $$
    select jsonb_build_object(
        'gun_kaydi', (select jsonb_agg(to_jsonb(x) order by x.calisan_id, x.is_gunu) from (
            select calisan_id, is_gunu, vardiya_id, planli_baslangic, planli_bitis, giris_zamani, cikis_zamani,
                   giris_kaynagi, cikis_kaynagi, durum, gec_kalma_dk, erken_cikis_dk, calisma_dk, hesap_tamam,
                   fazla_mesai_dk, fm50_dk, fm100_dk, gece_calisma_dk, saatlik_izin_dk, mola_dk, esik_alti_dk
            from pdks.gun_kaydi where is_gunu between '2026-11-01' and '2026-11-30') x),
        'soru', (select jsonb_agg(to_jsonb(x) order by x.calisan_id, x.is_gunu, x.soru_turu, x.onerilen_zaman) from (
            select g.calisan_id, g.is_gunu, q.soru_turu, q.durum, q.atanan_id, q.onerilen_zaman, q.onerilen_cikis,
                   q.onerilen_vardiya_id, q.son_cevap_tarihi
            from pdks.amir_sorusu q join pdks.gun_kaydi g on g.id = q.gun_kaydi_id) x),
        'duzeltme', (select jsonb_agg(to_jsonb(x) order by x.calisan_id, x.is_gunu, x.alan, x.yeni_deger) from (
            select g.calisan_id, g.is_gunu, d.alan, d.eski_deger, d.yeni_deger, d.kaynak, d.kanit_kaydi_id,
                   a.okuyucu_id as ariza_okuyucu, a.baslangic as ariza_baslangic
            from pdks.duzeltme d join pdks.gun_kaydi g on g.id = d.gun_kaydi_id
            left join pdks.ariza a on a.id = d.ariza_id) x),
        'isaret', (select jsonb_agg(to_jsonb(x) order by x.ham_okutma_id, x.isaret) from (
            select ham_okutma_id, isaret from pdks.okutma_isareti) x),
        -- tekillik anahtarı arıza / gün kaydı / soru numarası içerir; numaralar iki çalıştırmada farklı olabilir
        'uyari', (select jsonb_agg(to_jsonb(x) order by x.tur, x.calisan_id, x.okuyucu_id, x.mesaj) from (
            select tur, calisan_id, okuyucu_id, mesaj from pdks.uyari) x),
        'gece_isi', (select jsonb_agg(to_jsonb(x) order by x.islenen_gun) from (
            select islenen_gun, durum, ozet from pdks.gece_isi) x));
$$;

-- 1) Yapı ---------------------------------------------------------------------------
select test.dogrula('ham_okutma(okutma_zamani) indeksi var', to_regclass('pdks.ham_okutma_zaman') is not null);
select test.dogrula('gün kayıtları adımı okutmanın sahibini bir kez buluyor (sahipli)',
    pg_get_functiondef('pdks.gece_isi_gun_kayitlari(date, bigint)'::regprocedure) like '%sahipli as materialized%');
select test.dogrula('calisan_pdks_okuyucusu yalnızca çalışanın kartlarını arıyor',
    pg_get_functiondef('pdks.calisan_pdks_okuyucusu(bigint, date)'::regprocedure) like '%h.kart_no = k.kart_no%');
select test.dogrula('iki fonksiyonun search_path''inde pg_temp var (T-03)',
    (select bool_and(array_to_string(proconfig, ',') like '%pg_temp%') from pg_proc
     where oid in ('pdks.gece_isi_gun_kayitlari(date, bigint)'::regprocedure, 'pdks.calisan_pdks_okuyucusu(bigint, date)'::regprocedure)));

-- 2) Eşdeğerlik ve hız ----------------------------------------------------------------
create temp table hiz (surum text, ms numeric);

do $test$
declare
    v_yeni  jsonb;
    v_eski  jsonb;
    v_okuy_yeni jsonb;
    v_okuy_eski jsonb;
    v_gun   date;
    v_t     timestamptz;
    v_ms_yeni numeric;
    v_ms_eski numeric;
begin
    if not exists (select 1 from pdks.departman where ad = 'Aktif Kısım ve Montaj')
       or exists (select 1 from pdks.gun_kaydi where is_gunu between '2026-11-01' and '2026-11-30') then
        raise notice 'ATLANDI  eşdeğerlik (örnek veri yüklü değil ya da Kasım zaten işlenmiş)';
        return;
    end if;

    -- calisan_pdks_okuyucusu: yeni
    select jsonb_agg(jsonb_build_array(c.id, g, pdks.calisan_pdks_okuyucusu(c.id, g::date)) order by c.id, g)
    into v_okuy_yeni
    from pdks.calisan c cross join generate_series('2026-11-01'::date, '2026-11-30'::date, '1 day') g;

    -- Yeni kodla Kasım; sonuç değişkende kalır, veritabanı değişikliği geri alınır
    begin
        v_t := clock_timestamp();
        for v_gun in select generate_series('2026-11-01'::date, '2026-11-30'::date, '1 day')::date loop
            perform pdks.gece_isi_calistir(v_gun);
        end loop;
        v_ms_yeni := extract(epoch from clock_timestamp() - v_t) * 1000;
        v_yeni := test.goruntu();
        raise exception 'test_geri_al';
    exception when raise_exception then
        if sqlerrm <> 'test_geri_al' then raise; end if;
    end;

    -- Eski kod geri kurulur (bu işlemin sonunda o da geri alınır)
    execute $eski$
create or replace function pdks.gece_isi_gun_kayitlari(p_gun date, p_gece_isi_id bigint)
returns integer
language plpgsql
set search_path = pdks
as $$
declare
    v_n integer;
begin
    with plan as (
        select vp.calisan_id, vp.vardiya_id, vt.pencere_once_dk, vt.pencere_sonra_dk,
               (p_gun + vt.baslangic) at time zone 'Europe/Istanbul' as bas,
               (p_gun + case when vt.gece_yarisini_asar then 1 else 0 end + vt.bitis) at time zone 'Europe/Istanbul' as bit,
               (pdks.vardiya_araligi(vp.vardiya_id, p_gun)).p_bit as planli_bit
        from pdks.vardiya_plani vp
        join pdks.vardiya_tanim vt on vt.id = vp.vardiya_id
        -- O gün işte miydi? (aktif alanı çıkış girilince hemen false olur; tarih son günü de kapsar)
        join pdks.calisan c on c.id = vp.calisan_id
                           and p_gun >= c.ise_giris_tarihi
                           and (c.isten_cikis_tarihi is null or p_gun <= c.isten_cikis_tarihi)
        where vp.tarih = p_gun
          -- İK onayı bekleyen ya da reddedilmiş geriye dönük plan hesapta kullanılmaz
          and vp.ik_onay_durumu in ('gerekmez', 'onaylandi')
          and not exists (select 1 from pdks.gun_kaydi g where g.calisan_id = vp.calisan_id and g.is_gunu = p_gun)
    ), tam as (
        select p.* from plan p
        where pdks.pdks_verisi_tam_mi(p.bas - make_interval(mins => p.pencere_once_dk),
                                      p.bit + make_interval(mins => p.pencere_sonra_dk))
    ), okut as (
        select p.calisan_id,
               min(h.okutma_zamani) filter (where h.yon is distinct from 'cikis') as giris,
               max(h.okutma_zamani) filter (where h.yon is distinct from 'giris') as cikis
        from tam p
        join pdks.ham_okutma h
          on h.okutma_zamani between p.bas - make_interval(mins => p.pencere_once_dk)
                                 and p.bit + make_interval(mins => p.pencere_sonra_dk)
        where pdks.okutma_sahibi(h.kart_no, h.okutma_zamani) = p.calisan_id
          and not pdks.okutma_gecersiz_mi(h.id)
        group by p.calisan_id
    ), durumlu as (
        select t.calisan_id, t.vardiya_id, t.bas, t.planli_bit, o.giris,
               case when o.giris is null or o.cikis > o.giris then o.cikis end as cikis,
               (select i.tur from pdks.izin i
                where i.calisan_id = t.calisan_id and p_gun between i.baslangic and i.bitis
                  and i.iptal_zamani is null
                order by i.id limit 1) as izin_turu,
               -- Resmi tatil yalnızca hiç okutma yoksa "tatil"dir; okutma varsa çalışılmış gün işlenir
               -- (arifede 13:00'te ya da sonra başlayan vardiya da tatildir)
               (exists (select 1 from pdks.resmi_tatil r where r.tarih = p_gun and not r.yarim_gun)
                   or t.bas >= pdks.arife_siniri(p_gun)) is true
                   and o.giris is null and o.cikis is null as tatil
        from tam t
        left join okut o on o.calisan_id = t.calisan_id
    )
    insert into pdks.gun_kaydi (calisan_id, is_gunu, vardiya_id, planli_baslangic, planli_bitis,
                                giris_zamani, cikis_zamani, giris_kaynagi, cikis_kaynagi,
                                durum, hesap_tamam, gece_isi_id)
    select d.calisan_id, p_gun, d.vardiya_id, d.bas, d.planli_bit,
           d.giris, d.cikis,
           case when d.giris is not null then 'pdks' end,
           case when d.cikis is not null then 'pdks' end,
           case when d.izin_turu = 'rapor' then 'raporlu'
                when d.izin_turu is not null then 'izinli'
                when d.tatil then 'tatil'
                when d.giris is not null and d.cikis is not null then 'tamam'
                else 'eksik' end,
           (d.izin_turu is not null or d.tatil),
           p_gece_isi_id
    from durumlu d;
    get diagnostics v_n = row_count;
    return v_n;
end;
$$;

$eski$;
    execute $eski$
create or replace function pdks.calisan_pdks_okuyucusu(p_calisan_id bigint, p_gun date)
returns smallint
language sql
stable
set search_path = pdks
as $f$
    select h.okuyucu_id
    from pdks.ham_okutma h
    where h.okutma_zamani >= ((p_gun - 14)::timestamp at time zone 'Europe/Istanbul')
      and h.okutma_zamani <  ((p_gun + 2)::timestamp at time zone 'Europe/Istanbul')
      and pdks.okutma_sahibi(h.kart_no, h.okutma_zamani) = p_calisan_id
    group by h.okuyucu_id
    order by count(*) desc, h.okuyucu_id
    limit 1;
$f$;
$eski$;

    select jsonb_agg(jsonb_build_array(c.id, g, pdks.calisan_pdks_okuyucusu(c.id, g::date)) order by c.id, g)
    into v_okuy_eski
    from pdks.calisan c cross join generate_series('2026-11-01'::date, '2026-11-30'::date, '1 day') g;

    v_t := clock_timestamp();
    for v_gun in select generate_series('2026-11-01'::date, '2026-11-30'::date, '1 day')::date loop
        perform pdks.gece_isi_calistir(v_gun);
    end loop;
    v_ms_eski := extract(epoch from clock_timestamp() - v_t) * 1000;
    v_eski := test.goruntu();

    perform test.dogrula(format('calisan_pdks_okuyucusu: %s çalışan × 30 gün, eski ve yeni aynı', (select count(*) from pdks.calisan)),
                         v_okuy_yeni = v_okuy_eski);
    perform test.dogrula(format('Kasım: gün kayıtları aynı (%s satır)', jsonb_array_length(v_yeni->'gun_kaydi')),
                         v_yeni->'gun_kaydi' = v_eski->'gun_kaydi');
    perform test.dogrula(format('Kasım: amir soruları aynı (%s)', coalesce(jsonb_array_length(v_yeni->'soru'), 0)),
                         v_yeni->'soru' is not distinct from v_eski->'soru');
    perform test.dogrula(format('Kasım: düzeltmeler aynı (%s)', coalesce(jsonb_array_length(v_yeni->'duzeltme'), 0)),
                         v_yeni->'duzeltme' is not distinct from v_eski->'duzeltme');
    perform test.dogrula(format('Kasım: okutma işaretleri aynı (%s)', coalesce(jsonb_array_length(v_yeni->'isaret'), 0)),
                         v_yeni->'isaret' is not distinct from v_eski->'isaret');
    perform test.dogrula(format('Kasım: uyarılar aynı (%s)', coalesce(jsonb_array_length(v_yeni->'uyari'), 0)),
                         v_yeni->'uyari' is not distinct from v_eski->'uyari');
    perform test.dogrula('Kasım: gece işi özetleri aynı (30 gün, hepsi başarılı)',
                         v_yeni->'gece_isi' = v_eski->'gece_isi'
                         and not exists (select 1 from jsonb_array_elements(v_yeni->'gece_isi') e where e->>'durum' <> 'basarili'));
    insert into hiz values ('yeni', round(v_ms_yeni)), ('eski', round(v_ms_eski));
    raise notice 'BİLGİ  Kasım (örnek veri, % çalışan): yeni % ms, eski % ms',
        (select count(*) from pdks.calisan), round(v_ms_yeni), round(v_ms_eski);
end $test$;

do $$ begin raise notice 'TÜM TESTLER GEÇTİ'; end $$;
rollback;
