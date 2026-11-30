// İK ana sayfasındaki "Son işlenen günün özeti" panosunun hesapları.
// Bu dosya veritabanına gitmez: satırları alır, sayar. Böylece Node'un kendi test aracıyla
// veritabanı olmadan sınanabilir (lib/gunun-ozeti.test.mjs). Bu yüzden "@/..." içe aktarması yoktur.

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
// Günün kayıtlarını sınıflandırma
// ---------------------------------------------------------------------

export type GunSatiri = {
  id: number;
  durum: string;
  vardiya_id: number | null;
  gec_kalma_dk: number | null;
  erken_cikis_dk: number | null;
  fazla_mesai_dk: number | null;
};
export type DuzeltmeSatiri = { gun_kaydi_id: number; kaynak: string; kanit_kaydi_id: number | null };

// Her gün kaydı TEK bir gruba girer. Sıra önemlidir (üstteki kazanır):
//   izinli  → izinli ya da raporlu gün
//   soruldu → gün için amire soru açılmış (kanıtla bir kısmı düzeltilmiş olsa bile)
//   kanitla → gece işi kapı / yemekhane / servis kaydıyla düzeltmiş
//   dogru   → planlı, "tamam" ve hiç düzeltme yok (kendiliğinden doğru)
//   diger   → yukarıdakilerin hiçbiri: resmî tatil, plansız gelinen gün, sorusuz amir/İK düzeltmesi vb.
export type Grup = "izinli" | "soruldu" | "kanitla" | "dogru" | "diger";

export type GunOzeti = {
  gruplar: Record<Grup, number>;
  toplamKayit: number;
  gecKalanKisi: number;
  gecKalmaDk: number;
  erkenCikisDk: number;
  fazlaMesaiDk: number; // onaylı (gun_kaydi.fazla_mesai_dk); İK onayı bekleyen ayrıca eklenir
};

export function grupBul(
  g: GunSatiri,
  soruluGunler: Set<number>,
  kanitlaDuzeltilen: Set<number>,
  duzeltilen: Set<number>,
): Grup {
  if (g.durum === "izinli" || g.durum === "raporlu") return "izinli";
  if (soruluGunler.has(g.id)) return "soruldu";
  if (kanitlaDuzeltilen.has(g.id)) return "kanitla";
  if (g.durum === "tamam" && g.vardiya_id !== null && !duzeltilen.has(g.id)) return "dogru";
  return "diger";
}

// gunler: o günün gün kayıtları; soruluGunIdleri: o gün için açılmış soruların gun_kaydi_id'leri;
// duzeltmeler: o günün düzeltmeleri. Süre ve sayı tanımları Departmanlar ekranıyla (v_departman_ozet) aynıdır.
export function gunuOzetle(gunler: GunSatiri[], soruluGunIdleri: number[], duzeltmeler: DuzeltmeSatiri[]): GunOzeti {
  const sorulu = new Set(soruluGunIdleri);
  const duzeltilen = new Set(duzeltmeler.map((d) => d.gun_kaydi_id));
  // Gece işinin kanıta dayanan düzeltmesi (izne dayanan otomatik düzeltme sayılmaz)
  const kanitla = new Set(
    duzeltmeler.filter((d) => d.kaynak === "gece_isi" && d.kanit_kaydi_id !== null).map((d) => d.gun_kaydi_id),
  );

  const gruplar: Record<Grup, number> = { izinli: 0, soruldu: 0, kanitla: 0, dogru: 0, diger: 0 };
  let gecKalanKisi = 0;
  let gecKalmaDk = 0;
  let erkenCikisDk = 0;
  let fazlaMesaiDk = 0;

  for (const g of gunler) {
    gruplar[grupBul(g, sorulu, kanitla, duzeltilen)] += 1;
    // Bir kişinin bir günde tek gün kaydı vardır: satır sayısı = kişi sayısı
    if ((g.gec_kalma_dk ?? 0) > 0) gecKalanKisi += 1;
    gecKalmaDk += g.gec_kalma_dk ?? 0;
    erkenCikisDk += g.erken_cikis_dk ?? 0;
    fazlaMesaiDk += g.fazla_mesai_dk ?? 0;
  }

  return { gruplar, toplamKayit: gunler.length, gecKalanKisi, gecKalmaDk, erkenCikisDk, fazlaMesaiDk };
}
