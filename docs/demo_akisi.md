# Demo akışı (7 Aralık 2026, Pazartesi)

Demo canlı sistemde (**atlas-pdks-sunum**) yalnızca **sahte veriyle** yapılır. 1 Ekim–5 Aralık önceden gece işinden geçmiştir. 7 Aralık'ın okutmaları demoda `demo/` klasöründeki dosyalarla yüklenir.

- Dosyalar `node scripts/sentetik_veri.mjs --demo` ile üretilir: tohum 20261001, 6 Aralık kurulumuyla aynı kişiler ve kartlar.
- Kişi, kart ve satırların tam listesi `demo/ozet.md` dosyasındadır.

> **Ay kilidi canlıda gösterilmez; yerelde ekran görüntüsüyle anlatılır.** Kilit geri açılamaz. Provada da demoda da canlıda **Ayı kilitle** düğmesine basılmaz.

## Hazırlık

- **Canlıda 6 Aralık kurulumu yapılmış olmalı:** `--bit 2026-12-05`, gece işi 1 Ekim–5 Aralık `basarili | 66` (`docs/canli_kurulum.md`). Demo dosyaları 29 Kasım kurulumuyla kullanılmaz; 1–5 Aralık eksik kalır ve kart paylaşımının ilk 4 Aralık günü olmaz.
- **Prova yalnızca yerelde yapılır:** repo kökünde `node scripts/demo_prova.mjs` (aşağıda). 7 Aralık dosyaları canlıya provada yüklenirse demo günü "Bu dosya daha önce yüklenmiş." hatası çıkar ve sorular önceden açılmış olur. Canlıda prova yapıldıysa canlı yeniden kurulur.
- **Dosyalar sunum bilgisayarında hazır olmalı:** `demo/` altındaki 7 CSV. Dosyanın günü adından okunur; adlar değiştirilmez.
- **Gün kuralı:** 7 Aralık dosyaları ekrandan ancak 7 Aralık'ta yüklenir. Dosyanın günü bugünden ileri olamaz (T-18). Satırları başka bir güne ait dosya reddedilir (T-17).
- **Şifreler bu belgeye yazılmaz.** Hesapları açan kişidedir.

### Demoda kullanılan hesaplar

| Rol | Kişi | E-posta | Demoda ne yapar |
|---|---|---|---|
| ik | Elif Şen (İK uzmanı) | `elif.sen@atlastrafo.example.com` | Dosya yükleme, gece işi, uyarılar, sorulara İK kararı, fazla mesai |
| ik | Ahmet Er (İK müdürü) | `ahmet.er@atlastrafo.example.com` | Elif'in kendi kaydındaki işlemler (görevler ayrılığı) |
| amir | Aylin Kaplan (Ar-Ge amiri) | `aylin.kaplan@atlastrafo.example.com` | Senaryo 3'ün sorusu |
| amir | Volkan Şimşek (Bakım amiri) | `volkan.simsek@atlastrafo.example.com` | Senaryo 4'ün sorusu |
| amir | Rıza Kalkan (Genel müdür) | `riza.kalkan@atlastrafo.example.com` | Senaryo 5'in sorusu (Üst Yönetim'in amiri) |
| amir | Levent Sarı (Üretim müdürü) | `levent.sari@atlastrafo.example.com` | Senaryo 6: Montaj amirinin kendi kaydına soru |
| amir | Hasan Yılmaz (Montaj amiri) | `hasan.yilmaz@atlastrafo.example.com` | Kendi kaydının sorusunu **göremediğini** göstermek |
| guvenlik | Recep Bayram | `recep.bayram@atlastrafo.example.com` | Geçici kart (canlı, ekrandan) |
| isg | Tuba Erkoç | `tuba.erkoc@atlastrafo.example.com` | İSG ekranı, yetkisiz bölge girişi |
| yonetici | Nur Tekin (Fabrika müdürü) | `nur.tekin@atlastrafo.example.com` | Salt okunur özet |
| admin | Alper Çınar | `alper.cinar@atlastrafo.example.com` | Kullanıcılar ve ayarlar; çalışan kayıtlarını görmez |

Bütün hesaplar en altta, "Demo kullanıcıları" tablosunda.

