# Demo dosyaları (2026-12-07)

Üretildi: `node scripts/sentetik_veri.mjs --demo` (tohum 20261001). Uyumlu kurulum: `--kurulum --bas 2026-10-01 --bit 2026-12-05` (6 Aralık kurulumu). Ayrıntı ve demo sırası: `docs/demo_akisi.md`.

## Dosyalar (yükleme sırası)

| Sıra | Dosya | Satır |
|---:|---|---:|
| 1 | `pdks_20261206.csv` | 15 |
| 2 | `kapi_20261206.csv` | 15 |
| 3 | `servis_20261206.csv` | 9 |
| 4 | `pdks_20261207.csv` | 312 |
| 5 | `kapi_20261207.csv` | 321 |
| 6 | `yemekhane_20261207.csv` | 136 |
| 7 | `servis_20261207.csv` | 172 |

2026-12-06 dosyaları yalnızca 2026-12-07 00:00 vardiyasına (GECE_8) Pazar gecesi girenlerin okutmalarıdır. 2026-12-07 dosyaları günün 23:59'una kadar olan okutmalardır; ertesi sabahki çıkışlar (16–24 ve 22–06 vardiyaları) dosyada yoktur, o günler ertesi günün dosyasını bekler.

**Planlı vardiyalar (2026-12-07):** AKSAM_8 13, BEYAZ 28, ESNEK 4, GECE_8 15, GUNDUZ 48, GUNDUZ_8 40, V1 10, V2 10, V3 10 (toplam 178).

**Olağan günün temizlenen rastgele hataları** (demo ekranında yalnızca senaryolar görünsün diye): gecici_kart_gunu 2, pdks_cikis_eksik 2, gec_cikis_fazla_mesai 2, mukerrer_okutma 2, pdks_giris_eksik 2, devamsiz_gun 1.

## Demo senaryoları

| No | Durum | Kişi | Sicil | Departman | Vardiya | Kart | Dosyada | Beklenen | Ekran |
|---|---|---|---|---|---|---|---|---|---|
| 1 | PDKS girişi yok, kapı girişi var | Hüseyin Can Altun | 20120006 | Aktif Kısım ve Montaj | GUNDUZ | 0011998559 | PDKS girişi yok; kapı 07:42 | Kanıtla düzeltme: giriş 08:00 (kapı + yürüme payı vardiya başından önce) | İK → Çalışanlar (gün ayrıntısı, düzeltme izi) |
| 2 | PDKS çıkışı yok, servis binişi var | Bayram Can | 20240010 | Kalite Kontrol ve YG Test Laboratuvarı | GUNDUZ | 0009535983 | PDKS ve kapı çıkışı yok; SRV-4 biniş 17:12 | Kanıtla düzeltme: çıkış servis saatinden | İK → Çalışanlar (gün ayrıntısı, düzeltme izi) |
| 3 | Çıkışa dair hiçbir kayıt yok | Mücahit Köse | 20190008 | Ar-Ge ve Tasarım | BEYAZ | 0013385992 | PDKS ve kapı çıkışı yok | Amire soru: cikis_yok | Departman amiri → Sorularım |
| 4 | Geç giriş: PDKS yok, kapı vardiya başından sonra | Kerem Şahinoğlu | 20220023 | Bakım ve Onarım | GUNDUZ_8 | 0012324063 | PDKS girişi yok; kapı 08:22 | Amire soru: kanit_vardiya_sonrasi (öneri: kapı + 5 dk) | Departman amiri → Sorularım |
| 5 | Hiç gelmedi (planı var, izni yok) | Şerife Dervişoğlu | 20100001 | Üst Yönetim | BEYAZ | 0002700827 | Hiçbir kayıt yok | Amire soru: hic_kayit_yok; devamsızlık kararı İK'da | Departman amiri → Sorularım |
| 6 | Amirin kendi kaydında çıkış yok | Hasan Yılmaz | 20040014 | Aktif Kısım ve Montaj | GUNDUZ | 0012847521 | Çıkışa dair kayıt yok | Soru amirin kendisine değil, üst amiri levent.sari hesabına gider | Üst amir → Sorularım |
| 7 | Girişi iki kez okuttu | Osman Aksoy | 20250004 | Boyahane ve Yüzey İşlem | GUNDUZ_8 | 0011024510 | 07:57 girişi birkaç saniye sonra yeniden | İkinci okutma mukerrer işaretlenir, sayılmaz; gün normal | Ekranda ayrı liste yok: gün normal hesaplanır, işaret okutma_isareti tablosunda |
| 8 | Kayıp bildirilmiş eski kartla okuttu | Yusuf Altun | 20190031 | Depo ve Sevkiyat | GUNDUZ_8 | eski 0009094011 · yeni 0014897792 | 07:46: önce eski kart, sonra yeni kart | iptal_kart_okutma uyarısı; okutma iptal_kart işaretlenir | İK → Uyarılar |
| 9 | Tanımsız kart numarası | — | — | — | — | 0001665965 | PDKS-1 10:42 | Uyarı yok; okutma bilinmeyen_kart işaretlenir, kimseye yazılmaz | Ekranda ayrı liste yok: işaret okutma_isareti tablosunda |
| 10 | Belirgin geç kalma ve erken çıkış | Okan Aytekin | 20240028 | Kalite Kontrol ve YG Test Laboratuvarı | GUNDUZ | 0013567322 | Giriş 09:20, çıkış 15:40 | Gün tamam; geç kalma ≈80 dk ve erken çıkış ≈80 dk hesaplanır, soru yok | İK → Çalışanlar, Puantaj |
| 11 | Vardiya sonrası ≈1 saat kaldı | Ahmet Can Gül | 20190009 | Finans ve Muhasebe | BEYAZ | 0005583563 | Çıkış 19:05 | Fazla mesai havuzu (İK kararı); fm_plansiz_calisma ya da fm_onay_yok uyarısı | İK → Fazla mesai |
| 12 | Yetkisiz İSG bölgesine giriş (Boyahane kapısı) | Eren Sarı | 20210026 | Depo ve Sevkiyat | GUNDUZ_8 | 0006345509 | BOYA-KAPI 11:06 | yetkisiz_bolge_okutmasi uyarısı | İSG uzmanı → İSG; İK → Uyarılar |
| 13 | Kart paylaşımının 5. günü (Muhammet Emin Bakır 20180028 ile) | Mustafa Özdemir | 20190018 | Bobinaj | V1 | 0003611022 · 0011543373 | PDKS-2 05:35:34 ve 05:35:37 (o dakikada başka okutma yok) | Aralık için yeni kart_paylasim_suphesi (5 gün: 1–4 ve 7 Aralık); karar İK'da | İK → Uyarılar (kart paylaşımı kararı) |

