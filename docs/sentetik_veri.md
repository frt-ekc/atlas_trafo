# Sentetik veri seti (180 çalışan, Ekim 2026)

Bilgi işlemden gerçek veri alınamadığı için, sistemi firmanın gerçek ölçeğinde denemek üzere **sahte ama gerçeğe benzeyen** bir veri seti üretilir. Hiçbir satır gerçek Atlas Trafo verisi değildir.

`supabase/seed.sql` (76 kişi, 31 senaryo, Kasım) olduğu gibi kalır; bu veri seti onun **üstüne** Ekim ayını ekler. Demo kişileri 4 haneli (1001), sentetik çalışanlar 8 haneli (20180214) sicil taşır; ikisi çakışmaz.

## Üretme

```bash
node scripts/sentetik_veri.mjs                                   # Ekim 2026, tohum 20261001
node scripts/sentetik_veri.mjs --bas 2026-09-01 --bit 2026-09-30 # başka bir ay
```

JSON istenirse ardından `node scripts/sentetik_json.mjs` çalıştırılır: her servis için bir dosya `veri/sentetik/json/` altına yazılır ve her dosyada `"veri_turu": "sentetik"` etiketi bulunur.

Çıktı `veri/sentetik/` klasörüne yazılır (git'e girmez, ~12 MB). Aynı tohumla her çalıştırma birebir aynı dosyaları üretir; bu yüzden repoya yalnızca betik girer. `veri/sentetik/ozet.md` neyin kaç adet üretildiğini gösterir.

| Dosya | İçerik |
|---|---|
| `calisanlar.csv` | sicil, ad, soyad, departman, yaka, vardiya düzeni, işe giriş / çıkış, kart, servis hattı |
| `kartlar.csv` | Asıl kartlar ve geçmişte iptal edilenler (kayıp, yenilendi, işten çıkış) |
| `vardiya_plani.csv`, `izinler.csv`, `isg_belgeleri.csv`, `gecici_kart_zimmet.csv` | Gece işinin girdileri |
| `okutma/<kaynak>_<YYYYMMDD>.csv` | Her kaynak için günlük dosya; **Veri Aktarımı ekranının biçimi** (`okuyucu;kart_no;zaman;yon`) |
| `okutma/dosyalar.csv` | Dosya listesi, satır sayısı ve SHA-256 özeti |
| `yukle.sql` | Hepsini tek işlemde yükleyen psql betiği |

## Yükleme (önce seed yüklü olmalı)

```bash
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f veri/sentetik/yukle.sql
```

Sonra Ekim'i gece işinden geçirin (psql'den; `gece_isi_tetikle` İK oturumu ister, burada çalışmaz):

```sql
select g::date, pdks.gece_isi_calistir(g::date)
from generate_series(date '2026-10-01', date '2026-10-31', interval '1 day') g;
```

Betik tek işlemdir: hata olursa hiçbir şey yazılmaz. İkinci kez çalıştırılırsa yazmadan durur. Canlı Supabase'e yüklemek Fırat'ın onayıyla yapılır; önce yerelde denenir.

## Seed'siz canlı kurulum (`--kurulum`)

```bash
node scripts/sentetik_veri.mjs --kurulum --bas 2026-10-01 --bit 2026-11-29   # ilk kurulum (30 Kasım)
node scripts/sentetik_veri.mjs --kurulum --bas 2026-10-01 --bit 2026-12-05   # ikinci kurulum (6 Aralık)
```

Seed'in 4 haneli demo kişileri olmadan (Elif Şen ve Ahmet Er burada İnsan Kaynakları departmanındadır), boş veritabanına yüklenecek bütün veriyi üretir. Çıktı `veri/kurulum/` klasörüne yazılır. `--kurulum` verilmezse betiğin çıktısı eskisiyle birebir aynıdır.