## 1. Dosyaları yükleme (İK: Elif Şen → Veri aktarımı)

Sırayla yüklenir. Önce 6 Aralık dosyaları gelir: Pazartesi 00:00 vardiyası Pazar 23:xx'te girer, gece işi bu girişleri 6 Aralık dosyasında arar.

| Sıra | Dosya | Satır | İçerik |
|---:|---|---:|---|
| 1 | `pdks_20261206.csv` | 15 | 7 Aralık 00:00–08:00 vardiyasına (15 kişi) Pazar 23:40–23:54 girişleri |
| 2 | `kapi_20261206.csv` | 15 | Aynı kişilerin turnike girişleri |
| 3 | `servis_20261206.csv` | 9 | Aynı kişilerden servisle gelenler |
| 4 | `pdks_20261207.csv` | 312 | 7 Aralık'ın PDKS okutmaları (23:59'a kadar) |
| 5 | `kapi_20261207.csv` | 321 | Turnike ve İSG bölge kapıları |
| 6 | `yemekhane_20261207.csv` | 136 | Yemekhane |
| 7 | `servis_20261207.csv` | 172 | Servis biniş ve inişleri |

- Ekran yüklemeden önce satırları denetler ve özet gösterir.
- **Elif Şen'in kendi kartı** PDKS ve kapı dosyalarında var. Dosya reddedilmez; her dosya için bir `kendi_okutmasi_yuklendi` uyarısı yazılır (2 uyarı, T-13). Görevler ayrılığını anlatmak için iyi bir örnektir.

## 2. Gece işi (İK → Veri aktarımı → Gece işlemini başlat)

Başlangıç ve bitiş **07.12.2026**. Yalnızca 7 Aralık çalıştırılır; 6 Aralık Pazar'dır, planlı vardiya yoktur.

**Beklenen sonuç özeti** (yerel provada ölçüldü):

| Gün kaydı | Kanıtla düzeltme | Amir sorusu | Okutma işareti | Hesaplanan gün | Soru eskale | Arıza |
|---:|---:|---:|---:|---:|---:|---:|
| 145 | 2 | 4 | 3 | 140 | 3 | 0 |

- **Gün kayıtları:** 7 Aralık'ta 178 kişi planlı. 145'inin gün kaydı açılır: 140 tamam, 4 soru bekliyor, 1 izinli.
- **Açılmayan 33 gün:** 16–24 (13), 14–22 (10) ve 22–06 (10) vardiyalarının çıkışı 8 Aralık'ta. O dosya gelmeden gün açılmaz; soru da açılmaz.
- **Gece vardiyası (00:00–08:00, 15 kişi):** hepsi "tamam". Pazar gecesi girişleri 6 Aralık dosyasından bulunur, **"giriş yok" sorusu açılmaz**.
- **Dosya yükleme ve gece işinden sonra yeni uyarılar (10):**
  - Senaryolardan: `kart_paylasim_suphesi` 1, `iptal_kart_okutma` 1, `yetkisiz_bolge_okutmasi` 1, `fm_plansiz_calisma` 1.
  - Yüklemeden: `kendi_okutmasi_yuklendi` 2.
  - Olağan işleyişten: `soru_eskale` 3 (1–2 Aralık sorularının süresi doldu), `isg_belgesi_suresi_dolmus` 1.

## 3. 7 Aralık senaryoları

Her senaryo bir kişide. Kişiler kadro dışındandır; 6. senaryo bilerek bir amirdir. 7 Aralık'ın olağan günündeki rastgele hatalar dosyalardan temizlenmiştir, ekranda yalnızca bu senaryolar görünür.

