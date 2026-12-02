# Atlas Trafo PDKS Kayıt Düzeltme Sistemi

Bilişim Sistemleri Analizi ve Tasarımı dersi ekip projesi.
**Ekip:** Mehmet · Gökalp · Yusuf · Fırat · **Teslim:** 07.12.2026

> Gerçek bir şirket için tasarlandı. Repoda **yalnızca sahte (sentetik) veri** bulunur; gerçek Atlas Trafo verisi asla yüklenmez.

---

## 1. Ne yapar?

Atlas Trafo (İzmir, 180–200 çalışan, gece vardiyası dahil vardiyalı üretim) kartlı PDKS kullanıyor. Kart okutmayı unutma, mükerrer okutma, okuyucu arızası, gece vardiyası gibi nedenlerle kayıtlar hatalı oluyor ve İK bunları ay sonunda Excel'de elle düzeltiyor.

Bu sistem mevcut PDKS'yi **değiştirmez**, kayıtlarını alıp yanında çalışır:

1. PDKS, kapı, yemekhane ve servis kayıtlarını içe alır. Ham kayda hiç dokunmaz.
2. Hatalı ve eksik kayıtları bulur.
3. **Kanıt varsa** (kapı / yemekhane / servis kaydı) kaydı kendisi düzeltir.
4. **Kanıt yoksa** ertesi sabah amire sorar. Cevapsız soru 3 gün sonra üst amire ve İK'ya gider.
5. Her düzeltme kim / ne zaman / eski-yeni değer / gerekçe / dayanak ile **silinemeyen** bir tabloya yazılır.
6. Fazla mesaide yazılı onay, günlük 11 saat ve yıllık 270 saat sınırlarını denetler.
7. Ay sonunda İK ayı kilitler; bordroya hazır puantaj (gün ve dakika, NÇ / FM50 / FM100 / izin kodları) Excel olarak, ERP'ye aktarılacak icmal CSV ve XML olarak alınır.

### Temel kararlar
- **Çalışan aleyhine her karar İK'dadır** (KVKK m.11): devamsızlık, itirazın reddi, plansız fazla mesai. Sistem en fazla "şüphe" ya da "uyarı" üretir.
- Personel PDKS kartıyla tanınır.
- Çalışan isterse İK, sistemden kayıt dökümünü PDF olarak verir; itirazı amir ya da İK sisteme girer.
- **Kart unutana:** güvenlikten zimmetli **geçici kart**; o da yoksa amir onayı.
- Kilitli ay geri açılamaz; sonradan gelen düzeltme sonraki aya "fark satırı" olur.

Sorun–tablo eşlemesi (17 sorun): [docs/veritabani.md](docs/veritabani.md).

---

## 2. Teknoloji

| Katman | Teknoloji | Not |
|---|---|---|
| Veritabanı | **Supabase (PostgreSQL)** | `pdks` şeması, 39 tablo |
| İş kuralları | PostgreSQL fonksiyonları ve trigger'lar | Gece işi, düzeltme, görevler ayrılığı, ay kilidi veritabanının içinde çalışır; ekran atlansa bile kural delinemez |
| Giriş ve yetki | **Supabase Auth + RLS** | Roller: `amir`, `ik`, `guvenlik`, `yonetici`, `isg`, `admin`. Her kullanıcı yalnızca rolünün izin verdiği satırları görür |
| Frontend | **Next.js + TypeScript** | Tailwind CSS + shadcn/ui |
| Veri bağlantısı | supabase-js | Veritabanı fonksiyonları RPC ile çağrılır |
| CSV okuma | Papa Parse | PDKS, kapı, yemekhane, servis dosyaları |
| PDF döküm | @react-pdf/renderer | Çalışanın kayıt dökümü |
| Excel çıktısı | SheetJS | Bordroya hazır puantaj |
| Gece işi zamanlama | pg_cron | Her gece kendiliğinden çalışır; demoda ekrandaki butonla da tetiklenir |
| Test | SQL testleri (`supabase/tests`) | Testler sonda ROLLBACK ile iz bırakmaz |
| Backend (HTTP) testi | Postman koleksiyonu + Newman (`postman/`) | Ekranı atlayıp RPC ve RLS'yi doğrudan sınar; bkz. `docs/postman_testi.md` |
| Raporlama | Yönetici paneli + Excel / CSV / PDF çıktıları | Ayrı raporlama aracı kullanılmaz |
| Yayın | Yerel (`npm run dev`) | Proje canlıya alınmaz: demo yerel bilgisayardan açılır, veritabanı Supabase'deki sunum projesidir (atlas-pdks-sunum). Vercel'e yayın kapsam dışı |
| Kod | GitHub | |

### Neden bu teknolojiler?