## Hocaya özel: 4 temiz çalışan

Hiçbir senaryoda yok; 2026-12-07 günü bütün kayıtları eksiksiz.

| Ad soyad | Sicil | Departman | Vardiya | Kart | Servis |
|---|---|---|---|---|---|
| Mustafa Kaynak | 20090002 | Kalite Kontrol ve YG Test Laboratuvarı | GUNDUZ | 0007297047 | — |
| Kemal Erkan | 20170013 | Aktif Kısım ve Montaj | GUNDUZ | 0013760106 | SRV-2 |
| İlkay Okur | 20190027 | Kalite Kontrol ve YG Test Laboratuvarı | GUNDUZ | 0012696134 | SRV-7 |
| Çağan Ünal | 20260006 | Aktif Kısım ve Montaj | GUNDUZ | 0009999966 | SRV-5 |

### Mustafa Kaynak (20090002)

| Kaynak | Okuyucu | Zaman | Yön |
|---|---|---|---|
| kapi | KAPI-1 | 2026-12-07 07:43:33 | giris |
| pdks | PDKS-1 | 2026-12-07 07:47:48 | giris |
| yemekhane | YMK-1 | 2026-12-07 12:34:21 | — |
| pdks | PDKS-1 | 2026-12-07 17:03:38 | cikis |
| kapi | KAPI-1 | 2026-12-07 17:08:22 | cikis |

### Kemal Erkan (20170013)

| Kaynak | Okuyucu | Zaman | Yön |
|---|---|---|---|
| servis | SRV-2 | 2026-12-07 07:30:24 | giris |
| kapi | KAPI-2 | 2026-12-07 07:32:07 | giris |
| pdks | PDKS-1 | 2026-12-07 07:59:57 | giris |
| yemekhane | YMK-1 | 2026-12-07 12:33:51 | — |
| pdks | PDKS-1 | 2026-12-07 17:07:15 | cikis |
| kapi | KAPI-2 | 2026-12-07 17:10:59 | cikis |
| servis | SRV-2 | 2026-12-07 17:16:15 | cikis |

### İlkay Okur (20190027)

| Kaynak | Okuyucu | Zaman | Yön |
|---|---|---|---|
| servis | SRV-7 | 2026-12-07 07:31:12 | giris |
| kapi | KAPI-1 | 2026-12-07 07:32:31 | giris |
| pdks | PDKS-1 | 2026-12-07 07:48:17 | giris |
| yemekhane | YMK-1 | 2026-12-07 12:06:56 | — |
| pdks | PDKS-1 | 2026-12-07 17:02:21 | cikis |
| kapi | KAPI-1 | 2026-12-07 17:07:20 | cikis |
| servis | SRV-7 | 2026-12-07 17:12:08 | cikis |

### Çağan Ünal (20260006)

| Kaynak | Okuyucu | Zaman | Yön |
|---|---|---|---|
| servis | SRV-5 | 2026-12-07 07:34:20 | giris |
| kapi | KAPI-1 | 2026-12-07 07:36:11 | giris |
| pdks | PDKS-1 | 2026-12-07 07:39:23 | giris |
| yemekhane | YMK-1 | 2026-12-07 12:40:39 | — |
| pdks | PDKS-1 | 2026-12-07 17:09:11 | cikis |
| kapi | KAPI-1 | 2026-12-07 17:11:15 | cikis |
| servis | SRV-5 | 2026-12-07 17:13:15 | cikis |