| No | Durum | Kişi | Sicil | Departman · vardiya | Kart | Dosyada | Sonuç | Ekran · hesap |
|---|---|---|---|---|---|---|---|---|
| 1 | PDKS girişi yok, kapı girişi var | Hüseyin Can Altun | 20120006 | Montaj · 08–17 | 0011998559 | PDKS girişi yok; kapı 07:42 | **Kanıtla düzeltme:** giriş 08:00 (kapı + yürüme payı vardiya başından önce), gün tamam 480 dk | İK → Çalışanlar → gün ayrıntısı (düzeltme izi, gerekçe "Kapı kaydı 07:42 …") |
| 2 | PDKS çıkışı yok, servis binişi var | Bayram Can | 20240010 | Kalite · 08–17 | 0009535983 | PDKS ve kapı çıkışı yok; SRV-4 biniş 17:12 | **Kanıtla düzeltme:** çıkış 17:12 (servis kaydı), gün tamam | İK → Çalışanlar → gün ayrıntısı |
| 3 | Çıkışa dair hiçbir kayıt yok | Mücahit Köse | 20190008 | Ar-Ge · 08:30–18:00 | 0013385992 | Giriş 08:24; çıkış yok | **Amire soru** `cikis_yok` | Aylin Kaplan → Sorularım |
| 4 | Geç giriş, PDKS yok, kapı vardiya başından sonra | Kerem Şahinoğlu | 20220023 | Bakım · 08–16 | 0012324063 | PDKS girişi yok; kapı 08:22 | **Amire soru** `kanit_vardiya_sonrasi` (öneri kapı + 5 dk) | Volkan Şimşek → Sorularım |
| 5 | Hiç gelmedi (planı var, izni yok) | Şerife Dervişoğlu | 20100001 | Üst Yönetim · 08:30–18:00 | 0002700827 | Hiçbir kayıt yok | **Amire soru** `hic_kayit_yok`; devamsızlık kararı İK'da | Rıza Kalkan → Sorularım; sonra İK → Sorular |
| 6 | Amirin kendi kaydında çıkış yok | Hasan Yılmaz | 20040014 | Montaj amiri · 08–17 | 0012847521 | Giriş 07:47; çıkış yok | **Soru üst amire gider:** `cikis_yok` → Levent Sarı (görevler ayrılığı) | Levent Sarı → Sorularım; Hasan'ın Sorularım'ında görünmez |
| 7 | Girişi iki kez okuttu | Osman Aksoy | 20250004 | Boyahane · 08–16 | 0011024510 | 07:57 girişi birkaç saniye sonra yeniden | İkinci okutma `mukerrer` işaretlenir, sayılmaz; gün tamam 420 dk | Ekranda ayrı liste yok: gün normal hesaplanır, işaret `okutma_isareti` tablosunda |
| 8 | Kayıp bildirilmiş eski kartla okuttu | Yusuf Altun | 20190031 | Depo · 08–16 | eski 0009094011 · yeni 0014897792 | 07:46: önce eski kart, sonra yeni kart | `iptal_kart_okutma` uyarısı; eski kartın okutması sayılmaz, gün yeni kartla tamam | İK → Uyarılar |
| 9 | Tanımsız kart numarası | — | — | — | 0001665965 | PDKS-1 10:42 | Uyarı yok: kart kimseye ait değil. Okutma `bilinmeyen_kart` işaretlenir, kimseye yazılmaz | Ekranda ayrı liste yok: işaret `okutma_isareti` tablosunda |
| 10 | Belirgin geç kalma ve erken çıkış | Okan Aytekin | 20240028 | Kalite · 08–17 | 0013567322 | Giriş 09:20, çıkış 15:40 | Gün tamam, soru yok; **geç kalma 80 dk, erken çıkış 79 dk**, çalışma 350 dk | İK → Çalışanlar; Puantaj |
| 11 | Vardiya sonrası ≈1 saat kaldı | Ahmet Can Gül | 20190009 | Finans · 08:30–18:00 | 0005583563 | Çıkış 19:05 | **Onaysız fazla mesai havuzu** (65 dk, İK kararı); `fm_plansiz_calisma` uyarısı | İK → Fazla mesai |
| 12 | Yetkisiz İSG bölgesine giriş | Eren Sarı | 20210026 | Depo · 08–16 | 0006345509 | BOYA-KAPI 11:06 | `yetkisiz_bolge_okutmasi` uyarısı (Depo'nun Boyahane yetkisi yok) | Tuba Erkoç → İSG; İK → Uyarılar |
| 13 | Kart paylaşımının 5. günü | Mustafa Özdemir ve Muhammet Emin Bakır | 20190018 · 20180028 | Bobinaj · 06–14 | 0003611022 · 0011543373 | PDKS-2 05:35:34 ve 05:35:37 (o dakikada başka okutma yok) | **Aralık için yeni** `kart_paylasim_suphesi`: 5 gün (1–4 ve 7 Aralık). Kasım'daki uyarı (6 gün) ayrıdır | İK → Uyarılar → karar ("paylaşım var" / "yanlış alarm", gerekçeyle) |

### Önerilen anlatım sırası
1. **İK, Uyarılar:** kart paylaşımı (13). Önce Kasım uyarısı (6 gün), sonra 7 Aralık ile oluşan Aralık uyarısı (5 gün). Sonra iptal kart (8) ve kendi okutmasını yükleme. Kart paylaşımında karar İK'dadır (KVKK m.11), sistem karar vermez.
2. **İK, Çalışanlar:** 1 ve 2 (kanıtla düzeltme izi, silinemez). Ardından 10 (geç kalma ve erken çıkış dakikaları).
3. **Amir soruları:**
   - Aylin Kaplan (3): "Geldi, saat farklı" → çıkış saati girilir (ör. 18:10). Soru "cevaplandı" olur, gün hemen hesaplanır ("tamam").
   - Volkan Şimşek (4): "Geldi, saat doğru" → giriş öneri saatiyle (08:27) yazılır, gün "tamam".
   - Rıza Kalkan (5): "Gelmedi" → soru "İK kararı bekliyor" olur. **Amir devamsızlık kararı veremez.**
4. **Görevler ayrılığı (6):** Hasan Yılmaz'la giriş yapılır; kendi sorusu Sorularım'da yoktur. Cevaplamaya kalkarsa veritabanı "Soru bulunamadı ya da size atanmamış." der. Levent Sarı'yla giriş yapılır; soru oradadır ("Geldi, saat farklı", ör. 17:05 → gün "tamam").
5. **İK, Sorular:** Şerife Dervişoğlu (5) için İK kararı ("devamsız" ya da "geldi"), gerekçe yazılır.
6. **İK, Fazla mesai:** Ahmet Can Gül (11), onaysız havuzda 65 dk; onay ya da ret.
7. **İSG (Tuba Erkoç):** Eren Sarı'nın (12) Boyahane kapısından yetkisiz girişi.

## 4. Kasım ve Ekim'deki sunum senaryoları

`--kurulum` verisinde bilerek konmuş durumlar ekranlarda zaten vardır. Kişi ve günler `veri/kurulum/ozet.md` dosyasında ("Sunum senaryoları" tablosu), açıklaması `docs/sentetik_veri.md`'de. Uyarılar ekranında gösterilebilecekler:

| Durum | Kişi (sicil) | Gün |
|---|---|---|
| Geçici kart zimmetliyken asıl kart okutuldu | İsmail Hakkı Özer (20240031) · İsmail Sarı (20240019) | 16.10 · 18.11 |
| Geçici kart iade edilmedi (zimmet hâlâ açık) | Süleyman Şen (20260018, GK-37) · Sena Kılıçarslan (20220015, GK-38) | 30.10 · 02.11 |
| Ayda 3 kez kart unutma | Ali İhsan Yıldırım (20230024) | Kasım |
| Zimmetsiz geçici kart (GK-34) | — | 12.10 · 05.11 |
| Okuyucu arızası şüphesi | PDKS-3 · PDKS-2 | 23.10 · 19.11 |
| İzinli günde okutma | Ferda Kınıklı (20250010) · Yiğit Can (20130001) | 09.10 · 06.11 |
| Cumartesi plansız çalışma | Berkay Altun (20240015) · Ramazan Kurt (20250016) · Eren Karaca (20220008) | 24.10 · 14.11 · 05.12 |
| Günlük 11 saati aşan çalışma | Tamer Yılmaz (20260004) · İsmail Hakkı Kızılkaya (20260020) | 07.10 · 17.11 |
| Vardiya uyuşmazlığı (soru) | Erdi Özkan (20260022) · Ufuk Gündoğan (20180007) | 08.10 · 24.11 |

## 5. Geçici kart (Güvenlik: Recep Bayram → Geçici kartlar, canlı)

Demo dosyalarında geçici kart yoktur; bu bölüm ekrandan canlı yapılır.
1. Sena Kılıçarslan'ın 2 Kasım'dan beri iade etmediği **GK-38**'i **iade al**. "İade edilmedi" uyarısının kaynağı kapanır.
2. Boştaki bir kartı (ör. **GK-20**) hocaya özel çalışanlardan birine ver; kart o anın saatiyle zimmetlenir.
3. Kart zimmetliyken aynı kartı başka bir çalışana vermeyi dene. Hata mesajı çakışan zimmeti söyler: "GK-20 kartı … verilmiş zimmetle çakışıyor (henüz iade edilmedi)." Bu adım iade almadan önce yapılır.
4. GK-20'yi **iade al**. Demo bitmeden açık zimmet bırakılmaz. Süleyman Şen'in GK-37'si istenirse aynı şekilde iade alınır.

Not: Güvenlik görevlisi kendine kart veremez (görevler ayrılığı).

## 6. Hocaya özel: 4 temiz çalışan

Hiçbir senaryoya karışmamışlardır. Dönem boyunca (1 Ekim–7 Aralık) soru, uyarı ya da düzeltme üreten bir günleri yoktur; izinleri, geçici kartları ve yakında dolacak İSG belgeleri de yoktur. Hoca istediği birini seçip PDF dökümünü ya da gün ayrıntısını inceleyebilir.

| Ad soyad | Sicil | Departman | Vardiya | Kart | Servis |
|---|---|---|---|---|---|
| Mustafa Kaynak | 20090002 | Kalite Kontrol ve YG Test Laboratuvarı | 08–17 | 0007297047 | — |
| Kemal Erkan | 20170013 | Aktif Kısım ve Montaj | 08–17 | 0013760106 | SRV-2 |
| İlkay Okur | 20190027 | Kalite Kontrol ve YG Test Laboratuvarı | 08–17 | 0012696134 | SRV-7 |
| Çağan Ünal | 20260006 | Aktif Kısım ve Montaj | 08–17 | 0009999966 | SRV-5 |

7 Aralık satırları (servis → kapı → PDKS → yemekhane → PDKS → kapı → servis) `demo/ozet.md` dosyasında, kişi başına bir tablo olarak. Gece işinden sonra dördünün de günü "tamam", 480 dk.

## 7. Yönetici ve sistem yöneticisi
- **Fabrika müdürü (Nur Tekin), ana sayfa:** İK özetinin salt okunur hâli; karar veremez.
- **Sistem yöneticisi (Alper Çınar):** kullanıcılar ve ayarlar. Çalışanın gün kaydını, iznini ve puantajını göremez.

## 8. Ay kilidi (ekran görüntüleriyle)
Canlıda kilit yapılmaz. Görüntüler yerel prova veritabanında alınır (`atlas_prova`). Canlıda asla alınmaz.
1. Kilitten önce Puantaj (açık ay).
2. **Ayı kilitle** onayı ve kilit sonucu.
3. Kilitli ayda ERP için CSV ve XML düğmeleri.
4. Excel'in "Puantaj kodları" sayfası.
5. Kilitten sonra gelen bir düzeltmenin sonraki aya fark satırı olarak yazılması: ekrandan alınamaz, sözlü anlatılır. Kasım kilitlendikten sonra Kasım'daki bir güne yapılan düzeltme `duzeltme` tablosuna `fark_satiri = true` ve hedef dönem Aralık olarak yazılır; Aralık kilitlenince puantaja fark satırı olarak girer. Ay, son günü geçmeden kilitlenemez (T-89).

## Prova (yerelde, tek komut)

```bash
node scripts/demo_prova.mjs
```

- Yerel Supabase açık olmalı (`supabase start`).
- Betik ayrı bir `atlas_prova` veritabanı kurar. Seed'li yerel veritabanına ve canlıya dokunmaz; bağlantı yerel değilse durur.
- Sırayla:
  1. 83 migration ve `supabase/canli/kurulum.sql`.
  2. 6 Aralık kurulum verisi (`veri/prova/`, git'e girmez).
  3. Gece işi 1 Ekim–5 Aralık.
  4. 25 giriş hesabının taklidi.
  5. `demo/` dosyaları Elif Şen oturumuyla `pdks.dosya_yukle`'ye (Veri aktarımı ekranının çağırdığı fonksiyon), bu belgedeki sırayla.
  6. 7 Aralık gece işi ve sonuç özeti.
- "Bugün" yalnızca bu deneme veritabanında `pdks.test_bugun` ile 6 ve 7 Aralık sayılır. 6 Aralık'tan önce yapılan provada, ileri tarihli rastgele bir zimmet yüklenebilsin diye zimmet zaman kuralı yükleme süresince kapatılır. Canlıda bu yollar yoktur.
- Süre 3–4 dakika. Beklenen çıktı 2. bölümdeki özettir.
- Prova veritabanı sonuçlarını doğrular; ekranlar ona bağlanmaz. Yerel ekranlar yerel Supabase'in kendi (`postgres`) veritabanını kullanır.
- Yukarıdaki amir cevapları ve Hasan'ın kendi sorusunu cevaplayamaması provada ayrıca denendi ve geri alındı.

## Demodan sonra
- Güvenlik ekranından açık geçici kart zimmeti kalmadığı kontrol edilir.
- Canlıda hiçbir ay kilitlenmez.

## Demo kullanıcıları

Bütün adresler sahtedir. example.com test için ayrılmış bir alan adıdır, e-posta gitmez.

| E-posta | Ad soyad | Rol | Görev |
|---|---|---|---|
| ahmet.er@atlastrafo.example.com | Ahmet Er | ik | İK müdürü |
| elif.sen@atlastrafo.example.com | Elif Şen | ik | İK uzmanı |
| recep.bayram@atlastrafo.example.com | Recep Bayram | guvenlik | Güvenlik |
| nur.tekin@atlastrafo.example.com | Nur Tekin | yonetici | Fabrika müdürü |
| riza.kalkan@atlastrafo.example.com | Rıza Kalkan | amir | Genel müdür (beyaz yaka üst amiri) |
| levent.sari@atlastrafo.example.com | Levent Sarı | amir | Üretim müdürü (mavi yaka üst amiri) |
| hasan.yilmaz@atlastrafo.example.com | Hasan Yılmaz | amir | Montaj amiri (Bobinaj vekili) |
| serkan.ozturk@atlastrafo.example.com | Serkan Öztürk | amir | Bobinaj amiri |
| zeynep.acar@atlastrafo.example.com | Zeynep Acar | amir | Kalite amiri |
| baris.yalcin@atlastrafo.example.com | Barış Yalçın | amir | Nüve amiri |
| sinan.guler@atlastrafo.example.com | Sinan Güler | amir | Kazan amiri |
| cengiz.sezer@atlastrafo.example.com | Cengiz Sezer | amir | Boyahane amiri |
| volkan.simsek@atlastrafo.example.com | Volkan Şimşek | amir | Bakım amiri |
| ramazan.cetin@atlastrafo.example.com | Ramazan Çetin | amir | Depo amiri |
| aylin.kaplan@atlastrafo.example.com | Aylin Kaplan | amir | Ar-Ge amiri |
| cansu.akin@atlastrafo.example.com | Cansu Akın | amir | Planlama amiri |
| serdar.coskun@atlastrafo.example.com | Serdar Coşkun | amir | Satış amiri |
| gamze.yuksel@atlastrafo.example.com | Gamze Yüksel | amir | Dış ticaret amiri |
| nihat.uysal@atlastrafo.example.com | Nihat Uysal | amir | Satın alma amiri |
| filiz.oral@atlastrafo.example.com | Filiz Oral | amir | İnsan kaynakları departman amiri |
| mert.alkan@atlastrafo.example.com | Mert Alkan | amir | İSG departman amiri |
| hulya.gundogdu@atlastrafo.example.com | Hülya Gündoğdu | amir | Finans amiri |
| tamer.oguz@atlastrafo.example.com | Tamer Oğuz | amir | Bilgi işlem amiri |
| tuba.erkoc@atlastrafo.example.com | Tuba Erkoç | isg | İSG uzmanı |
| alper.cinar@atlastrafo.example.com | Alper Çınar | admin | Sistem yöneticisi |
