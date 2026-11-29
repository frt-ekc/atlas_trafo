# Yük testi

Sistem önce firmanın **gerçek ölçeğinde**, sonra büyüme payını görmek için **10 kat veriyle** ölçüldü. Ölçülenler: gece işinin süresi, ekranların okuduğu sorguların süresi ve aynı anda çok kullanıcı varken cevap süresi.

- **Tarih:** 29 Kasım 2026
- **Ortam:** yalnızca yerel Supabase (Docker Desktop, Windows 11, tek bilgisayar). Sunum projesine (atlas-pdks-sunum) bağlanılmadı.
- **Kod:** `main` + #119 + #120 (T-24 düzeltmesinden **önce**).
- **Veri:** Ekim 2026, sentetik (`scripts/sentetik_veri.mjs`, tohum 20261001) + seed. Bütün veri sahtedir.

## Ölçekler

| | Gerçek ölçek | Yük testi (10 kat) |
|---|---:|---:|
| Çalışan (aktif) | 263 (254) | 1.946 (1.856) |
| Vardiya planı | 5.338 | 38.908 |
| PDKS okutması | 10.404 | 75.393 |
| Kanıt kaydı (kapı, yemekhane, servis) | 20.147 | 154.877 |
| Ekim'in gece işi sonrası: gün kaydı / düzeltme / soru / uyarı | 3.730 / 109 / 25 / 204 | 37.300 / 1.090 / 295 / 2.117 |

Gerçek ölçek: seed (76 kişi) + 187 kişilik sentetik veri; Atlas Trafo'nun büyüklüğü (180–200). Yük testi: `supabase/scripts/yuk_testi_cogalt.sql` her sentetik çalışanı 9 kez kopyalar (çalışan, kart, plan, izin, İSG belgesi, okutmalar). Kopyalar aynı departmanlardadır, yani departmanlar ve amirin ekibi de 10 kat büyür. Kopyaların okutmaları k × 13 saniye kaydırılır; böylece sahte "kart paylaşımı" uyarısı üretmezler.

## 1. Gece işi

Ekim'in 1–30'u psql'den, pg_cron'un yaptığı gibi gün gün çalıştırıldı (süre sınırı yok). Süre, `gece_isi` tablosundaki başlangıç ve bitiş zamanından alındı.

| | Gerçek ölçek | Yük testi | Kat |
|---|---:|---:|---:|
| 30 gün toplam | 54 sn | 2.369 sn (39,5 dk) | 44 |
| İş günü, ortanca | 2,8 sn | 92,6 sn | 33 |
| En uzun gün | 4,5 sn | 246,6 sn | 55 |
| Hafta sonu / tatil günü | 1,0–1,6 sn | 0,8–5,3 sn | — |
| Sonuç | 30 / 30 başarılı | 30 / 30 başarılı | |

- **Doğruluk:** İki ölçekte de bütün günler hatasız işlendi; yük testinde gün kaydı, düzeltme, soru ve uyarı sayıları tam 10 kat (veri 10 kat olduğu için beklenen).
- **Süre çalışan sayısından çok daha hızlı büyüyor:** çalışan 7,4 kat (263 → 1.946), iş günü süresi 33 kat. Bu, T-24'teki bulguyu doğrular: "bu kart kimin?" sorusu (`okutma_sahibi`) okutma başına bir kez değil, *planlı çalışan × penceredeki okutma* kadar soruluyor.
- **Günden güne dalgalanma:** yük testinde iş günleri 40–247 sn arasında. En uzun gün (6 Ekim), veritabanının diske büyük bir yazmasıyla (checkpoint, 150 sn) çakıştı. Veri biriktikçe sürekli bir artış görülmedi.
- **Ekrandaki düğme (8 sn sınırı):** 31 Ekim düğmenin yolundan (İK oturumu, HTTP `gece_isi_tetikle`) çalıştırıldı: gerçek ölçekte 0,47 sn, yük testinde 3,9 sn, ikisi de başarılı. Ama 31 Ekim Cumartesi, planlı vardiya yoktu. İş günü yük testinde 40 sn'nin altına hiç inmediği için düğmeyle çalıştırılan bir iş günü 8 sn sınırına takılır (T-24'ün eski ölçümü: 7,9–11 sn'de kesildi).
- **Gece cron'u için:** yük testinde bir gece 1,5–4 dk sürer; gece için sorun değildir.