- **Önce** `supabase/canli/kurulum.sql` (yalnızca yapı) yüklenir, sonra `veri/kurulum/yukle.sql`. Adımlar: `docs/canli_kurulum.md`.
- **Kadro:** sisteme giren 25 kişi (`scripts/kadro.mjs`) departmanlarının mevcuduna dahildir; toplam yine 180 çalışan (+ geçmişte ayrılmış pasifler). 8 haneli sicil, kart, plan, okutma ve hata oranları diğerleriyle aynıdır; yalnızca bilerek devamsız gün konmaz. Sicilleri sabit tohumla üretilir: `--tohum` ya da tarih değişse de aynı kalır.
- **`kullanicilar.csv`:** e-posta, rol, sicil. `yukle.sql` çalışanlardan sonra kullanıcıları, üst amir zincirini, departman amirlerini, Bobinaj vekilini ve bölge yetkilerini kurar.
- **Girenler:** izin ve planı İK uzmanı (kendi kaydını İK müdürü), İSG belgesini İSG uzmanı, geçici kartı güvenlik görevlisi girer; kimse kendi kaydında işlem yapmaz.
- **Arife:** 28 Ekim'de çalışma 13:00'te biter, 13:00'te ya da sonra başlayan vardiyaya gelinmez (T-28).
- **Son gün:** üretim hep 7 Aralık'a kadar yapılır, okutmalar `--bit`'te kesilir. Bu yüzden ortak günler birebir aynıdır ve vardiya planları 7 Aralık dahil hazırdır. `--bit`'ten sonrasına dosya, zimmet, rapor ve mazeret izni yazılmaz; önceden girilmiş yıllık izin kalabilir.
- **Yazılı fazla mesai onayı:** çalışanların ~%90'ında (164), 5 Ocak 2026 imzalı; 2026'da girenlerde işe giriş tarihli.
- **Kontrol bloğu:** `yukle.sql` sonunda; tutmazsa bütün yükleme geri alınır.
- **Geçici kart havuzu:** GK-10 … GK-39 hepsi `gecici_kart` tablosuna girer (zimmetsiz okutma senaryosu için).

### Kasım ay farkı (yalnızca `--kurulum` ve `--demo`)

