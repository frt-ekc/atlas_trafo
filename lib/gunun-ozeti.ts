// İK ana sayfasındaki "Son işlenen günün özeti" panosunun hesapları.
// Bu dosya veritabanına gitmez: satırları alır, sayar ve listeler. Böylece Node'un kendi test aracıyla
// veritabanı olmadan sınanabilir (lib/gunun-ozeti.test.mjs). Bu yüzden "@/..." içe aktarması yoktur.
//
// Kural: her kartın değeri, kart tıklanınca açılan listeden hesaplanır. Kart "3" diyorsa listede 3 satır,
// kart "2 sa 15 dk" diyorsa listedeki sürelerin toplamı 2 sa 15 dk'dır.

// ---------------------------------------------------------------------
// Gün seçimi
// ---------------------------------------------------------------------

// "2026-11-27" → hafta içi mi? (getUTCDay: 0 = pazar, 6 = cumartesi)
export function haftaIciMi(gun: string): boolean {
  const haftaninGunu = new Date(`${gun}T00:00:00Z`).getUTCDay();
  return haftaninGunu !== 0 && haftaninGunu !== 6;
}

export type GunSecimi = { gun: string; onceki: string | null; sonraki: string | null };

// islenenGunler: gece işinin başarılı işlediği günler (sıra ve tekrar önemli değil).
// - Varsayılan gün: bu günlerin en sonuncusu olan HAFTA İÇİ gün (hafta içi yoksa en son gün).
// - İstenen gün listede varsa o seçilir; yoksa (işlenmemiş, gelecek ya da bozuk tarih) varsayılana dönülür.
// - Önceki / sonraki: listede bir önceki ve bir sonraki gün (hafta sonu dahil); yoksa null.
// Hiç işlenmiş gün yoksa null döner.
export function gunSec(islenenGunler: string[], istenen: string | undefined, bugunTarih: string): GunSecimi | null {
  // Bugün ve sonrası seçilemez: o günlerin gece işi henüz çalışmamış olmalıdır
  const gunler = [...new Set(islenenGunler)].filter((g) => g < bugunTarih).sort();
  if (gunler.length === 0) return null;

  const haftaIci = gunler.filter(haftaIciMi);
  const varsayilan = haftaIci.at(-1) ?? gunler.at(-1)!;
  const gun = istenen && gunler.includes(istenen) ? istenen : varsayilan;
  const sira = gunler.indexOf(gun);
  return { gun, onceki: gunler[sira - 1] ?? null, sonraki: gunler[sira + 1] ?? null };
}

// ---------------------------------------------------------------------
// Satır tipleri (veritabanından gelen hâliyle)
// ---------------------------------------------------------------------

export type Kisi = { id: number; ad: string; soyad: string; sicil_no: string; departman: { ad: string } | null } | null;

export type GunSatiri = {
  id: number;
  durum: string;
  vardiya_id: number | null;
  giris_zamani?: string | null;
  cikis_zamani?: string | null;
  gec_kalma_dk: number | null;
  erken_cikis_dk: number | null;
  fazla_mesai_dk: number | null;
  calisan?: Kisi;
};
export type DuzeltmeSatiri = {
  gun_kaydi_id: number;
  kaynak: string;
  kanit_kaydi_id: number | null;
  alan?: string;
  kanit?: { kaynak: string; okutma_zamani: string } | null;
};
export type SoruSatiri = { gun_kaydi_id: number; soru_turu?: string; durum?: string };
export type BekleyenFmSatiri = { gun_kaydi_id: number; dakika: number };

// ---------------------------------------------------------------------
// Günün kayıtlarını sınıflandırma
// ---------------------------------------------------------------------