## 2. Ekran sorguları

Ekranların okuduğu tablo ve görünümler, rolün oturumuyla HTTP üzerinden, **bütün sayfalar** (sayfa başına en çok 1.000 satır; ekran da sayfa sayfa okur). 5 tekrarın ortancası.

| Rol | Ekran | Gerçek: satır / ms | Yük testi: satır / ms |
|---|---|---:|---:|
| amir | Departmanlar: departman özeti | 2 / 21 | 2 / 123 |
| amir | Departmanlar: esnek mesai | 0 / 10 | 0 / 83 |
| amir | Çalışanlar listesi | 85 / 9 | 670 / 11 |
| amir | Ekibin Ekim gün kayıtları | 1.265 / 23 | 12.650 / 834 (13 sayfa) |
| amir | Sorularım (açık) | 0 / 5 | 0 / 5 |
| İK | Departmanlar: departman özeti | 19 / 20 | 19 / 128 |
| İK | **Puantaj: canlı puantaj (Ekim)** | 180 / 52 | **zaman aşımı (8.014 ms, HTTP 500, `57014`)** |
| İK | Uyarılar (görülmemiş) | 204 / 45 | 2.117 / 1.059 (3 sayfa) |
| İK | Sorular (bütün açıklar) | 25 / 4 | 295 / 10 |
| İK | Bir günün bütün gün kayıtları | 176 / 6 | 1.760 / 27 |
| İK | Düzeltmeler | 109 / 29 | 1.090 / 575 |
| yönetici | Departmanlar: departman özeti | 19 / 18 | 19 / 127 |
| yönetici | Çalışanlar listesi | 263 / 5 | 1.946 / 18 |

- **Gerçek ölçekte** bütün ekranlar 60 ms'nin altında.
- **Yük testinde yeni bulgu (Y-1):** İK'nın **Puantaj** sayfasının okuduğu canlı puantaj görünümü (`v_puantaj_canli`) 2.000 çalışanda 8 sn'lik süre sınırına takılıyor; sayfa açılmaz. Gerçek ölçekte 52 ms. 10 kat veride en az 150 kat yavaşlama: görünüm çalışan başına ayın günlerini yeniden hesaplıyor. Ay kilitlendikten sonra puantaj `puantaj_satiri`'ndan okunur; sorun yalnızca kilitlenmemiş ayın canlı görünümünde. Firmanın gerçek büyüklüğünde sorun yok.
- Uyarılar (1,1 sn) ve düzeltmeler (0,6 sn) satır sayısıyla birlikte büyüyor; sınırın altında.

## 3. Eşzamanlı kullanıcı

N sanal kullanıcı (İK, amir, yönetici dönüşümlü) 30 sn boyunca art arda, yukarıdaki listeden rastgele bir ekran sorgusunun ilk sayfasını ister.

| | Gerçek: 25 kullanıcı | Gerçek: 100 kullanıcı | Yük: 25 kullanıcı | Yük: 100 kullanıcı |
|---|---:|---:|---:|---:|
| İstek | 9.396 | 7.751 | 901 | 685 |
| İstek / sn | 312 | 157 | 24 | 17 |
| p50 | 68 ms | 215 ms | 457 ms | 2.631 ms |
| p95 | 173 ms | 817 ms | 1.864 ms | 9.188 ms |
| p99 | 235 ms | 1.241 ms | 3.189 ms | 10.104 ms |
| Hata | 0 | 25 bağlantı (%0,3) | 28 zaman aşımı (%3,1) | 36 zaman aşımı + 77 bağlantı havuzu (%16,5) |

**p50 / p95 / p99:** isteklerin %50'si, %95'i ve %99'u bu süreden kısa sürdü.

