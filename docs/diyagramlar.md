# Rapor diyagramları — AS-IS, TO-BE, Use Case, DFD

Proje raporunun analiz ve tasarım bölümü için dört diyagram. Hepsi Mermaid ile yazıldı: GitHub bu dosyayı açınca çizimleri gösterir. Rapora resim olarak almak için kod bloğu [mermaid.live](https://mermaid.live) sitesine yapıştırılıp PNG ya da SVG indirilir.

**Kaynaklar:** README §1 (sorun ve çözüm), `docs/veritabani.md` (sorun → tablo eşlemesi, iş kuralları), `docs/veri_akisi.md` (fonksiyon → tablo), `lib/menu.ts` ve sayfaların `rolGerekli(...)` listeleri (kim hangi ekranı görür).

| # | Diyagram | Cevapladığı soru |
|---|---|---|
| 1 | AS-IS | Bugün kayıt düzeltme nasıl yapılıyor, nerede aksıyor? |
| 2 | TO-BE | Sistem gelince süreç nasıl değişiyor? |
| 3 | Use Case | Kim sistemde ne yapabiliyor? |
| 4 | DFD (Seviye 0 ve 1) | Veri nereden geliyor, nerede saklanıyor, nereye gidiyor? |

---

## 1. AS-IS — mevcut süreç

Bugün Atlas Trafo'da kartlı PDKS kayıtları toplanıyor, ama hatalı ve eksik kayıtlar ay sonunda İK tarafından Excel'de elle düzeltiliyor.

```mermaid
flowchart TD
    subgraph CAL["Çalışan"]
        A1["Kartını PDKS okuyucusuna okutur"]
        A9["Bordroda eksik gün veya<br/>fazla mesai görür, İK'ya şikâyet eder"]
    end
    subgraph PDKS["Kartlı PDKS"]
        A2["Okutmayı kaydeder"]
        A3{"Kayıt doğru mu?"}
        A3H["Hatalı veya eksik kayıt:<br/>okutma unutuldu, mükerrer okutma,<br/>okuyucu arızası, gece vardiyası,<br/>kart unutuldu"]
    end
    subgraph IK["İnsan Kaynakları"]
        A4["Ay sonunda PDKS raporunu<br/>Excel'e aktarır"]
        A5["Hatalı satırları gözle arar"]
        A6["Amire telefon veya e-postayla sorar"]
        A8["Excel'de elle düzeltir"]
        A10["Puantajı bordroya gönderir"]
    end
    subgraph AMIR["Amir"]
        A7["Hatırladığı kadarıyla cevaplar"]
    end

    A1 --> A2 --> A3
    A3 -- Evet --> A4
    A3 -- Hayır --> A3H --> A4
    A4 --> A5 --> A6 --> A7 --> A8 --> A10
    A10 -.-> A9
    A9 -.-> A8

    S1["Sorun: Düzeltmenin izi yok.<br/>Kim, neyi, neden değiştirdi bilinmiyor"]
    S2["Sorun: Bütün iş ay sonunda yığılır.<br/>Amir günler sonra hatırlamaya çalışır"]
    S3["Sorun: Kapı, yemekhane ve servis<br/>kayıtları kanıt olarak kullanılmaz"]
    S4["Sorun: Çalışan kendi kaydını göremez,<br/>hata bordroda fark edilir"]
    A8 -.- S1
    A6 -.- S2
    A5 -.- S3
    A9 -.- S4

    classDef sorun fill:#fde2e2,stroke:#c0392b,color:#7b1d1d
    class S1,S2,S3,S4 sorun
```

**Mevcut sürecin sorunları** (`docs/veritabani.md` sorun numaralarıyla):

| Sorun | Açıklama |
|---|---|
| 1, 2, 3 | Giriş ya da çıkış okutulmuyor, aynı kart arka arkaya okutuluyor |
| 4, 6 | Kart unutuluyor ya da kaybediliyor; başkasının kartı okutuluyor |
| 5 | Okuyucu arızasında o saatin kayıtları eksik kalıyor |
| 7, 8 | Gece vardiyası iki güne bölünüyor; vardiya değişikliği kayda yansımıyor |
| 11 | Düzeltme Excel'de yapılıyor, sistemle bağı yok |
| 12 | Düzeltmenin izi yok: kim, ne zaman, eski ve yeni değer, gerekçe tutulmuyor |
| 13 | Bütün düzeltme ay sonunda yığılıyor |
| 17 | Çalışan kendi kaydını göremiyor; hata bordroda fark ediliyor |

> Not: Bu çizim, README'deki sorun tanımından ve sorun listesinden çıkarıldı. Firmayla yapılan görüşme notlarında farklı bir adım varsa (örneğin İK'nın raporu PDKS'den nasıl aldığı) çizim ona göre güncellenmeli.

---

## 2. TO-BE — önerilen süreç

Mevcut kartlı PDKS değişmez. Sistem onun kayıtlarını alır, hatalı ya da eksik kayıtları her gece bulur. Kanıt varsa kendisi düzeltir, yoksa amire sorar. Çalışan aleyhine her kararı İK verir.

```mermaid
flowchart TD
    subgraph KAYNAK["Kaynak sistemler (değişmez)"]
        B1["Çalışan kartını okutur"]
        B2["PDKS, kapı, yemekhane ve servis<br/>günlük CSV dosyası üretir"]
    end
    subgraph SISTEM["PDKS Kayıt Düzeltme Sistemi"]
        B3["İK dosyaları yükler<br/>ham kayıt değiştirilemez"]
        B4["Gece işi her gece çalışır<br/>pg_cron, demoda ekrandaki düğme"]
        B5{"Kayıt eksik veya<br/>hatalı mı?"}
        B6["Gün kaydı hazır"]
        B7{"Kapı, yemekhane veya<br/>servis kanıtı var mı?"}
        B8["Sistem kanıttaki saatle düzeltir<br/>düzeltme izi yazılır"]
        B9["Ertesi sabah amire soru gider"]
        B12["Cevapsız soru: süresi dolunca<br/>üst amire, sonra İK'ya gider"]
    end
    subgraph AMIR["Amir"]
        B10{"Amirin cevabı"}
    end
    subgraph IK["İnsan Kaynakları"]
        B11["İK karar verir:<br/>devamsız, izinli veya saat düzeltmesi"]
        B13["Çalışanın itirazını<br/>amir ya da İK girer, İK karar verir"]
        B14["Ay sonunda İK ayı kilitler"]
        B15["Puantaj Excel'i,<br/>ERP aktarımı CSV ve XML"]
        B16["Çalışana PDF kayıt dökümü"]
    end

    B1 --> B2 --> B3 --> B4 --> B5
    B5 -- Hayır --> B6
    B5 -- Evet --> B7
    B7 -- Evet --> B8 --> B6
    B7 -- Hayır --> B9 --> B10
    B10 -- "Geldi, saati şu" --> B8
    B10 -- "Gelmedi veya bilmiyorum" --> B11
    B9 -. "Cevap yok" .-> B12 --> B11
    B11 --> B6
    B6 --> B13 --> B6
    B6 --> B14 --> B15
    B6 --> B16

    K1["Kural: Her düzeltme silinemeyen<br/>düzeltme tablosuna yazılır"]
    K2["Kural: Çalışan aleyhine kararı<br/>yalnızca İK verir, KVKK m.11"]
    K3["Kural: Kilitli ay açılamaz;<br/>sonradan gelen düzeltme fark satırı olur"]
    B8 -.- K1
    B11 -.- K2
    B14 -.- K3

    classDef kural fill:#e3f1e3,stroke:#2e7d32,color:#1b4d1e
    class K1,K2,K3 kural
```

**AS-IS ile TO-BE arasındaki farklar:**

| Konu | AS-IS (bugün) | TO-BE (sistemle) |
|---|---|---|
| Hata ne zaman bulunur? | Ay sonunda, gözle | Her gece, otomatik |
| Kanıt kullanılır mı? | Hayır | Kapı, yemekhane ve servis kaydı varsa sistem kendisi düzeltir |
| Amire ne zaman sorulur? | Ay sonunda, telefonla | Ertesi sabah, sistemde; cevapsız soru üst amire, sonra İK'ya gider |
| Düzeltmenin izi | Yok | Kim, ne zaman, eski ve yeni değer, gerekçe ve dayanak silinemez tabloda |
| Çalışan aleyhine karar | Belirsiz | Yalnızca İK (devamsızlık, itiraz reddi, kart paylaşımı) |
| Ay sonu | Excel'de son düzeltmeler | Ay kilidi; puantaj ve ERP dosyası sistemden; kilitten sonraki düzeltme fark satırı |
| Çalışanın bilgisi | Bordroda fark eder | İsterse İK'dan PDF döküm alır, itirazı sisteme girilir |
| Ham kayıt | Excel'de üzerine yazılır | Değiştirilemez ve silinemez |

---

## 3. Use Case diyagramı

Altı kullanıcı rolü ve iki dış aktör. Her rol yalnızca kendi kullanım durumlarını görür; yetkiyi veritabanı (RLS ve fonksiyonlar) denetler. Görevler ayrılığı: kimse kendi kaydında işlem yapamaz.

```mermaid
flowchart LR
    AMIR(["👤 Amir"])
    IK(["👤 İK"])
    GUV(["👤 Güvenlik"])
    YON(["👤 Yönetici"])
    ISG(["👤 İSG uzmanı"])
    ADM(["👤 Admin"])
    ZAM(["⏱ Zamanlayıcı<br/>pg_cron"])
    ERP(["🖥 ERP / Bordro"])

    subgraph S["PDKS Kayıt Düzeltme Sistemi"]
        direction TB
        UC1(["Soruyu cevapla"])
        UC2(["İtiraz gir"])
        UC3(["Vardiya planı gir"])
        UC4(["Fazla mesai talep et"])
        UC5(["Departman ve ekip kayıtlarını görüntüle"])
        UC6(["Plansız çalışmaları görüntüle"])

        UC10(["Veri dosyası yükle"])
        UC11(["Gece işini çalıştır"])
        UC12(["Soruya İK kararı ver"])
        UC13(["Kayıt düzelt"])
        UC14(["İtiraza karar ver"])
        UC15(["İzin ve saatlik izin gir"])
        UC16(["Vardiya planını onayla"])
        UC17(["Fazla mesaiye karar ver,<br/>yazılı onay gir"])
        UC18(["Çalışan ekle, işten çıkış gir,<br/>kart tanımla"])
        UC19(["Arıza ve uyarıları yönet,<br/>kart paylaşımına karar ver"])
        UC20(["Ayı kilitle"])
        UC21(["Puantaj Excel'i ve ERP dosyası al"])
        UC22(["PDF kayıt dökümü ver"])
        UC23(["İK veya admin rol önerisini onayla"])

        UC30(["Geçici kart ver ve iade al"])
        UC31(["Kayıp geçici kartı işaretle"])

        UC40(["Departman özetini görüntüle"])

        UC50(["İSG belgesi gir"])
        UC51(["Bölge yetkisi ver ve kaldır"])

        UC60(["Kullanıcı ekle ve güncelle"])
        UC61(["Ayarları güncelle"])

        UCD(["Düzeltme uygula<br/>iz yazılır"])
    end

    AMIR --- UC1 & UC2 & UC3 & UC4 & UC5 & UC6
    IK --- UC10 & UC11 & UC12 & UC13 & UC14 & UC2 & UC15 & UC16 & UC17 & UC18 & UC19 & UC20 & UC21 & UC22 & UC23 & UC5
    GUV --- UC30 & UC31
    YON --- UC40 & UC5
    ISG --- UC50 & UC51
    ADM --- UC60 & UC61
    ZAM --- UC11
    UC21 --- ERP

    UC1 -. "include" .-> UCD
    UC12 -. "include" .-> UCD
    UC13 -. "include" .-> UCD
    UC11 -. "include" .-> UCD
    UC60 -. "extend: İK veya admin rolü" .-> UC23
```

**Kullanım durumları ve kurallar:**

| Aktör | Kullanım durumu | Önemli kural |
|---|---|---|
| Amir | Soruyu cevapla | Kendi hakkındaki soruyu cevaplayamaz, soru üst amirine gider. "Gelmedi" derse karar İK'ya geçer |
| Amir | İtiraz gir, vardiya planı gir, fazla mesai talep et | Yalnızca kendi departmanı; kendi fazla mesaisini talep edemez |
| Amir | Kayıtları ve plansız çalışmaları görüntüle | RLS: yalnızca amiri ya da vekili olduğu departman; izin türü (rapor) görünmez |
| İK | Veri dosyası yükle, gece işini çalıştır | Aynı dosya iki kez yüklenemez; ileri tarihli dosya reddedilir |
| İK | Soruya karar, kayıt düzelt, itiraza karar | Kendi kaydında işlem yapamaz; her düzeltme iz bırakır |
| İK | Fazla mesai kararı, yazılı onay | Talep eden ile onaylayan aynı kişi olamaz; günlük 11 saat, yıllık 270 saat sınırı |
| İK | Ayı kilitle, puantaj ve ERP dosyası | Kilitli ay açılamaz; zorla kilitte gerekçe zorunlu |
| İK | PDF döküm ver | Çalışan isterse; çalışan sisteme giriş yapmaz |
| Güvenlik | Geçici kart ver, iade al, kayıp işaretle | Kendine kart veremez; iade edilmemiş kart başkasına verilemez |
| Yönetici | Departman özetini görüntüle | Yalnızca okur, karar vermez |
| İSG uzmanı | İSG belgesi, bölge yetkisi | Yalnızca İSG ve bölge uyarılarını görür |
| Admin | Kullanıcı ve ayar yönetimi | Çalışan kayıtlarını (gün, izin, puantaj) görmez ve karar veremez; İK / admin rolü başka bir İK'nın onayıyla açılır |
| Zamanlayıcı | Gece işini çalıştır | Her gece; demoda İK düğmesiyle |
| ERP / Bordro | Puantajı alır | Yalnızca kilitli ayın verisi; ücret hesaplanmaz, gün ve dakika aktarılır |

> Çalışan bir aktör değildir: akıllı telefon varsayılmadığı ve KVKK gereği sisteme giriş yapmaz. Kaydını İK'dan PDF olarak alır, itirazını amir ya da İK girer.

---

## 4. Veri akış diyagramı (DFD)

İşaretler: **dikdörtgen** dış varlık, **yuvarlak köşeli kutu** işlem, **silindir** veri deposu (`D1`, `D2` …, parantezde `pdks` şemasındaki tablolar), **ok** veri akışı.

### 4.1 Seviye 0 — bağlam diyagramı

Sistemin tamamı tek bir işlem olarak gösterilir; yalnızca dışarıyla alışverişi görünür.

```mermaid
flowchart LR
    PDKS["PDKS"]
    TESIS["Kapı, yemekhane<br/>ve servis sistemleri"]
    AMIR["Amir"]
    IK["İK"]
    GUV["Güvenlik"]
    ISG["İSG uzmanı"]
    YON["Yönetici"]
    ADM["Admin"]
    ERP["ERP / Bordro"]
    CAL["Çalışan"]

    P0(("0<br/>PDKS Kayıt<br/>Düzeltme Sistemi"))

    PDKS -- "Kart okutmaları CSV" --> P0
    TESIS -- "Kanıt kayıtları CSV" --> P0
    P0 -- "Sorular, ekip kayıtları" --> AMIR
    AMIR -- "Soru cevabı, itiraz,<br/>vardiya planı, fazla mesai talebi" --> P0
    IK -- "Dosya, karar, düzeltme, izin,<br/>onay, ay kilidi" --> P0
    P0 -- "Uyarılar, İK'ya düşen sorular,<br/>puantaj" --> IK
    GUV -- "Geçici kart zimmeti ve iadesi" --> P0
    P0 -- "Zimmet durumu" --> GUV
    ISG -- "İSG belgesi, bölge yetkisi" --> P0
    P0 -- "İSG ve bölge uyarıları" --> ISG
    P0 -- "Departman özeti" --> YON
    ADM -- "Kullanıcı, rol, ayar" --> P0
    P0 -- "Puantaj Excel'i,<br/>ERP icmali CSV ve XML" --> ERP
    P0 -- "PDF kayıt dökümü, İK aracılığıyla" --> CAL
    CAL -. "İtiraz, amir veya İK aracılığıyla" .-> AMIR
```

### 4.2 Seviye 1 — ana işlemler

Seviye 0'daki tek işlem yedi işleme ayrılır.

```mermaid
flowchart LR
    PDKS["PDKS"]
    TESIS["Kapı, yemekhane, servis"]
    AMIR["Amir"]
    IK["İK"]
    GUV["Güvenlik"]
    ISG["İSG uzmanı"]
    ADM["Admin"]
    ERP["ERP / Bordro"]

    P1("1.0<br/>Veri aktarımı")
    P2("2.0<br/>Gece işi:<br/>denetim ve kanıtla düzeltme")
    P3("3.0<br/>Soru, cevap ve İK kararı")
    P4("4.0<br/>Planlama:<br/>vardiya, izin, fazla mesai")
    P5("5.0<br/>Kart, geçici kart ve İSG")
    P6("6.0<br/>İtiraz")
    P7("7.0<br/>Ay kilidi ve puantaj")
    P8("8.0<br/>Kullanıcı ve ayar yönetimi")

    D1[("D1 Ham okutma<br/>ham_okutma")]
    D2[("D2 Kanıt kaydı<br/>kanit_kaydi")]
    D3[("D3 Aktarım<br/>aktarim")]
    D4[("D4 Gün kaydı<br/>gun_kaydi")]
    D5[("D5 Düzeltme izi<br/>duzeltme")]
    D6[("D6 Amir sorusu<br/>amir_sorusu")]
    D7[("D7 Plan, izin, fazla mesai<br/>vardiya_plani, izin, fazla_mesai_*")]
    D8[("D8 Kart ve İSG<br/>kart, gecici_kart_zimmet, isg_belge, bolge_yetkisi")]
    D9[("D9 İtiraz<br/>itiraz")]
    D10[("D10 Uyarı<br/>uyari")]
    D11[("D11 Dönem ve puantaj<br/>donem, puantaj_satiri")]
    D12[("D12 Kullanıcı ve ayar<br/>kullanici, ayar, ayar_gecmisi")]

    PDKS -- "Okutma CSV" --> IK
    TESIS -- "Kanıt CSV" --> IK
    IK -- "Dosya" --> P1
    P1 --> D1 & D2 & D3

    D1 & D2 --> P2
    D7 & D8 --> P2
    D12 -- "Tolerans, eşikler" --> P2
    P2 --> D4 & D5 & D6 & D10

    D6 -- "Açık soru" --> AMIR
    AMIR -- "Cevap" --> P3
    IK -- "Karar, kayıt düzeltme" --> P3
    D6 --> P3
    P3 --> D4 & D5 & D6

    AMIR -- "Plan, fazla mesai talebi" --> P4
    IK -- "İzin, onay, yazılı onay" --> P4
    P4 --> D7
    P4 -- "İşlenmiş gün yeniden hesaplanır" --> D4

    GUV -- "Zimmet, iade" --> P5
    IK -- "Kart tanımı" --> P5
    ISG -- "Belge, bölge yetkisi" --> P5
    P5 --> D8
    D10 -- "İSG uyarıları" --> ISG

    AMIR -- "İtiraz" --> P6
    IK -- "İtiraz ve karar" --> P6
    D4 --> P6
    P6 --> D9
    D10 -- "Uyarılar" --> IK

    IK -- "Kilit isteği" --> P7
    D4 & D5 & D6 & D9 --> P7
    P7 --> D11
    D11 -- "Kilitli ayın puantajı" --> ERP

    ADM -- "Kullanıcı, rol, ayar" --> P8
    IK -- "Rol onayı" --> P8
    P8 --> D12
```

**İşlemler ve kuralları:**

| İşlem | Ne yapar? | Yazdığı depo | Kural |
|---|---|---|---|
| 1.0 Veri aktarımı | PDKS, kapı, yemekhane ve servis dosyasını içe alır (`dosya_yukle`) | D1, D2, D3 | Ham kayıt değiştirilemez ve silinemez; aynı dosya iki kez yüklenemez |
| 2.0 Gece işi | Mükerrer okutmayı işaretler, günü vardiyaya göre hesaplar, kanıt varsa düzeltir, yoksa soru açar (`gece_isi_calistir`) | D4, D5, D6, D10 | Yalnızca kanıtla düzeltir; gün bütün olarak işlenir ya da hiç işlenmez |
| 3.0 Soru, cevap ve İK kararı | Amirin cevabını ya da İK'nın kararını güne uygular (`soru_cevapla`, `soru_ik_karari`, `kayit_duzelt`) | D4, D5, D6 | `gun_kaydi` yalnızca `duzeltme_uygula` ile değişir; "devamsız" kararı yalnızca İK'da |
| 4.0 Planlama | Vardiya planı, izin, saatlik izin, fazla mesai talebi, onayı ve yazılı onay | D7, D4 | Geriye dönük plan İK onayı ister; fazla mesaide talep eden onaylayamaz |
| 5.0 Kart, geçici kart ve İSG | Kart tanımı, geçici kart zimmeti, İSG belgesi, bölge yetkisi | D8 | Zimmet silinemez; geçici kart yalnızca güvenlikte |
| 6.0 İtiraz | Çalışanın itirazını kaydeder, İK karar verir | D9 | Reddi yalnızca İK verir |
| 7.0 Ay kilidi ve puantaj | Ayı kilitler, puantaj satırlarını yazar, Excel ve ERP dosyasını verir (`ay_kilitle`) | D11 | Kilitli ay açılamaz; sonradan gelen düzeltme fark satırı olur; ücret hesaplanmaz |
| 8.0 Kullanıcı ve ayar yönetimi | Kullanıcı, rol ve ayar değişikliği | D12 | İK / admin rolü iki adımlı; ayar değişikliği `ayar_gecmisi`'ne yazılır |

> Ayrıntılı fonksiyon → tablo eşlemesi (hangi işlem hangi tabloya kaç satır yazıyor): `docs/veri_akisi.md`.