| Karar | Neden | Neden diğerleri değil |
|---|---|---|
| **İlişkisel veritabanı** | Veri birbirine sıkı bağlı (çalışan → gün kaydı → düzeltme → itiraz) ve bordroya tutarlı gitmeli: yabancı anahtarlar, işlemler (transaction) ve JOIN / GROUP BY ile puantaj | NoSQL (MongoDB, Firebase) bütünlüğü uygulama koduna bırakır; gece işi gibi "ya hep ya hiç" işler zorlaşır |
| **PostgreSQL** | Satır bazlı yetki (RLS) yerleşik: KVKK gereği amirin yalnızca kendi ekibini görmesi veritabanında sağlanır. İş kuralları PL/pgSQL fonksiyon ve trigger'larıyla veritabanında; `timestamptz` ile İstanbul saati ve gece vardiyası; `pg_cron` ile gece işi; ücretsiz ve açık kaynak | MySQL'de RLS yok, kural her sorguda uygulama koduna yazılmalı (unutulan bir `WHERE` veri sızdırır). MS SQL Server'da RLS var ama lisans ücretli, bulutta barındırması pahalı |
| **Supabase (BaaS)** | PostgreSQL'in üstüne hazır backend: her fonksiyon otomatik REST adresi olur (PostgREST), giriş ve oturum (Auth) hazır ve RLS'ye bağlı (`auth.uid()`), ücretsiz bulut projesi, yerel Docker + CLI ile migration düzeni | Düz PostgreSQL'de API ve giriş sistemini ayrı bir backend sunucusunda (Express, Spring …) yazmak gerekirdi; 4 kişilik ekip ve kısa süre için fazla |
| **Ayrı backend sunucusu yok** | İş kuralı ve yetki veritabanında olduğu için ekran atlansa da (ör. Postman ile doğrudan istek) kural delinemez | Kural uygulama sunucusunda olsaydı sunucuyu atlayan her yol kuralı da atlardı |
| **Next.js + TypeScript** | Sayfalar ve sunucu işlemleri (`"use server"`) tek projede; gizli anahtar yalnızca sunucuda kalır; TypeScript yazım hatalarını derlemede yakalar | Ayrı bir React + Node projesi iki ayrı uygulama demek |

Bu yapı **sunucusuz (serverless) değildir**: veritabanı sürekli çalışan bir PostgreSQL sunucusudur; sunucuları biz değil Supabase yönetir. Doğru terim **BaaS (Backend as a Service)** ve **veritabanı merkezli mimaridir**.

---

## 3. Klasör yapısı

```
atlas_trafo/
├─ README.md
├─ CLAUDE.md                 # Claude Code için proje kuralları
├─ .env.example              # ortam değişkenleri şablonu (değersiz)
├─ docs/
│  ├─ veritabani.md          # veritabanı dokümanı ve ER diyagramı
│  ├─ ornek_veri.md          # örnek verideki kişiler, demo hesapları ve senaryolar
│  ├─ ekran_fonksiyonlari.md # ekranların çağırdığı RPC fonksiyonları (parametreler, örnekler)
│  └─ diyagramlar.md        # rapor diyagramları: AS-IS, TO-BE, Use Case, DFD
├─ supabase/
│  ├─ config.toml            # Supabase CLI ayarları
│  ├─ migrations/            # sıra numaralı veritabanı değişiklikleri (mevcutlar asla değiştirilmez)
│  ├─ seed.sql               # örnek (sahte) veri: Kasım 2026
│  ├─ scripts/               # canlı için salt-okunur kontrol sorguları (SQL Editor'da çalıştırılır)
│  └─ tests/                 # SQL kural testleri
└─ .github/workflows/        # PR yetki koruması
```

Next.js uygulaması eklendiğinde planlanan yapı:

```
├─ package.json
├─ app/                      # sayfalar: giriş, amir, İK, güvenlik
├─ components/               # arayüz bileşenleri (shadcn/ui)
└─ lib/supabase/             # tarayıcı ve sunucu için Supabase istemcileri
```

---

## 4. Veritabanı

`pdks` şemasında **39 tablo** (temel 24 + fazla mesai 2 + geçici kart 2 + puantaj kuralları 3 + İSG 4 + rol onayı 2 + plan geçmişi 1 + kilit izi 1). Ayrıntı ve ER diyagramı: [docs/veritabani.md](docs/veritabani.md).

| Grup | Tablolar |
|---|---|
| Kişiler ve organizasyon | kullanici (amir, İK, güvenlik, yönetici, İSG, admin), departman (mavi / beyaz yaka), calisan, kart, gecici_kart, gecici_kart_zimmet |
| Vardiya, izin, ayar | vardiya_tanim, vardiya_plani, izin, saatlik_izin, resmi_tatil, ayar, ayar_gecmisi |
| Ham veri (değiştirilemez) | aktarim, okuyucu, ham_okutma, kanit_kaydi, okutma_isareti |
| İSG | bolge, bolge_yetkisi, bolge_yetkisi_gecmisi, isg_belge (yalnızca geçerlilik tarihi) |
| İşleme | gece_isi, ariza, uyari |
| Gün, karar, düzeltme, dönem | gun_kaydi, amir_sorusu, itiraz, duzeltme, donem, donem_kilit_izi (değiştirilemez), puantaj_satiri, puantaj_kalemi |
| Fazla mesai | fazla_mesai_onayi, fazla_mesai_plani, fazla_mesai_inceleme (onaysız fazla mesai havuzu) |