- **Gerçek ölçekte** 25 eşzamanlı kullanıcı rahat (p95 173 ms, hata yok). Sistemde 25 kullanıcı hesabı var; hepsi aynı anda çalışsa bile cevaplar 0,2 sn civarında. 100 eşzamanlı kullanıcıda p95 0,8 sn; 25 bağlantı hatası Windows / Docker ağ katmanından (`ECONNRESET`), veritabanından değil.
- **Yük testinde** 25 kullanıcının hataları neredeyse tamamen Y-1'den (puantaj sorgusu). 100 kullanıcıda veritabanı bağlantı havuzu doluyor (`PGRST003 Timed out acquiring connection from connection pool`): yavaş sorgular bağlantıları tutuyor, sıradakiler bekliyor.

## Sonuç

> Sistem firmanın gerçek ölçeğinde (yaklaşık 190 çalışan) bütün ölçümlerde rahattır: gece işi günde 3 sn, ekranlar 60 ms altında, 25 eşzamanlı kullanıcıda isteklerin %95'i 0,2 sn altında ve hatasız. Firmanın 10 katı veriyle yapılan yük testinde gece işi doğru çalışmaya devam etmiş, ancak iş günü süresi 33 kat artarak 1,5 dakikaya çıkmıştır (gece için sorun değil; ekrandaki düğmenin 8 sn sınırını aşar, T-24). Aynı ölçekte İK'nın canlı puantaj ekranı süre sınırına takılmış (Y-1) ve 100 eşzamanlı kullanıcıda bağlantı havuzu dolmuştur. Bu iki nokta, firma büyüdüğünde iyileştirilmesi gereken yerler olarak belirlenmiştir.

| Bulgu | Önem | Durum |
|---|---|---|
| T-24 · Gece işi süresi çalışan sayısından hızlı büyüyor; düğme 8 sn'yi aşar | Orta | Düzeltme ayrı PR'da (okutmanın sahibi bir kez) |
| Y-1 · Canlı puantaj görünümü 2.000 çalışanda zaman aşımı | Orta (gerçek ölçekte yok) | Açık: kilitlenmemiş ayın puantajı için özet tablo ya da gün kaydından hesap; firma büyürse |
| Y-2 · 100 eşzamanlı kullanıcıda bağlantı havuzu doluyor | Düşük | Y-1 ve yavaş sorgular düzelince yeniden ölçülmeli |

## Sınırlılıklar

- Yük üreten betik, veritabanı ve Supabase servisleri **aynı bilgisayarda** çalıştı; yüksek eşzamanlılıktaki yavaşlamanın bir kısmı bilgisayarın kendisinden gelir. Bulut ortamında sonuçlar farklı olabilir.
- 10 kat veri kopyalama ile üretildi: kişilerin davranışı (geç kalma, eksik okutma oranları) gerçek ölçekle aynı, departmanlar 10 kat büyük. Gerçek 2.000 kişilik bir firmada departman sayısı da artardı; amirin ekibi bu kadar büyümezdi.
- Gece işi Ekim için bir kez ölçüldü; günden güne dalgalanma (40–247 sn) diske yazma gibi arka plan işlerinden etkilenebilir.
- Düğmenin HTTP denemesi hafta sonuna (31 Ekim) denk geldi; iş günü için düğme süresi doğrudan ölçülmedi, psql süresinden çıkarıldı.

## Tekrarlama

Gerekenler: Docker, Supabase CLI, psql, Node.js. Bütün adımlar yalnızca yerel veritabanında çalışır; betikler adres yerel değilse durur.

```bash
node scripts/sentetik_veri.mjs                         # 180 kişilik Ekim verisi (veri/sentetik/)
supabase db reset --local                              # yerel veri silinir, seed yeniden yüklenir
psql "$YEREL_DB_URL" -v ON_ERROR_STOP=1 -f veri/sentetik/yukle.sql
# Yalnızca yük testi için (10 kat):
psql "$YEREL_DB_URL" -v ON_ERROR_STOP=1 -v kat=10 -v onay=yerel -f supabase/scripts/yuk_testi_cogalt.sql
node scripts/postman_yerel_hazirla.mjs                 # demo hesapları ve postman/ortam.yerel.json
node scripts/yuk_testi.mjs --etiket gercek             # ya da --etiket yuk; sonuç veri/yuk_testi/<etiket>.json
```

`--gece-psql-atla` (günler daha önce işlendiyse yalnızca süreleri okur), `--vu 25,100`, `--sure 30` seçenekleri vardır. Yük testinde gece işi yaklaşık 40 dakika sürer.