// Her gün kaydı TEK bir gruba girer. Sıra önemlidir (üstteki kazanır):
//   izinli  → izinli ya da raporlu gün
//   teyitBekliyor    → gün için soru açılmış ve sorulardan en az biri hâlâ açık (amir cevabı ya da İK kararı bekliyor)
//   teyitSonuclandi  → gün için soru açılmış, hepsi cevaplanmış ya da kapanmış (amir teyidiyle sonuçlandı)
//   (Soru açılan gün, bir kısmı kanıtla düzeltilmiş olsa bile bu iki gruptan birine girer.)
//   kanitla → otomatik düzeltildi: gece işi kapı / yemekhane / servis kaydıyla düzeltmiş
//   dogru   → sorunsuz kayıt: planlı, "tamam" ve hiç düzeltme yok
//   diger   → tatil ve plansız gün: resmî tatil, plansız gelinen gün (ve sorusuz amir/İK düzeltmesi)
export type Grup = "izinli" | "teyitBekliyor" | "teyitSonuclandi" | "kanitla" | "dogru" | "diger";

// Bu durumlardaki soru henüz sonuçlanmamıştır: amir cevabı ya da İK kararı bekleniyor
export const TEYIT_BEKLEYEN_DURUMLAR = ["acik", "eskale", "ik_karari_bekliyor"];
const teyitBekliyor = (sorular: SoruSatiri[]) => sorular.some((q) => TEYIT_BEKLEYEN_DURUMLAR.includes(q.durum ?? ""));

// Panoda kartın altında açılabilen listeler (?liste=...)
export const LISTELER = ["dogru", "kanitla", "soruldu", "gec", "fm", "eksik", "uyari"] as const;
export type ListeKodu = (typeof LISTELER)[number];
export const listeKoduMu = (k: string): k is ListeKodu => (LISTELER as readonly string[]).includes(k);

export type KanitliSatir = { gun: GunSatiri; kanitlar: DuzeltmeSatiri[] };
export type SoruluSatir = { gun: GunSatiri; sorular: SoruSatiri[]; bekliyor: boolean };
export type FmSatir = { gun: GunSatiri; onayliDk: number; bekleyenDk: number };

export type GunOzeti = {
  gruplar: Record<Grup, number>;
  toplamKayit: number;
  // Kartların açtığı listeler (gün kaydı sırasıyla; kısaltılmamış)
  listeler: {
    dogru: GunSatiri[];
    kanitla: KanitliSatir[];
    soruldu: SoruluSatir[]; // "Amir teyidi" kartının listesi: teyit bekleyen + sonuçlanan
    gec: GunSatiri[]; // geç kalan (gec_kalma_dk > 0)
    eksik: GunSatiri[]; // geç giriş ya da erken çıkış olan
    fm: FmSatir[]; // onaylı ya da İK onayı bekleyen fazla mesaisi olan
  };
  gecKalanKisi: number;
  gecKalmaDk: number;
  erkenCikisDk: number;
  onayliFmDk: number; // gun_kaydi.fazla_mesai_dk (Departmanlar ekranındaki "Onaylı" ile aynı)
  bekleyenFmDk: number; // onaysız fazla mesai havuzunda İK kararı bekleyen
};

export function grupBul(
  g: GunSatiri,
  sorulariGunu: Map<number, SoruSatiri[]>,
  kanitlaDuzeltilen: Set<number>,
  duzeltilen: Set<number>,
): Grup {
  if (g.durum === "izinli" || g.durum === "raporlu") return "izinli";
  const sorular = sorulariGunu.get(g.id);
  if (sorular?.length) return teyitBekliyor(sorular) ? "teyitBekliyor" : "teyitSonuclandi";
  if (kanitlaDuzeltilen.has(g.id)) return "kanitla";
  if (g.durum === "tamam" && g.vardiya_id !== null && !duzeltilen.has(g.id)) return "dogru";
  return "diger";
}

// Gece işinin kanıta dayanan düzeltmesi (izne dayanan otomatik düzeltme sayılmaz)
const kanitaDayanir = (d: DuzeltmeSatiri) => d.kaynak === "gece_isi" && d.kanit_kaydi_id !== null;

function grupla<T extends { gun_kaydi_id: number }>(satirlar: T[]): Map<number, T[]> {
  const m = new Map<number, T[]>();
  for (const s of satirlar) m.set(s.gun_kaydi_id, [...(m.get(s.gun_kaydi_id) ?? []), s]);
  return m;
}

