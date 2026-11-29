# Postman ile backend testi

Bu test ekranı tamamen atlar. Supabase'in ürettiği backend adreslerine (PostgREST RPC ve tablo okumaları, Auth) doğrudan HTTP isteği atar. Amaç, iş kurallarının, yetkinin, görevler ayrılığının ve satır bazlı yetkinin (RLS) **ekrandan bağımsız olarak veritabanında** korunduğunu göstermektir.

- **Tarih:** 29 Kasım 2026
- **Ortam:** yalnızca yerel Supabase (Docker). Sunum projesine (atlas-pdks-sunum) bağlanılmadı.
- **Kod:** `main` + PR #119 (T-55, T-73); `supabase db reset` ile 83 migration ve seed.
- **Araç:** Newman 6.2.3 (Postman'in komut satırı hâli).

## Sonuç

| | Sayı |
|---|---|
| Klasör | 7 |
| İstek | 43 |
| Kontrol (assertion) | 85 |
| Başarısız | **0** |
| Ortalama cevap süresi | 30 ms (en uzun 136 ms) |
| Toplam süre | 3,7 sn |

Koleksiyon art arda iki kez çalıştırıldı; ikisinde de 85 / 85.

| Klasör | Ne gösteriyor? | İstek |
|---|---|---:|
| 0. Hazırlık | Altı rol (İK, amir, güvenlik, yönetici, İSG, admin) gerçek Supabase Auth girişiyle anahtar (JWT) alır; yanlış şifre reddedilir; testlerde kullanılacak kayıt numaraları okunur | 10 |
| 1. Giriş yapmamış istek | Oturumsuz istek hiçbir tabloyu okuyamaz, hiçbir fonksiyonu çalıştıramaz (HTTP 401, `42501`) | 4 |
| 2. Yetkili işlemler | İK izin girer ve iptal eder (izin silinmez; iptal eden, zaman ve neden kayıtlı), İK arıza girer, İSG sağlık muayenesi girer, admin ayar değiştirir | 6 |
| 3. Yetkisiz rol | Amir ve güvenlik izin giremez, admin çalışan kaydına karışamaz, yönetici arıza giremez, İSG ayar değiştiremez, İK geçici kart veremez, amir ay kilitleyemez ("Bu işlem için yetkiniz yok.") | 7 |
| 4. Görevler ayrılığı | İK kendi iznini, İSG kendi belgesini giremez; admin kendi hesabını değiştiremez | 3 |
| 5. RLS | Amir yalnızca kendi departmanını görür; izin tablosunu göremez, izin görünümünde tür yalnızca "izinli" (rapor = sağlık bilgisi gizli); güvenlik ve admin gün kayıtlarını, admin çalışan tablosunu göremez; yönetici okur | 9 |
| 6. Yeni kurallar | T-55: ileri tarihli ve ters sıralı arıza reddedilir. T-73: güvenlik görevlisi üst amir yapılamaz, üst amir döngüsü kurulamaz | 4 |

## Rapor için özet paragraf

> Backend, ekran kullanılmadan Postman koleksiyonuyla doğrudan HTTP üzerinden test edilmiştir. Altı kullanıcı rolüyle Supabase Auth üzerinden gerçek giriş yapılarak 43 istek gönderilmiş ve 85 kontrolün tamamı başarılı olmuştur. Testler; oturumsuz isteklerin reddedildiğini, her rolün yalnızca kendi işlemlerini yapabildiğini, kimsenin kendi kaydında işlem yapamadığını (görevler ayrılığı) ve satır bazlı güvenlik (RLS) sayesinde örneğin amirin yalnızca kendi departmanını gördüğünü ve çalışanların sağlık bilgisi niteliğindeki izin türüne erişemediğini göstermiştir. Kurallar veritabanında uygulandığı için ekran atlansa da delinememektedir.

## Dosyalar

| Dosya | Ne? | Git'te mi? |
|---|---|---|
| `postman/atlas_trafo.postman_collection.json` | Koleksiyon (Postman'e içe aktarılır) | ✅ |
| `postman/ortam.ornek.json` | Ortam şablonu: `url`, `anahtar`, `sifre` boş | ✅ |
| `postman/ortam.yerel.json` | Yerel ortam: adres, yayınlanabilir anahtar, demo şifresi | ❌ `.gitignore` |
| `postman/sonuc/` | Newman'ın JSON raporu | ❌ `.gitignore` |
| `scripts/postman_koleksiyon.mjs` | Koleksiyonu üretir. **Koleksiyon elle değil buradan değiştirilir** | ✅ |
| `scripts/postman_yerel_hazirla.mjs` | Yerelde demo hesaplarını açar, bağlar, `ortam.yerel.json`'u yazar | ✅ |

Koleksiyonda gizli bilgi yoktur: adres, anahtar ve şifre ortam dosyasından `{{url}}`, `{{anahtar}}`, `{{sifre}}` olarak gelir.

## Yerelde çalıştırma

Gerekenler: Docker, Supabase CLI, psql, Node.js.

1. Yerel veritabanını temiz kurun (bütün yerel veri silinir, seed yeniden yüklenir):
   ```bash
   supabase db reset --local
   ```
2. Demo hesaplarını açın ve ortam dosyasını üretin. Şifre her seferinde rastgele üretilir, ekrana yazılmaz. Betik adres yerel değilse durur:
   ```bash
   node scripts/postman_yerel_hazirla.mjs
   ```
3. Koleksiyonu çalıştırın:
   ```bash
   npx newman@6.2.3 run postman/atlas_trafo.postman_collection.json -e postman/ortam.yerel.json
   ```

**Postman uygulamasında:** Import → `postman/atlas_trafo.postman_collection.json` ve `postman/ortam.yerel.json`. Sağ üstten ortam seçilir, koleksiyonda **Run** ile sırayla çalıştırılır. "0. Hazırlık" klasörü önce çalışmalıdır; giriş anahtarlarını ve kayıt numaralarını o yazar.

**Veri:** Koleksiyon yerel veritabanına yazar: bir arıza, bir İSG belgesi, ayar geçmişine bir satır ve İK'ya bir "ayar değişti" uyarısı. Girdiği izni kendisi iptal eder. Bu yazılar tekrar çalıştırmaya engel değildir; temiz başlangıç için 1. adım tekrarlanır.

## Sunum projesinde çalıştırma (yalnızca Fırat'ın onayıyla)

Koleksiyon aynıdır; yalnızca ortam dosyası değişir (`ortam.ornek.json` kopyalanır, `url`, `anahtar` ve `sifre` Fırat'ın Postman'ine girilir, repoya girmez). Dikkat:
- Koleksiyon sunum projesine de **yazar** (yukarıdaki dört kayıt). Demo verisine dokunmamak için yalnızca okuyan klasörler (0, 1, 3, 4, 5, 6) seçilerek çalıştırılabilir; 3, 4 ve 6'daki istekler zaten reddedildiği için hiçbir şey yazmaz.
- 6. klasör, #119'un migration'ları sunum projesine uygulanmadan geçmez.

## Kapsam ve sınırlılıklar

- 34 ekran fonksiyonunun 10'u çağrıldı. Bütün fonksiyonların yetkili / yetkisiz / oturumsuz çağrıları 22 Kasım'da betikle yapıldı (`docs/endpoint_testi.md`, 273 istek); bu koleksiyon onun yeniden çalıştırılabilir, raporda gösterilebilir bir alt kümesidir.
- Gece işine bağlı akışlar (amir sorusu, İK kararı, ay kilidi) yoktur: seed gün kaydı üretmez, gece işi önce çalıştırılmalıdır.
- Yük testi değildir; her istek bir kez gönderilir.