**Veritabanının zorladığı kurallar:** ham kayıt, `duzeltme` ve `puantaj_satiri` değiştirilemez ve silinemez · `gun_kaydi` yalnızca `pdks.duzeltme_uygula()` ile değişir · devamsızlık ve itiraz reddi yalnızca İK · kilitli ay açılamaz · kimse kendi kaydında işlem yapamaz (görevler ayrılığı) · her kullanıcı yalnızca rolünün izin verdiği satırları görür (RLS).

| Migration | İçerik |
|---|---|
| `20261114000100_tablolar.sql` | Şema ve 24 tablo |
| `20261114000200_kurallar.sql` | Trigger'lar, fonksiyonlar, görünümler |
| `20261114000300_roller_ve_yetkiler.sql` | `pdks_uygulama` ve `pdks_gece_isi` rolleri (20261118030000'de kaldırıldı) |
| `20261114000400_varsayilan_ayarlar.sql` | Varsayılan ayarlar ve 4 vardiya |
| `20261115000500_fazla_mesai.sql` | Yazılı onay, plan, 11 / 270 saat sınırı |
| `20261117010000_kiosk_kaldir.sql` | Şema düzenlemesi: PIN alanları ve ilgili fonksiyonlar |
| `20261117020000_gecici_kart.sql` | Geçici kart ve zimmet, güvenlik rolü, geçici kart uyarıları |
| `20261118010000_sema_temizligi.sql` | Tablo açıklamaları ve ayar geçmişi düzenlemesi |
| `20261118020000_gorevler_ayriligi.sql` | Kullanıcı ↔ çalışan bağı, "kimse kendi kaydında işlem yapamaz" kuralları |
| `20261118030000_giris_ve_yetki.sql` | Supabase Auth bağlantısı, RLS politikaları, görünüm yetkileri |
| `20261118040000_ayar_al_yetkisi.sql` | `ayar_al()` sahibinin yetkisiyle çalışır, `authenticated` çalıştırabilir |
| `20261119010000_ekran_fonksiyonlari.sql` | Ekranların çağırdığı 22 RPC fonksiyonu (amir, güvenlik, İK) |
| `20261120010000_gece_isi.sql` | Gece işi, demo düğmesi, pg_cron zamanlaması |
| `20261121010000_puantaj.sql` | Ay kilidinde puantaj (`normal` + `fark` satırları) |
| `20261122010000_izin_iptal_ve_departman_ozeti.sql` | İzin iptali, yönetici paneli için departman özeti |
| `20261123010000_puantaj_kurallari.sql` | Tolerans 10/5 dk ve yuvarlama, onaysız fazla mesai havuzu, FM50 / FM100, gece çalışması, saatlik izin, puantaj kodları |
| `20261124010000_vardiya_kurallari.sql` | Yeni vardiyalar, esnek mesai, otomatik vardiya tanıma, mola (m.68) |
| `20261125010000_organizasyon_ve_roller.sql` | Mavi / beyaz yaka, `isg` ve `admin` rolleri, kullanıcı ve ayar yönetimi (admin) |
| `20261126010000_isg.sql` | Bölge yetkisi, İSG eğitimi / sağlık muayenesi geçerlilik tarihleri ve uyarıları (kapı kilitlenmez) |
| `20261127010000_bolge_yetkisi_izi.sql` | Bölge yetkisinin verilme / kaldırılma izi |
| `20261127020000_erp_aktarim.sql` | ERP aktarımı: kilitli ayın puantaj kodları (`v_puantaj_aktarim`) |
| `20261128010000_dosya_yukle_duzeltmesi.sql` | `dosya_yukle`: dosyanın SHA-256 özeti, doğru satır sayısı, satır satır sunucu denetimi |
| `20261129010000_esnek_kanit.sql` | Esnek mesaide PDKS girişi eksikse kanıt saati (kapı / servis + yürüme payı) doğrudan yazılır |
| `20261129020000_zimmet_cakisma_mesaji.sql` | Geçici kart zimmeti çakışınca hata, çakışan zimmeti söyler (kart, kişi, tarih, saat) |
| `20261130010000_ise_giris_cikis.sql` | İşe giriş ve işten çıkış (`calisan_ekle`, `isten_cikis_gir`; yalnızca İK); gece işi çalışanı tarihe göre süzer |
| `20261201010000_ay_kilidi_ve_aninda_hesap.sql` | Gün hesabı tek yerde (`gun_hesapla`); soru cevabı, İK kararı ve düzeltme günü hemen hesaplar; işlenmemiş planlı gün varken ay kilitlenmez |
| `20261201020000_kilit_ozeti.sql` | Onay bekleyen geriye dönük plan kilidi durdurur (zorla geçilir); `ay_kilitle` kilit özeti döner |
| `20261202010000_durum_duzeltmesi.sql` | Gün devamsız / izinli / raporlu yapılınca eski dakikalar temizlenir, gün "bekleyen" sayılmaz |
| `20261203010000_plan_onayi.sql` | Geriye dönük plan onayı: bekleyen / reddedilmiş plan kullanılmaz, onay günü düzeltir ya da işletir, kendi planını onaylama yok |
| `20261204010000_dosya_yukle_where.sql` | `dosya_yukle` ekrandan (HTTP) çalışır: WHERE'siz `UPDATE`'e koşul eklendi (T-31) |
| `20261205010000_istanbul_tarihi.sql` | "Bugün" İstanbul'a göre (`pdks.bugun()`; ekran ve pg_cron UTC oturumla çalışsa da) (T-45); yazılı onayın geri alınması her zaman kaydedilir (T-59) |
| `20261206010000_rls_hizi.sql` | Departmanlar ve Vardiya planı amirde zaman aşımına düşmez: 9 tablonun okuma politikaları oturumu sorgu başına bir kez denetler (T-104) |
| `20261207010000_ay_kilidi_zamani.sql` | Ay bitmeden kilitlenemez, zorla da (T-89); testler için `pdks.test_bugun` tarih ayarı (yalnızca doğrudan bağlantı) |
| `20261208010000_kullanici_cift_kayit.sql` | `kullanici` tablosunda çift kayıt yok (T-105): `izinli_mi` kalktı, amirin izni `izin` tablosundan okunur; `ad_soyad` çalışan kaydından gelir |
| `20261209010000_kodsuz_gun.sql` | Puantaja kodsuz girecek gün varken ay zorlamadan kilitlenmez; hata ve özet günleri adıyla söyler (T-90, T-101) |
| `20261210010000_ikinci_eskale.sql` | Soru amir → üst amir → İK: üst amir de cevaplamazsa İK'ya geçer; İK her açık soruya karar verir (T-39) |
| `20261211010000_cikmis_hesap.sql` | İşten ayrılan çalışanın hesabı yeniden açılamaz; açık kalsa bile oturum yok (T-71) |
| `20261212010000_ayar_sinirlari.sql` | Ayarlara aralık (`en_az` / `en_cok`) ve yasal sınır; mola sıralaması; puantajı etkileyen ayar değişince İK'ya uyarı (T-74) |
| `20261213010000_yukleyen.sql` | Dosyayı yükleyen kaydedilir (`aktarim.yukleyen_id`); yükleyenin kendi okutmasını içeren dosyada diğer İK'ya uyarı (T-13) |
| `20261214010000_rapor_gizliligi.sql` | Rapor gerekçesi amire gizli: amir düzeltmeleri `v_duzeltme_amir`'den okur (T-12) |
| `20261215010000_ik_karar_gerekcesi.sql` | İK'nın soru kararındaki gerekçe amire gizli; amir yalnızca sonucu görür (`amir_sorusu.ik_karari`) (T-106) |
| `20261216010000_ekran_metinleri.sql` | Ayar adı, kategorisi ve açıklaması; uyarı, soru ve gerekçe metinleri; süreler "sa dk" (yalnızca metin, kural değişmez) |
| `20261217010000_oturum_yardimcilari.sql` | Oturum yardımcıları (amirin departmanları / çalışanları) oturumu sorgu başına bir kez sorar; amir okumaları yeniden hızlı (T-108, T-104'ün devamı) |
| `20261218010000_cakisan_izin.sql` | Kesişen izin ve tam gün izinli güne saatlik izin reddedilir (T-47) |
| `20261219010000_cikis_okutma.sql` | İşten çıkış, çıkış gününden sonraki ham okutma varsa reddedilir (T-65) |
| `20261220010000_havuz_yazili_onay.sql` | Yazılı onay yokken havuzdan onaylanan fazla mesai işaretlenir, İK'ya uyarı yazılır (T-56) |
| `20261221010000_yillik_fazla_mesai.sql` | Yıllık 270 saate havuz ve tatil çalışması da sayılır; planda ret, havuzda işaret ve uyarı (T-57) |
| `20261222010000_arife.sql` | Arifede çalışma 13:00'te biter, sonrası FM100; 2026–2027 arifeleri (T-28) |
| `20261223010000_rol_onayi.sql` | İK / admin rolü iki adımlı (admin önerir, İK onaylar); hesap değişikliklerinin izi (T-72, T-33) |
| `20261224010000_plansiz_gun.sql` | Planı olmayan günde çalışma: İK'ya ve amire uyarı, süre havuzda (T-79) |
| `20261225010000_gecmis_izin.sql` | İşlenmiş güne girilen izin günü düzeltir, soruyu kapatır; İK düzeltmesi soruyu kapatır (T-46, T-40) |
| `20261226010000_gunluk_sinir.sql` | Havuz onayında günlük 11 saat aşılırsa kayıt işaretlenir, İK'ya uyarı yazılır; süre puantaja girer (T-58) |
| `20261227010000_plan_onayi_hesap.sql` | Gece işinden sonra onaylanan fazla mesai planı günü hemen yeniden hesaplar, havuzdaki karşılığını kapatır (T-61) |
| `20261228010000_gecmis_plan_talebi.sql` | Geçmiş güne fazla mesai planı talebi reddedilir; süre havuzdan İK kararıyla gelir (T-76) |
| `20261229010000_plan_gecmisi.sql` | Vardiya planı geçmişi (+1 tablo); İK geriye dönük değişikliği reddedince önceki plan geri gelir (T-49) |
| `20261230010000_saatlik_izin_iptal.sql` | Yanlış saatlik izin iptal edilir (iz kalır), gün yeniden hesaplanır (T-50) |
| `20261231010000_plansiz_izin_gunu.sql` | Planı olmayan izin günü puantajda izin kodunu alır, HT değil; kilitli ayın böyle gününe izin girişi / iptali reddedilir (T-94) |
| `20261231020000_ik_karari_cevaplayan.sql` | İK kararı amirin cevabını silmez; kararı veren ve zamanı ayrı sütunlarda, işten çıkış da cevaba dokunmaz (T-32) |
| `20261231030000_eksik_saat_reddi.sql` | Tek saatli cevap reddedilir: cevaptan sonra günde giriş ve çıkış olmalı (T-41) |
| `20261231040000_hesapsiz_gun.sql` | Hesabı tamamlanmamış gün her yerde bekleyen sayılır; puantaj satırı ile kodlar aynı (T-91) |
| `20261231050000_zorla_kilit_izi.sql` | Zorla kilitte gerekçe zorunlu; her kilidin değiştirilemez izi (+1 tablo) (T-92) |
| `20261231060000_kilitli_vardiya.sql` | Kilitli ayın vardiyası değişmez; bekleyen plan kilitten sonra yalnızca reddedilir (T-93) |
| `20261231235000_fazla_mesai_kararlari.sql` | 11 saat net çalışmaya uygulanır (T-64); eşik altı süre gün kaydında ve puantajda (T-77); tatil çalışması İK onayı ister (T-78) |
| `20270101000000_gecici_kart_guvenlik.sql` | Geçici kart verme, iade alma ve durum değiştirme yalnızca güvenlikte; İK ve yönetici yalnızca görür |
| `20270102010000_ariza_tarihi.sql` | Arıza kaydında başlangıç ve bitiş bugünden (İstanbul) ileri olamaz, bitiş başlangıçtan sonra olmalı; mesajlar Türkçe (T-55) |
| `20270102020000_ust_amir_zinciri.sql` | Üst amir kendisi olamaz, rolü amir ya da yönetici olmalı, zincirde döngü olamaz; kural tabloda trigger (T-73) |
| `20270103010000_gece_isi_hizi.sql` | Gece işinde okutmanın sahibi okutma başına bir kez bulunur; çalışanın PDKS okuyucusu yalnızca kendi kartlarından; `ham_okutma(okutma_zamani)` indeksi. Sonuç aynı, yalnızca hız (T-24) |
| `20270103020000_gece_isi_hata_mesaji.sql` | Gece işi hata verirse mesaj adımı söyler; atanacak kimse olmayan soruda çalışanın sicili, adı ve günüyle Türkçe hata (T-25) |
| `20270104010000_kart_paylasim_kaldir.sql` | Gece işinin uyarı adımı ve uyarı türleri son hâlinde; art arda kart okutma tek başına uyarı üretmez, geçici kart çakışması uyarısı sürer |
| `20270104020000_uyari_mesajlari.sql` | Uyarı mesajları ne olduğunu, neden önemli olduğunu ve kimin ne yapması gerektiğini isimlerle söyler; kurallar aynı |
| `20270105010000_ust_amir_soru_gorunumu.sql` | Üst amir kendisine gelen sorunun gününü ve çalışanın adını görür (`v_soru_gunu`); çalışanın başka kayıtları açılmaz |

---

## 5. Yerelde çalıştırma

**Gerekenler:** Node.js 20 veya üstü, npm, [Supabase CLI](https://supabase.com/docs/guides/cli), psql.

```bash
# 1) Repoyu indir
git clone https://github.com/frt-ekc/atlas_trafo.git
cd atlas_trafo

# 2) Ortam değişkenleri
cp .env.example .env.local          # değerleri Supabase > Project Settings > API Keys'ten doldurun

# 3) Veritabanı (tek kişi, bir kez)
supabase link --project-ref <proje-kodu>
supabase db push                    # supabase/migrations altındaki dosyaları sırayla kurar
psql "$SUPABASE_DB_URL" -f supabase/seed.sql   # örnek veri (bkz. docs/ornek_veri.md)

# 4) Uygulama (Next.js iskeleti eklendikten sonra)
npm install
npm run dev                         # http://localhost:3000
```

**Testler:** `supabase/tests` altındaki her dosya `psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f <dosya>` ile çalıştırılır; sonda "... GEÇTİ" yazmalı. Testler veritabanında iz bırakmaz ve örnek veri yüklü olsa da olmasa da çalışır. `ornek_veri_testi.sql` örnek verinin yüklü olmasını bekler. Testler temiz bir veritabanı bekler: önce `supabase db reset` (gece işi elle çalıştırılmış bir veritabanında bazı testler düşer). Bugüne bağlı kuralları sınayan testler tarihi `set local pdks.test_bugun = 'YYYY-MM-DD';` ile sabitler; bu ayar yalnızca doğrudan veritabanı bağlantısında geçerlidir, ekrandan gelen istek her zaman gerçek tarihi kullanır.

> **Dikkat:** Testler psql ile doğrudan bağlanır. Ekrandan gelen (HTTP) isteklerde Supabase `safeupdate` eklentisini yükler ve WHERE'siz `UPDATE` / `DELETE`'i reddeder; psql'de bu kural yoktur. Bu yüzden bir fonksiyon testlerde geçip ekranda düşebilir. `where_siz_guncelleme_testi.sql` bütün `pdks` fonksiyonlarını bu açıdan tarar.

---

## 6. Ortam değişkenleri

`.env.example` dosyası `.env.local` olarak kopyalanır ve doldurulur. `.env.local` GitHub'a gitmez.

| Değişken | Ne işe yarar | Nerede kullanılır |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase proje adresi | Tarayıcı ve sunucu |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yayınlanabilir anahtar; neyin görüneceğini RLS belirler | Tarayıcı ve sunucu |
| `SUPABASE_SECRET_KEY` | Gizli anahtar; RLS'yi atlar. İK'nın kullanıcı hesabı açması gibi sunucu işlerinde | **Yalnızca sunucu** (`NEXT_PUBLIC_` öneki almaz) |
| `SUPABASE_DB_URL` | Veritabanına doğrudan bağlantı | Yalnızca geliştirici bilgisayarı (testler) |

Uygulama yerelde çalıştığı için bu değişkenler yalnızca `.env.local`'e yazılır. Proje canlıya alınmaz; ileride Vercel'e yayınlanırsa ilk üç değişken **Project Settings → Environment Variables** bölümüne girilir.

---

## 7. Durum ve yol haritası

| Parça | Durum |
|---|---|
| Veritabanı şeması ve kurallar (27 test) | ✅ |
| Fazla mesai (34 test) | ✅ |
| Geçici kart ve zimmet (31 test) | ✅ |
| Giriş ve yetki: Supabase Auth bağlantısı, RLS politikaları (29 test) | ✅ |
| Görevler ayrılığı: kimse kendi kaydında işlem yapamaz (20 test) | ✅ |
| Ekran fonksiyonları (RPC): soru cevaplama, itiraz, geçici kart, İK kararları, dosya yükleme (42 test) | ✅ |
| Next.js iskeleti (TypeScript, Tailwind CSS, shadcn/ui, supabase-js) | ✅ |
| Fiili fazla mesai uyarıları: günlük 11 saat (gece işi), yıllık 270 saat (havuz onayında) | ✅ |
| Onaysız fazla mesai havuzu: plansız çalışma İK kararına kadar puantaja girmez | ✅ |
| Saatlik izin (vizite dahil) | ✅ |
| Tolerans 10 / 5 dk ve yuvarlama ayarı | ✅ |
| FM50 / FM100, gece çalışması (m.69), puantaj kodları ve kalemleri (68 test) | ✅ |
| Yeni vardiyalar (08-16, 16-24, 00-08, 08:30-18:00), esnek mesai, otomatik vardiya tanıma, mola (28 test) | ✅ |
| Esnek mesaide PDKS girişi eksikse amire soru yerine kanıt saatini (kapı / servis + yürüme payı) doğrudan yazmak | ✅ |
| Geçici kart zimmeti çakışma hatasında çakışan zimmeti göstermek | ✅ |
| Örnek veri: Kasım 2026, 19 departman, 76 çalışan, 31 senaryo; 1 Aralık sabah dosyaları ve 7 Aralık demo planı (58 kontrol) | ✅ |
| Mavi / beyaz yaka, İSG uzmanı ve sistem yöneticisi rolleri, kullanıcı ve ayar yönetimi (35 test) | ✅ |
| İSG: bölge yetkisi (verilme / kaldırılma izi dahil), eğitim / muayene geçerliliği, yalnızca uyarı (30 test) | ✅ |
| CSV içe aktarma (Papa Parse): ekranda denetim ve Yükle düğmesi `dosya_yukle`'ye bağlı (24 test) | ✅ |
| Gece işi fonksiyonu (işaretleme → günlük kayıt → kanıtla düzeltme → amire soru → uyarı) ve pg_cron zamanlaması | ✅ |
| Amir ekranı (sorular, itiraz girişi) | ✅ |
| İK ekranı (uyarılar, kararlar, ay kilidi) | ✅ |
| Güvenlik ekranı (geçici kart ver / iade al) | ✅ |
| Bordro Excel çıktısı (SheetJS; FM50 / FM100 / gece / mola sütunları ve kilitli ayda "Puantaj kodları" sayfası), çalışan PDF dökümü (@react-pdf/renderer) | ✅ |
| ERP aktarımı: kilitli ayın puantaj icmali CSV ve XML (sicil, dönem, kod, gün, dakika; 9 test) | ✅ |
| İşe giriş ve işten çıkış (`calisan_ekle`, `isten_cikis_gir`); gece işi çalışanı tarihe göre süzer (33 test) | ✅ |
| Geriye dönük plan onayı: bekleyen plan kullanılmaz, onay günü düzeltir / işletir, ret ya da onay bekleyen + işlenmemiş gün kilidi durdurur, kendi planını onaylama yok (20 test) | ✅ |
| Ay kilidi düzeltmeleri ve anında hesap: kilit öncesi hesap, işlenmemiş gün kontrolü, İK'ya eskale soru, onay bekleyen plan, kilit özeti (39 test, örnek veriyle uçtan uca) | ✅ |
| Durum düzeltmesi: devamsız / izinli / raporlu yapılan günün eski dakikaları temizlenir, gün "bekleyen" sayılmaz (11 test) | ✅ |
| Ekrandan dosya yükleme (T-31): dört kaynak HTTP'den yazılıyor; fonksiyonlarda WHERE'siz `UPDATE` / `DELETE` taraması (9 test) | ✅ |
| İstanbul tarihi (T-45, T-59, T-04): plan, fazla mesai iptali, gece işi, İSG durumu ve kart tarihi UTC−12 / UTC+14 oturumda da İstanbul'a göre; yazılı onayın geri alınması her zaman kaydedilir (24 test) | ✅ |
| RLS hızı (T-104): 9 tabloda oturum sorgu başına bir kez denetlenir; her rolde görünen satırlar eskisiyle aynı, Montaj amirinin Departmanlar ve Vardiya planı okumaları 500 ms altında (28 test) | ✅ |
| Ay kilidi zamanı (T-89): içinde bulunulan ve ileri ay kilitlenemez (zorla da), ayın son günü sınırı; testler için tarih ayarı (10 test) | ✅ |
| Kullanıcı çift kayıtları (T-105): izinli amirin sorusu `izin` tablosuna göre vekile gider; kullanıcı adı çalışan kaydından gelir (20 test) | ✅ |
| Kodsuz gün (T-90, T-101): kodsuz gün varken zorlamadan kilit reddedilir ve günleri (sicil, gün, neden) söyler; zorla kilitte günler özete yazılır (8 test) | ✅ |
| Soru eskalasyonu (T-39): amir → üst amir → İK; bir gecede en çok bir kademe; İK her açık soruya karar verir, gün hesaplanır (17 test) | ✅ |
| Çıkmış çalışanın hesabı (T-71): admin yeniden açamaz; elle açılsa bile oturum ve işlem yok; çalışmaya devam edenin hesabı açılıp kapanır (8 test) | ✅ |
| Ayar sınırları (T-74): her ayarda aralık dışı ret, sınır değer kabul; mola sıralaması; sayı olmayan giriş Türkçe mesajla ret; İK'ya uyarı (68 test) | ✅ |
| Yükleyen (T-13): yükleyen kaydı, kendi asıl / geçici kartını içeren dosyada uyarı, uyarıyı yükleyen görmez ve kapatamaz (21 test) | ✅ |
| Rapor gizliliği (T-12): amir düzeltme tablosunu okuyamaz; görünümde durum / izin gerekçesi gizli, "raporlu" yok; başka departman görünmez (19 test) | ✅ |
| İK karar gerekçesi (T-106): amir ve üst amir gerekçeyi hiçbir tablo / görünümden okuyamaz, sonucu görür; İK ve yönetici görür (13 test) | ✅ |
| Ekran metinleri: ayar adları, süre ve cevap adları, eski ifadelerin kalmadığı (8 test); envanter: `docs/metin_envanteri.md` | ✅ |
| Oturum yardımcıları (T-108): amirin "çalışanlarım" listesi 263 → 1 ms; yardımcıların yapısı ve dar hız sınırları `rls_hizi_testi`'nde | ✅ |
| Çakışan izin (T-47): kesişen izin reddi, sınır günleri, iptal sonrası yeni izin, saatlik izin (18 test) | ✅ |
| İşten çıkışta okutma denetimi (T-65): işlenmemiş / plansız gün, gece vardiyası, geçici kart (19 test) | ✅ |
| Yazılı onaysız fazla mesai (T-56): süre puantaja girer, işaret ve uyarı oluşur, kilitli ay farkı (15 test) | ✅ |
| Yıllık fazla mesai sınırı (T-57): plan reddi, tatil, çift sayım, havuz işareti ve uyarısı, yıllık görünüm (T-62) (22 test) | ✅ |
| Arife (T-28): erken çıkış, FM100, yazılı onaysız, gece vardiyası, puantaj kodu, esnek mesai (28 test) | ✅ |
| Rol onayı (T-72, T-33): öneri, karar, görevler ayrılığı, kullanıcı geçmişi (38 test) | ✅ |
| Plansız gün (T-79): uyarı, havuz, komşu vardiya, onay / ret, FM50 / FM100, geriye dönük plan, ay kilidi (40 test) | ✅ |
| Geçmiş güne izin (T-46, T-40): düzeltme, soru kapanışı, okutmalı gün, iptal, devamsız denetimi, kilitli ay (29 test) | ✅ |
| Havuz onayında günlük 11 saat (T-58): işaret, uyarı, net 660 / 661 dk sınırı plan yoluyla aynı ölçüde (13 test) | ✅ |
| Fazla mesai kararları (T-64, T-77, T-78): net 11 saat, eşik altı süre, tatil çalışmasında İK onayı (17 test) | ✅ |
| Sonradan plan onayı (T-61): hemen hesap, havuzun kapanması, iki kez sayılmama, kilitli ay (13 test) | ✅ |
| Geçmiş güne plan talebi (T-76): ret, bugün / yarın serbest, zamanında talebin sonradan onayı (7 test) | ✅ |
| Plan geçmişi (T-49): ret sonrası önceki plan ve gün işleme, silinmezlik, görünürlük (18 test) | ✅ |
| Saatlik izin iptali (T-50): yeniden hesap, iz, yetki, kilitli ay, gece işi, silinmezlik (25 test) | ✅ |
| Planı olmayan izin günü (T-94): kodlar, tatil / Cumartesi, rapor, iptal, kilit, RLS, hız yapıları, kilitli ayda ret (35 test) | ✅ |
| İK kararı ve cevaplayan (T-32): amirin cevabı kalır, kararı veren ayrı, görevler ayrılığı, işten çıkış (17 test) | ✅ |
| Tek saatli cevap reddi (T-41): soru türleri, saat doğru / kart unuttu, İK kararı, kilitli ay (15 test) | ✅ |
| Hesabı tamamlanmamış gün (T-91): canlı puantaj, panel, zorla kilitte satır = kalem (8 test) | ✅ |
| Zorla kilit izi (T-92): gerekçe zorunlu, iz ve özet, değiştirilemez, amir göremez (18 test) | ✅ |
| Kilitli ayda vardiya (T-93): plan onayı ve kayıt düzeltmesi reddi, saat düzeltmesi fark, açık ayda havuz (11 test) | ✅ |
| Üst amirin soru görünümü: atanan / eskale soruda gün ve çalışan, eskale edilmemiş soru ve başka kayıtlar kapalı, diğer roller boş (17 test) | ✅ |
| Postman ile backend testi: 6 rol, oturumsuz istek, yetki, görevler ayrılığı, RLS, T-55 / T-73 (43 istek, 85 kontrol; `docs/postman_testi.md`) | ✅ |
| Yük testi: gerçek ölçek (263 çalışan) ve 10 kat (1.946 çalışan); gece işi, 13 ekran sorgusu, 25 / 100 eşzamanlı kullanıcı (`docs/yuk_testi.md`) | ✅ |
| Vercel'de yayın | ➖ Kapsam dışı (proje canlıya alınmaz; demo yerelden, veritabanı atlas-pdks-sunum) |
| Rapor diyagramları (Use Case, DFD, AS-IS, TO-BE): [docs/diyagramlar.md](docs/diyagramlar.md) | ✅ |

---

## 8. Çalışma kuralları

- `main` korumalıdır; doğrudan push yapılmaz. PR'ları birleştirme, kapatma, etiketleme ve atama yalnızca ekip liderindedir (otomasyonla korunur).
- Her iş için dal: `feature/<issue-no>-kisa-ad`. Her iş bir issue olarak açılır.
- Her PR en az 1 onay alır.
- Commit mesajları Türkçe ve kısa: `feat(db): ...`, `fix: ...`, `docs: ...`, `test: ...`.
- `supabase/migrations` altındaki mevcut dosyalar **asla değiştirilmez**; her değişiklik yeni numaralı dosyadır ve testiyle gelir.
- Fonksiyonlarda her `UPDATE` / `DELETE` bir `WHERE` koşulu taşır (geçici tablolarda da). Ekrandan gelen isteklerde Supabase WHERE'siz olanları reddeder.
- Gizli bilgiler (şifre, anahtar, bağlantı adresi) koda, loglara, ekran görüntülerine yazılmaz; yalnızca `.env.local` dosyasında tutulur.
- `SUPABASE_SECRET_KEY` yalnızca sunucu tarafı kodda kullanılır, tarayıcıya gönderilmez.
- Her tabloda RLS açıktır; yetki kontrolü veritabanında yapılır.
- Kullanıcı girdisi SQL metnine eklenmez; veritabanına supabase-js sorgu oluşturucusu ve RPC ile erişilir.
- Ekran görüntülerinde çalışan adları ve sicil numaraları bulanıklaştırılır.