// gunler: o günün gün kayıtları; sorular: o gün için açılmış sorular; duzeltmeler: o günün düzeltmeleri;
// bekleyenFm: o günün İK kararı bekleyen onaysız fazla mesaisi.
// Süre ve sayı tanımları Departmanlar ekranıyla (v_departman_ozet) aynıdır.
export function gunuOzetle(
  gunler: GunSatiri[],
  sorular: SoruSatiri[],
  duzeltmeler: DuzeltmeSatiri[],
  bekleyenFm: BekleyenFmSatiri[] = [],
): GunOzeti {
  const sorulariGunu = grupla(sorular);
  const kanitlariGunu = grupla(duzeltmeler.filter(kanitaDayanir));
  const duzeltilen = new Set(duzeltmeler.map((d) => d.gun_kaydi_id));
  const bekleyenGunu = grupla(bekleyenFm);
  const kanitliGunler = new Set(kanitlariGunu.keys());

  const gruplar: Record<Grup, number> = { izinli: 0, teyitBekliyor: 0, teyitSonuclandi: 0, kanitla: 0, dogru: 0, diger: 0 };
  const listeler: GunOzeti["listeler"] = { dogru: [], kanitla: [], soruldu: [], gec: [], eksik: [], fm: [] };

  for (const g of gunler) {
    const grup = grupBul(g, sorulariGunu, kanitliGunler, duzeltilen);
    gruplar[grup] += 1;
    if (grup === "dogru") listeler.dogru.push(g);
    if (grup === "kanitla") listeler.kanitla.push({ gun: g, kanitlar: kanitlariGunu.get(g.id) ?? [] });
    if (grup === "teyitBekliyor" || grup === "teyitSonuclandi") {
      listeler.soruldu.push({ gun: g, sorular: sorulariGunu.get(g.id) ?? [], bekliyor: grup === "teyitBekliyor" });
    }

    // Bir kişinin bir günde tek gün kaydı vardır: satır sayısı = kişi sayısı
    const gec = g.gec_kalma_dk ?? 0;
    const erken = g.erken_cikis_dk ?? 0;
    if (gec > 0) listeler.gec.push(g);
    if (gec + erken > 0) listeler.eksik.push(g);

    const onayliDk = g.fazla_mesai_dk ?? 0;
    const bekleyenDk = (bekleyenGunu.get(g.id) ?? []).reduce((t, b) => t + b.dakika, 0);
    if (onayliDk + bekleyenDk > 0) listeler.fm.push({ gun: g, onayliDk, bekleyenDk });
  }

  const topla = <T>(satirlar: T[], deger: (s: T) => number) => satirlar.reduce((t, s) => t + deger(s), 0);
  return {
    gruplar,
    toplamKayit: gunler.length,
    listeler,
    gecKalanKisi: listeler.gec.length,
    gecKalmaDk: topla(listeler.gec, (g) => g.gec_kalma_dk ?? 0),
    erkenCikisDk: topla(listeler.eksik, (g) => g.erken_cikis_dk ?? 0),
    onayliFmDk: topla(listeler.fm, (f) => f.onayliDk),
    bekleyenFmDk: topla(listeler.fm, (f) => f.bekleyenDk),
  };
}

// ---------------------------------------------------------------------
// Amir panosu: bugünkü ekip
// ---------------------------------------------------------------------

export type EkipPlani = {
  calisan_id: number;
  ik_onay_durumu?: string;
  vardiya: { kod: string; ad?: string; baslangic: string } | null;
  calisan?: { id: number; ad: string; soyad: string; sicil_no: string } | null;
};

// "Planlı çalışan" kartı ve listesi: vardiyası olan, bugün izinli olmayan planlar.
// "İzinli" kartı ve listesi: bugün izinli olan çalışanlar (her kişi bir kez). İzin türü bu listede yoktur.
export function ekibiAyir<T extends EkipPlani>(planlar: T[], izinliIdler: Iterable<number>) {
  const izinli = new Set(izinliIdler);
  const planli = planlar.filter((p) => p.vardiya && !izinli.has(p.calisan_id));
  return { planli, izinliIdler: [...izinli] };
}