Personeli aya göre karşılaştıran ekranda bir fark görülsün diye Kasım'ın hata oranları Ekim'den farklıdır. Fark tek yönlü değildir: bazı göstergeler hafif kötüleşir, bazıları iyileşir. Kasım'ın hedef oranı, **Ekim'de gerçekleşen** oranın katsayıyla çarpımıdır (Kasım'ın kendi rastgele başlangıcı sonucu tek yöne itmesin diye):

| Durum | Katsayı | Yön | Gerekçe (kurgu) |
|---|---:|---|---|
| Haber vermeden gelmeme | ×1,2 | hafif kötüleşme | Grip mevsimi başlıyor |
| Geç kalma | ×1,15 | hafif kötüleşme, departmana göre değişir | Sabahlar karanlık, yağmurlu trafik |
| Erken çıkış | ×0,75 | iyileşme | Ekim'deki bayram öncesi erken çıkışlar yok |
| Vardiya sonrası kalma | ×1,4 | artış | Yıl sonu sevkiyatları |
| PDKS girişi eksik | ×0,6 | iyileşme | Ekim sonu "kartını okut" duyurusu |
| PDKS çıkışı eksik | ×0,7 | iyileşme | Aynı duyuru |

- **Departman farkı (geç kalma):** Aktif Kısım ve Montaj ×0,6 ve Boyahane ×0,5 (yeni amirle düzelme), Kazan İmalat ×1,6 (vardiya değişikliği), Depo ×1,3. Diğerleri ×1.
- **Kişisel eğilim:** çalışanların ~%15'i Kasım'da kötüleşir, ~%15'i iyileşir, kalanı Ekim'deki gibidir. Haber vermeden gelmeme, geç kalma ve erken çıkışı etkiler; ortalaması 1'e çekildiği için genel oranı kaydırmaz. Kişi bazlı karşılaştırmada "kötüleşenler / iyileşenler" listesi böyle oluşur. Eğilim kendi üreteciyle (tohum + 3) çekilir.
- **Sonuç (varsayılan tohum, `ozet.md`):** geç kalma %2,81 → %3,40, haber vermeden gelmeme %0,19 → %0,25, vardiya sonrası kalma %0,48 → %0,76; erken çıkış %0,94 → %0,67, PDKS girişi eksik %1,02 → %0,90, PDKS çıkışı eksik %1,36 → %1,10.
- **Nasıl uygulanır:** veri önce eskisi gibi üretilir; sunum senaryoları ve demo seçimi de bu veriye göre yapılır. En sonda Kasım günlerinin bir kısmı kendi üreteciyle (tohum + 4) değiştirilir: okutma saati kaydırılır, unutulmuş PDKS okutması tamamlanır ya da gün devamsıza çevrilir. Haber vermeden gelmeme ve vardiya sonrası kalma yalnızca artar.
- **Dokunulmayanlar:** senaryo kişileri ve günleri, arıza günleri, geçici kartlı ve esnek günler, demoda "temiz çalışan" seçilebilecek herkes. Bu yüzden **Ekim, Aralık, sunum senaryoları ve 7 Aralık demo dosyaları birebir aynı kalır** (dosya dosya karşılaştırıldı); yalnızca Kasım'ın okutma dosyaları değişir.
- **Sayılar:** `ozet.md` içindeki **Aylara göre** tablosu her ayın adedini ve planlı kişi-güne oranını verir. Aylar iş günü sayısı bakımından farklıdır (29 Ekim tatil, 28 Ekim arife); karşılaştırmada adet yerine oran kullanılmalıdır.
- Seed'li mod (`--kurulum` ve `--demo` verilmezse) etkilenmez.

### Departmana göre haber vermeden gelmeme (yalnızca `--kurulum` ve `--demo`)

Ana üretimde haber vermeden gelmeme çok seyrektir (%0,3). Kurulumdan sonra bu günlere İK karar verse bile departmanların devam oranı %99,5'in üstünde kalıyordu. Devam raporu bir şey göstersin diye Ekim ve Kasım'a departmana göre ek gelmeme günleri konur. Kararı `scripts/karar_betigi.mjs` verir (bkz. `docs/canli_kurulum.md`).

| Departman | Oran (planlı kişi-güne göre) |
|---|---:|
| Üretim hatları (Bobinaj, Aktif Kısım ve Montaj, Kazan İmalat, Nüve Dizme, Boyahane) | %5 |
| Diğer mavi yaka (Depo, Kalite, İdari İşler, Bakım) | %3 |
| Beyaz yaka | %2 |

- **Kurallar:**
  - Her departmanda her dönemde (Ekim, 1–15 Kasım, 16–30 Kasım) en az 1 gün olur.
  - Bir kişide ardı ardına en çok 2 gün olur.
  - Gün, kişinin bütün okutmaları kaldırılarak oluşur. Gece işi o gün için "hiç okutma yok" sorusu açar.
- **Nasıl uygulanır:** Ana üretim, sunum senaryoları, demo seçimi ve Kasım ay farkı bittikten **sonra** çalışır. Kendi üretecini (tohum + 5) kullanır. Yalnızca olağan günlere dokunur: hatası, geçici kartı, arızası ya da arifesi olmayan günler. Ay farkının değiştirdiği günlere de dokunmaz.
- **Dokunulmayanlar:**
  - Kadro (hesabı olan 25 kişi).
  - Sunum ve demo senaryolarının kişileri, temiz çalışan adayları ve temiz 4 çalışan. `--kurulum`, demo kişilerini repodaki `demo/ozet.md`'den okur.
  - Aralık günleri.
- **Gün eklenemeyen departmanlar:** İK, İSG ve Üst Yönetim'de kadroda, senaryoda ya da demoda olmayan kimse yoktur. Bu departmanlar %100 kalır.
- **Karşılaştırma (1 Aralık 2026, eski ve yeni çıktı):**
  - Bütün CSV'ler ve 7 Aralık demo dosyaları birebir aynı: çalışan, kart, plan, izin, İSG, zimmet, kullanıcı, yazılı onay.
  - Okutmalarda yalnızca silme var, ekleme yok. `--bit 2026-12-05`'te 251 kişi-günün (Ekim 122, Kasım 129) bütün okutmaları kaldırıldı; yarım kalan gün yok.
  - Kadroya, senaryo ve demo kişilerine ve temiz 4 çalışana dokunulmadı.
  - Aralık'taki tek fark, 30 Kasım gece vardiyasının 1 Aralık 00:0x'teki çıkışları; bunlar o güne ait.

### Sunum senaryoları (yalnızca `--kurulum`)

Gerçek oranlarla neredeyse hiç oluşmayan durumlar, sunumda gösterilebilsin diye belirli kişilere ve günlere elle konur. Her biri dönemde 2–3 kez geçer; kişiler kadro dışındandır, mümkün olduğunca farklı departmanlardandır. Hangi kişide, hangi günde olduğu ve beklenen sonuç `veri/kurulum/ozet.md` içindeki **Sunum senaryoları** tablosundadır.

- **Ana veriyi değiştirmez:** senaryolar ana üretimden sonra, kendi üreteciyle (tohum + 2) uygulanır. Ana üretecin sırası bozulmadığı için senaryo dışındaki bütün kayıtlar (çalışan, kart, plan, izin, İSG, diğer okutmalar) senaryosuz sürümle birebir aynıdır. Aynı tohumla sonuç her seferinde aynıdır.
- **`--bit`'ten bağımsızdır:** günler Ekim ve Kasım'dan (ve 1–5 Aralık'tan) sabit aralıklarla seçilir; iki kurulumun ortak günleri aynıdır. `--bit 2026-11-29` kurulumunda Aralık günleri yoktur.
- **Seed'li mod etkilenmez:** `--kurulum` verilmezse çıktı eskisiyle birebir aynıdır.

| No | Durum | Nasıl konur | Beklenen (gece işinden sonra) |
|---|---|---|---|
| 1 | Geçici kart zimmetliyken asıl kart okutuldu | O gün geçici kartla gelir, öğlen yemekhanede asıl kartını okutur | `gecici_kart_cakisma` |
| 2 | Geçici kart iade edilmedi | Zimmet açık kalır; ertesi iş günü asıl kartıyla gelir | `gecici_kart_iade_edilmedi` ve ertesi gün `gecici_kart_cakisma` |
| 3 | Aynı ayda 3 kez kart unutma | Bir kişi Kasım'da 3 gün geçici kart alır | `sik_kart_unutma` |
| 4 | Zimmetsiz geçici kart okutması | GK-34 kimseye verilmeden PDKS-1'de okutulur | `gecici_kart_zimmetsiz`; okutma `bilinmeyen_kart` işaretlenir |
| 5 | İptal edilmiş (kayıp) kartla okutma | Önce eski kart, birkaç saniye sonra yeni kart okutulur | `iptal_kart_okutma` (İK); gün yeni kartla işlenir |
| 6 | Hiçbir çalışana ait olmayan kart | Tanımsız 10 haneli numara PDKS'de okutulur | Uyarı yok; okutma `bilinmeyen_kart` işaretlenir, kimseye yazılmaz |
| 7 | Vardiya uyuşmazlığı | Gündüzcü (08–17) ≈15:50–00:05 çalışır; ertesi gün de iş günüdür | Amir sorusu `vardiya_uyusmazligi` (öneri: Akşam 16–24) |
| 8 | Okuyucu arızası | PDKS-3 (Ekim) ve PDKS-2 (Kasım) bir gün 05:30–18:00 arası okutma göndermez; kapı kayıtları normal | `ariza_suphesi` ve otomatik arıza kaydı; günler kapı kanıtıyla düzeltilir, kapı vardiya başlangıcından sonraysa amire sorulur |
| 9 | İzinli günde okutma | İzinli bir günde vardiya saatlerinde kapı ve PDKS okutması | `izin_gununde_okutma`; gün izinli kalır |
| 10 | Cumartesi plansız çalışma | Ekim, Kasım ve **5 Aralık** Cumartesi ≈08:00–13:00 | `plansiz_gun_calismasi`; plansız gün kaydı ve fazla mesai havuzu |
| 11 | Günlük 11 saati aşan çalışma | 08:00 vardiyasında çıkış ≈20:45 (net ≈11 sa 45 dk) | `fm_gunluk_sinir_asildi` ve `fm_plansiz_calisma`, havuz |

Not: Gündüz vardiyasının okutma penceresi bitişten 4 saat sonra (21:00) kapanır. 11 saat senaryosunda çıkış bu yüzden 21:00'den öncedir; daha geç bir çıkış görülmez, gün "çıkış yok" sorusuna düşer.

**Doğrulama (29 Kasım 2026, yerel deneme veritabanları, seed'li veritabanına dokunmadan):** iki kurulum da (`--bit 2026-11-29` ve `--bit 2026-12-05`) kontrol bloğundan geçti, gece işi 60 / 66 gün `basarili`. 11 senaryonun hepsi beklenen uyarıyı ya da soruyu üretti. Toplamlar:

| | `--bit 2026-11-29` | `--bit 2026-12-05` |
|---|---:|---:|
| Okutma | 43169 | 48354 |
| Gün kaydı | 7304 | 8195 |
| Düzeltme | 286 | 304 |
| Soru | 40 | 44 |
| Havuz | 41 | 46 |
| Uyarı | 143 | 153 |

Yukarıdaki toplamlar Kasım ay farkından öncedir. **Kasım ay farkıyla doğrulama (30 Kasım 2026, `node scripts/demo_prova.mjs`, yerel `atlas_prova`):** 6 Aralık kurulumu kontrol bloğundan geçti, gece işi 66 / 66 gün `basarili`, 11 senaryonun beklenen uyarı ve soruları oluştu. Gece işinden sonra geç kalan gün Ekim %2,48 → Kasım %2,94, erken çıkan gün %0,91 → %0,64, otomatik düzeltme 136 → 116. Geç kalmada Kazan %2,9 → %5,7 ve Depo %2,6 → %4,8 kötüleşti; Boyahane %6,0 → %1,8 ve Kalite %2,6 → %1,3 iyileşti. Geç kalma + erken çıkış gününde 56 kişi kötüleşti, 53 kişi iyileşti, 69 kişi aynı kaldı.

## Demo dosyaları (`--demo`)

```bash
node scripts/sentetik_veri.mjs --demo
```

7 Aralık demosunun dosyalarını `demo/` klasörüne yazar; klasördeki eski dosyalar silinir. Dosyalar repoya girer. Demo sırası, senaryolar ve hesaplar: `docs/demo_akisi.md`.

- **Kurulumla aynı üretimdir.** `--kurulum` ile aynı kişiler, kartlar ve planlar üretilir, sunum senaryoları da konur. Üretim zaten 7 Aralık'a kadar yapıldığı için demo günü bu üretimin kendi günüdür. 6 Aralık kurulumuyla (`--bit 2026-12-05`) uyumludur; `--bit` 6 Aralık ya da sonrasıysa durur.
- **Yazılan dosyalar:**
  - `pdks_20261206.csv`, `kapi_20261206.csv`, `servis_20261206.csv`: yalnızca 7 Aralık 00:00 vardiyasına Pazar 23:xx'te girenler. Başka satır varsa üretim durur.
  - `pdks_`, `kapi_`, `yemekhane_`, `servis_20261207.csv`: 7 Aralık 23:59'a kadar. 8 Aralık sabahındaki çıkışlar yoktur; ekran bugünden ileri tarihli satırı kabul etmez.
  - `ozet.md`: yükleme sırası, senaryolar, hocaya özel çalışanlar ve satırları.
- **Olağan gün temizlenir:** 7 Aralık'ın rastgele hataları düzeltilir, ekranda yalnızca demo senaryoları görünür. Bunlar eksik PDKS okutması, mükerrer giriş, haber vermeden gelmeme, vardiya sonrası kalma, geçici kartlı gün ve Depo'nun Boyahane geçişidir. Kaç tanesinin temizlendiği `ozet.md`'de yazar. Geç kalma ve erken çıkış soru ya da uyarı üretmediği için olduğu gibi kalır.
- **Senaryolar:** 12 senaryo ve 4 temiz çalışan konur. Seçim, sunum senaryolarının üretecinin devamıyla yapılır. Senaryo kişileri kadro dışındandır (6. senaryo bilerek Montaj amiridir), o gün zamanında gelmiş olanlardan ve mümkünse farklı departmanlardan seçilir.
- **Temiz çalışan ölçütü:** dönem boyunca soru, uyarı ya da düzeltme üretecek günü olmamalı; izni, geçici kartı ve 2027 Ocak sonundan önce dolacak İSG belgesi de olmamalı.
- **Geçici kart senaryosu yoktur:** demoda güvenlik hesabıyla ekrandan canlı gösterilir.
- **`--kurulum` çıktısı değişmez.** Demo kodu yalnızca `--demo` ile çalışır. İSG belgelerinin üretimi demo seçimi için okutmalardan hemen sonraya alındı; ana üretecin sırası aynı kaldığı için 29 Kasım ve 6 Aralık kurulumlarının ve seed'li modun bütün dosyaları birebir aynıdır (dosya dosya karşılaştırıldı).

**Prova:** `node scripts/demo_prova.mjs` yerelde ayrı bir veritabanı kurar, 6 Aralık kurulumunu yükler, demo dosyalarını Veri aktarımı ekranının çağırdığı `pdks.dosya_yukle` ile yükler ve 7 Aralık gece işini çalıştırır. Ayrıntı ve beklenen özet: `docs/demo_akisi.md`.

## Gerçeğe benzerlik ölçütleri

| Alan | Nasıl üretildi |
|---|---|
| Sicil | 8 hane: işe giriş yılı (4 hane) + o yıl içindeki sıra no (4 hane), ör. `20180014` = 2018'de işe giren 14. kişi. Firma her yıl ~30 kişi işe alır, sıra her yılbaşı 0001'den başlar; ayrılanın numarası yeniden verilmez. Bu yüzden eski yıllarda numaralar seyrek (1999: 19990029, 2001: 20010003 …), son yıllarda sık (2026: 20260029, 20260030, 20260031) |
| Kart numarası | 10 haneli ondalık (125 kHz kartların üzerinde basılı biçim, ör. `0004817263`), tekil |
| Ad | Listeler `scripts/isimler.mjs`te (~650 ad). Kişinin doğum kuşağına göre seçilir: 1955–79 doğumluda Nevzat, Hanife, Nurten; 1980–94'te Serkan, Tuğba, Gözde; 1995 sonrası Furkan, Büşra, İrem. Her kuşakta yaygın adlar (Mehmet, Ayşe …) ortak; %7 çift ad (Mehmet Ali, Hatice Kübra) |
| Soyad | ~400 soyad: %55 en sık 60 soyaddan (Yılmaz ~%3), %45 uzun kuyruktan: Ege / İzmir yöresi (Zeybek, Ödemişli, Tireli), "-oğlu" ekli (Hacıoğlu, Terzioğlu) ve birleşik soyadları (Gökdemir, Akyıldız). Tanınmış ailelerle özdeşleşen soyadları kullanılmaz. Aynı ad-soyadlı farklı kişiler var (eşleşme sicille yapılmalı) |
| Doğum yılı | Yalnızca ad seçmek için üretilir, dosyaya yazılmaz (işe girişte mavi yaka 19–40, beyaz yaka 22–45 yaş; kimse 63 yaşını geçmez) |
| Cinsiyet | Mavi yakada ~%7, beyaz yakada ~%42 kadın (sütun olarak tutulmaz) |
| Kıdem | Üstel dağılım (mavi yaka ort. 6, beyaz yaka 8 yıl); dönem içinde 2 işe giriş, 2 işten çıkış; geçmişte ayrılmış 7 pasif çalışan |
| Departman büyüklüğü | 19 departman, 180 çalışan: 147 mavi / 33 beyaz yaka (Bobinaj 32, Montaj 30, Kazan 21, Nüve 17, Kalite 11, Depo 11, İdari 9, Boyahane 8, Bakım 8; beyaz yakada 2–6 kişi) |
| Vardiya | Bobinaj V1/V2/V3, Nüve-Kazan ve güvenlik 08-16/16-24/00-08 haftalık dönüşüm; Ar-Ge ve Satış'ın yarısı esnek |
| Tatil | 29 Ekim tatil (plan yok). 28 Ekim arife: üretilen veride tam gün çalışılır; 13:00 sonrası sistemde FM100 ya da havuz olur (`docs/veritabani.md`) |
| Saatler | Kişinin kendi alışkanlığı (hep erken gelen / son dakika gelen); servisle gelenler aynı sefer saatinde, birkaç saniye arayla okutur |
| Okuyucular | Seed'dekilere ek PDKS-3 (Kazan-Nüve atölyesi), KAPI-2 (personel kapısı), 5 servis hattı (Karşıyaka, Çiğli, Menemen, Kemalpaşa, Torbalı) |

## Bilerek konmuş hatalar (yaklaşık oranlar, kişi-gün başına)

| Durum | Oran | Beklenen |
|---|---|---|
| PDKS girişi eksik, kapı kaydı var | %1,2 | Gece işi kanıtla düzeltir (kapı geç ise amire soru) |
| PDKS çıkışı eksik, kapı kaydı var | %1,5 | Kapı saatiyle düzeltilir |
| Çıkışa dair hiçbir kayıt yok | %0,2 | Amire soru (`cikis_yok`) |
| Mükerrer giriş (4–50 sn arayla) | %0,8 | `mukerrer` işareti |
| Geç kalma (6–45 dk) / erken çıkış | %3 / %1 | Geç kalma, erken çıkış dakikası |
| Vardiya sonrası 30–120 dk kalma | %0,7 | Onaysız fazla mesai havuzu |
| Haber vermeden gelmeme | %0,3 | Amire soru (`hic_kayit_yok`), karar İK'da |
| Kart unutma → geçici kart (GK-10 … GK-33; GK-34 … GK-39 senaryolara ayrılmıştır) | %0,25 | Okutma çalışana yazılır |
| İzin (yıllık, rapor, mazeret, ücretsiz) | kişilerin ~%13'ü | Gün "izinli" |
| İSG belgesi dolmuş / 30 gün içinde doluyor | %1 / %2 | İSG uyarıları |
| Depo çalışanının Boyahane kapısından geçmesi | birkaç kez | `yetkisiz_bolge_okutmasi` |

Bu oranlar Ekim içindir; kurulumda Kasım'ın oranları farklıdır (yukarıda **Kasım ay farkı**). Kesin sayılar her üretimde `ozet.md` dosyasındadır.

## Bilerek yapılmayanlar

- **TC kimlik no, doğum tarihi, adres, telefon üretilmez.** Şemada yoktur ve PDKS için gerekmez (KVKK: veri en aza indirme).
- **Fazla mesai yazılı onayı üretilmez** (`--kurulum` hariç); bu yüzden vardiya sonrası kalanlar havuza düşer.
- Yeni çalışanların Kasım planı yoktur; Kasım ekranlarında yalnızca seed'in 76 kişisi işlenir.
