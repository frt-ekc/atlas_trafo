// Veritabanındaki kodların ekrandaki Türkçe karşılıkları.
// Kod listeleri migration'lardaki CHECK kısıtlarıyla aynıdır; yeni kod eklenirse buraya da eklenir.

// Durum rozetinin tonu (components/liste/durum-rozeti.tsx):
//   iyi    → tamamlandı, sorun yok
//   dikkat → karar ya da işlem bekliyor
//   kotu   → çalışan aleyhine sonuç, ret, kayıp
//   notr   → bilgi, pasif, iptal
export type Ton = "iyi" | "dikkat" | "kotu" | "notr";

export const SORU_TURU: Record<string, string> = {
  giris_yok: "Giriş kaydı yok",
  kanit_vardiya_sonrasi: "Vardiya başlangıcından sonra giriş",
  cikis_yok: "Çıkış kaydı yok",
  hic_kayit_yok: "Okutma kaydı yok",
  ariza_kaniti_yok: "Okuyucu arızası, kanıt kaydı yok",
  vardiya_uyusmazligi: "Vardiya uyuşmazlığı",
};

export const SORU_DURUMU: Record<string, { ad: string; ton: Ton }> = {
  acik: { ad: "Cevap bekliyor", ton: "dikkat" },
  eskale: { ad: "Üst amire iletildi", ton: "kotu" },
  cevaplandi: { ad: "Cevaplandı", ton: "iyi" },
  ik_karari_bekliyor: { ad: "İK kararı bekliyor", ton: "dikkat" },
  kapandi: { ad: "Sonuçlandı", ton: "notr" },
};

export const SORU_CEVABI: Record<string, string> = {
  geldi_saat_dogru: "Geldi, önerilen saat doğru",
  geldi_saat_farkli: "Geldi, saat farklı",
  kart_unuttu: "Kartını unuttu",
  gelmedi: "Gelmedi",
  bilmiyorum: "Bilmiyorum",
};

// Eski düzeltme gerekçelerinde cevabın kodu yazılıdır ("Amir cevabı: geldi_saat_farkli"); ekranda adı gösterilir.
// (duzeltme değiştirilemez; yeni kayıtlarda veritabanı adı yazar.)
export function gerekceMetni(gerekce: string): string {
  return gerekce.replace(/^(Amir cevabı: )([a-z_]+)/, (tumu, bas: string, kod: string) => (SORU_CEVABI[kod] ? bas + SORU_CEVABI[kod] : tumu));
}

// İK'nın soru kararının sonucu (amir_sorusu.ik_karari)
export const IK_KARARI: Record<string, string> = {
  devamsiz: "Devamsız",
  geldi: "Çalıştı",
};

export const UYARI_TURU: Record<string, string> = {
  iptal_kart_okutma: "İptal edilmiş kart okutuldu",
  sik_kart_unutma: "Sık geçici kart kullanımı",
  ariza_suphesi: "Okuyucu arıza şüphesi",
  soru_eskale: "Amir sorusu cevapsız kaldı",
  gece_isi_calismadi: "Gece işlemi çalışmadı",
  dosya_gelmedi: "Günün dosyası yüklenmedi",
  geriye_donuk_vardiya: "Geriye dönük vardiya değişikliği",
  izin_gununde_okutma: "İzin girilen günde okutma",
  fm_onay_yok: "Yazılı onaysız fazla mesai",
  yazili_onay_eksik: "Yazılı fazla mesai onayı eksik",
  fm_plansiz_calisma: "Planı aşan fazla mesai",
  plansiz_gun_calismasi: "Plansız gün çalışması",
  fm_gunluk_sinir_asildi: "Günlük çalışma sınırı aşıldı",
  fm_yillik_sinir_yaklasti: "Yıllık fazla mesai sınırına yaklaştı",
  fm_onay_geri_alindi: "Fazla mesai onayı geri alındı",
  gecici_kart_cakisma: "Geçici kart varken asıl kart okutuldu",
  gecici_kart_zimmetsiz: "Zimmetsiz geçici kart okutuldu",
  gecici_kart_iade_edilmedi: "Geçici kart iade edilmedi",
  gece_calisma_siniri_asildi: "Gece çalışma sınırı aşıldı",
  fm_yillik_sinir_asildi: "Yıllık fazla mesai sınırı aşıldı",
  isg_belgesi_yok: "İSG belgesi eksik",
  isg_belgesi_suresi_dolmus: "İSG belgesinin süresi dolmuş",
  isg_belgesi_suresi_doluyor: "İSG belgesinin süresi doluyor",
  yetkisiz_bolge_okutmasi: "Yetkisiz bölgeye giriş",
  puantaj_ayari_degisti: "Puantaj ayarı değişti",
  kendi_okutmasi_yuklendi: "Yüklenen dosyada yükleyenin kendi okutması var",
  cikis_kilitli_ay: "İşten çıkış kilitli aya düştü",
  amirsiz_departman: "Departmanın amiri yok",
};

// Ekranın tanımadığı bir tür (ör. veritabanında eskiden kalmış bir uyarı) kod adıyla gösterilmez.
export const uyariTuruBilinir = (tur: string) => Object.hasOwn(UYARI_TURU, tur);
export const uyariTuruAdi = (tur: string) => (uyariTuruBilinir(tur) ? UYARI_TURU[tur] : "Diğer uyarı");

// Uyarı özetinde türler konuya göre gruplanır. Listede olmayan tür "Diğer" altında görünür.
export const UYARI_KONULARI: { ad: string; turler: string[] }[] = [
  { ad: "Soru ve vardiya", turler: ["soru_eskale", "geriye_donuk_vardiya", "izin_gununde_okutma", "cikis_kilitli_ay", "amirsiz_departman"] },
  {
    ad: "Kart",
    turler: [
      "sik_kart_unutma",
      "iptal_kart_okutma",
      "gecici_kart_iade_edilmedi",
      "gecici_kart_cakisma",
      "gecici_kart_zimmetsiz",
    ],
  },
  {
    ad: "Çalışma süresi",
    turler: [
      "fm_plansiz_calisma",
      "plansiz_gun_calismasi",
      "fm_onay_yok",
      "yazili_onay_eksik",
      "fm_onay_geri_alindi",
      "fm_gunluk_sinir_asildi",
      "fm_yillik_sinir_yaklasti",
      "fm_yillik_sinir_asildi",
      "gece_calisma_siniri_asildi",
    ],
  },
  { ad: "Sistem ve cihaz", turler: ["ariza_suphesi", "dosya_gelmedi", "gece_isi_calismadi", "puantaj_ayari_degisti", "kendi_okutmasi_yuklendi"] },
  { ad: "İSG", turler: ["isg_belgesi_yok", "isg_belgesi_suresi_dolmus", "isg_belgesi_suresi_doluyor", "yetkisiz_bolge_okutmasi"] },
];

export const ITIRAZ_DURUMU: Record<string, { ad: string; ton: Ton }> = {
  acik: { ad: "Açık", ton: "dikkat" },
  inceleniyor: { ad: "İnceleniyor", ton: "dikkat" },
  kabul: { ad: "Kabul edildi", ton: "iyi" },
  red: { ad: "Reddedildi", ton: "kotu" },
};
