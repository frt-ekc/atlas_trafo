// Uyarı kartındaki "ilgili kaydı aç" düğmeleri. Her düğme yalnızca var olan bir sayfaya gider ve
// yalnızca o sayfayı açabilen rollere gösterilir (sayfanın kendi rolGerekli listesiyle aynı).
import type { Rol } from "@/lib/oturum";

export type UyariBaglantisi = { etiket: string; adres: string };

type UyariOzeti = {
  tur: string;
  mesaj: string;
  calisan: { id: number; sicil_no: string } | null;
};

const SAYFA_ROLLERI: Record<string, Rol[]> = {
  calisan: ["amir", "ik", "yonetici"],
  sorular: ["amir", "ik", "yonetici"],
  fazlaMesai: ["amir", "ik", "yonetici"],
  yaziliOnaylar: ["ik", "yonetici"], // Fazla mesai → Yazılı onaylar sekmesi amire gösterilmez
  geciciKartlar: ["guvenlik", "ik", "yonetici"],
  isg: ["isg", "ik", "yonetici"],
  veriAktarimi: ["ik", "yonetici"],
  puantaj: ["ik"],
};

// Mesajdaki ilk tarih (GG.AA.YYYY → "2026-11-27"); uyarıda ayrı bir gün sütunu yoktur.
function gun(mesaj: string): string | null {
  const m = /(\d{2})\.(\d{2})\.(\d{4})/.exec(mesaj);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}
// Çalışan sayfasının ayı ("2026-11")
const ay = (mesaj: string) => gun(mesaj)?.slice(0, 7) ?? null;

const GUN_KAYDI = new Set([
  "fm_onay_yok",
  "fm_plansiz_calisma",
  "fm_gunluk_sinir_asildi",
  "plansiz_gun_calismasi",
  "gece_calisma_siniri_asildi",
  "izin_gununde_okutma",
  "iptal_kart_okutma",
  "cikis_kilitli_ay",
]);
const HAVUZ = new Set(["fm_onay_yok", "fm_plansiz_calisma"]);
const YILLIK = new Set(["fm_yillik_sinir_asildi", "fm_yillik_sinir_yaklasti"]);
const YAZILI_ONAY = new Set(["fm_onay_geri_alindi", "yazili_onay_eksik"]);
const GECICI_KART = new Set(["gecici_kart_cakisma", "gecici_kart_zimmetsiz", "gecici_kart_iade_edilmedi", "sik_kart_unutma"]);
const ISG = new Set(["isg_belgesi_yok", "isg_belgesi_suresi_dolmus", "isg_belgesi_suresi_doluyor"]);
const VERI_AKTARIMI = new Set(["dosya_gelmedi", "kendi_okutmasi_yuklendi"]);

export function uyariBaglantilari(u: UyariOzeti, rol: Rol): UyariBaglantisi[] {
  const sonuc: UyariBaglantisi[] = [];
  const ekle = (sayfa: keyof typeof SAYFA_ROLLERI, etiket: string, adres: string) => {
    if (SAYFA_ROLLERI[sayfa].includes(rol)) sonuc.push({ etiket, adres });
  };
  const c = u.calisan;
  // Hedef sayfa uyarıdaki kişiye süzülür (sayfaların "ara" süzgeci sicil numarasıyla da arar)
  const kisi = c ? `ara=${encodeURIComponent(c.sicil_no)}` : "";
  const ek = (adres: string) => (kisi ? `${adres}${adres.includes("?") ? "&" : "?"}${kisi}` : adres);

  if (u.tur === "soru_eskale" && c) {
    const g = gun(u.mesaj);
    ekle("sorular", "Soruyu aç", ek(`/sorular?durum=tumu${g ? `&bas=${g}&bit=${g}` : ""}`));
  }
  if (u.tur === "ariza_suphesi") ekle("veriAktarimi", "Arıza kayıtlarını aç", "/veri-aktarimi?sekme=ariza");
  if (u.tur === "gecici_kart_cakisma" && c) ekle("calisan", "Çalışan kaydını aç", `/calisanlar/${c.id}`);
  if (GUN_KAYDI.has(u.tur) && c) {
    const a = ay(u.mesaj);
    ekle("calisan", "Gün kaydını aç", `/calisanlar/${c.id}${a ? `?ay=${a}` : ""}`);
  }
  if (HAVUZ.has(u.tur)) ekle("fazlaMesai", "Fazla mesai havuzunu aç", ek("/fazla-mesai?sekme=havuz"));
  if (YILLIK.has(u.tur)) ekle("fazlaMesai", "Yıllık fazla mesaiyi aç", ek("/fazla-mesai?sekme=yillik"));
  if (YAZILI_ONAY.has(u.tur)) ekle("yaziliOnaylar", "Yazılı onayları aç", ek("/fazla-mesai?sekme=onaylar"));
  if (GECICI_KART.has(u.tur)) ekle("geciciKartlar", "Geçici kartları aç", ek("/gecici-kartlar"));
  if (ISG.has(u.tur)) ekle("isg", "İSG'yi aç", ek("/isg"));
  if (u.tur === "yetkisiz_bolge_okutmasi") ekle("isg", "Bölge yetkilerini aç", "/isg?sekme=bolge");
  if (VERI_AKTARIMI.has(u.tur)) ekle("veriAktarimi", "Veri aktarımını aç", "/veri-aktarimi");
  if (u.tur === "cikis_kilitli_ay") ekle("puantaj", "Puantajı aç", ek("/puantaj"));
  return sonuc;
}
