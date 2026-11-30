// Ay karşılaştırması: iki ayın gün kayıtlarından göstergeler, departman ve kişi farkları.
// Saf hesap (veritabanı yok); sayfa veriyi okur, burası sayar. Test: lib/karsilastirma.test.mjs
//
// Aylar iş günü sayısı bakımından farklıdır (ör. 29 Ekim tatil). Bu yüzden toplam adet yerine
// planlı iş gününe oran kullanılır: "geç kalınan gün / planlı gün".

// Planlı iş günü sayılan durumlar. İzinli, raporlu, tatil ve planı olmayan gün paydaya girmez.
export const PLANLI_DURUMLAR = ["tamam", "eksik", "soru_bekliyor", "devamsiz_suphesi", "devamsiz"] as const;

export type GunSatiri = {
  calisan_id: number;
  durum: string;
  gec_kalma_dk: number | null;
  erken_cikis_dk: number | null;
  fazla_mesai_dk: number | null;
  giris_kaynagi: string | null;
  cikis_kaynagi: string | null;
};

// Yön: "dusuk" = azalması iyidir; "notr" = iyi ya da kötü sayılmaz (ör. fazla mesai)
export type Yon = "dusuk" | "notr";

export type OlcuKodu = "devamsiz" | "gec" | "erken" | "mesai" | "giris" | "cikis";

export type Olcu = {
  kod: OlcuKodu;
  ad: string; // kart başlığı
  kisa: string; // tablo ve kişi listesi için
  aciklama: string; // neyin sayıldığı
  yon: Yon;
  sayilir: (g: GunSatiri) => boolean;
};

// PDKS'den gelmeyen saat: kanıtla (kapı, servis), amir cevabıyla ya da İK düzeltmesiyle yazılmış
const pdksDisi = (kaynak: string | null) => kaynak !== null && kaynak !== "pdks";

export const OLCULER: Olcu[] = [
  {
    kod: "gec",
    ad: "Geç kalma",
    kisa: "Geç kalma",
    aciklama: "Toleransı aşan geç girişin olduğu gün",
    yon: "dusuk",
    sayilir: (g) => (g.gec_kalma_dk ?? 0) > 0,
  },
  {
    kod: "erken",
    ad: "Erken çıkış",
    kisa: "Erken çıkış",
    aciklama: "Vardiya bitmeden çıkılan gün",
    yon: "dusuk",
    sayilir: (g) => (g.erken_cikis_dk ?? 0) > 0,
  },
  {
    kod: "devamsiz",
    ad: "Devamsızlık",
    kisa: "Devamsız",
    aciklama: "İK'nın devamsız kararı verdiği gün",
    yon: "dusuk",
    sayilir: (g) => g.durum === "devamsiz",
  },
  {
    kod: "giris",
    ad: "PDKS girişi eksik",
    kisa: "Giriş eksik",
    aciklama: "Girişin kanıtla, amirle ya da İK'yla tamamlandığı gün",
    yon: "dusuk",
    sayilir: (g) => pdksDisi(g.giris_kaynagi),
  },
  {
    kod: "cikis",
    ad: "PDKS çıkışı eksik",
    kisa: "Çıkış eksik",
    aciklama: "Çıkışın kanıtla, amirle ya da İK'yla tamamlandığı gün",
    yon: "dusuk",
    sayilir: (g) => pdksDisi(g.cikis_kaynagi),
  },
  {
    kod: "mesai",
    ad: "Fazla mesai",
    kisa: "Fazla mesai",
    aciklama: "Onaylı fazla mesai yazılan gün",
    yon: "notr",
    sayilir: (g) => (g.fazla_mesai_dk ?? 0) > 0,
  },
];

export function olcuBul(kod: string): Olcu {
  return OLCULER.find((o) => o.kod === kod) ?? OLCULER[0];
}

// Bir kümenin (bütün fabrika, bir departman, bir kişi) bir aydaki sayımı
export type Sayim = { planli: number; adet: Record<OlcuKodu, number> };

const bosAdet = (): Record<OlcuKodu, number> => ({ devamsiz: 0, gec: 0, erken: 0, mesai: 0, giris: 0, cikis: 0 });

export function say(gunler: GunSatiri[]): Sayim {
  const adet = bosAdet();
  let planli = 0;
  for (const g of gunler) {
    if (!(PLANLI_DURUMLAR as readonly string[]).includes(g.durum)) continue;
    planli++;
    for (const o of OLCULER) if (o.sayilir(g)) adet[o.kod]++;
  }
  return { planli, adet };
}

// Yüzde (0–100); planlı gün yoksa null
export function oran(s: Sayim, kod: OlcuKodu): number | null {
  return s.planli > 0 ? (s.adet[kod] / s.planli) * 100 : null;
}

// Gruplara ayırıp say (anahtar: departman ya da kişi)
export function grupla(gunler: GunSatiri[], anahtar: (g: GunSatiri) => number | null): Map<number, Sayim> {
  const kume = new Map<number, GunSatiri[]>();
  for (const g of gunler) {
    const k = anahtar(g);
    if (k === null) continue;
    const liste = kume.get(k);
    if (liste) liste.push(g);
    else kume.set(k, [g]);
  }
  return new Map([...kume].map(([k, l]) => [k, say(l)]));
}

export type Egilim = "kotu" | "iyi" | "ayni" | "notr";

// Fark yorumu. Yüzde puanı farkı çok küçükse (±0,05) "değişmedi" sayılır.
export function egilim(onceki: number | null, sonraki: number | null, yon: Yon): Egilim {
  if (onceki === null || sonraki === null) return "ayni";
  const fark = sonraki - onceki;
  if (Math.abs(fark) < 0.05) return "ayni";
  if (yon === "notr") return "notr";
  return fark > 0 ? "kotu" : "iyi";
}

// Kişi farkı: aynı kişinin iki aydaki gün adedi. Kişi başına planlı gün az olduğu için
// oran yerine adet kullanılır ("2 gün → 5 gün"). Her iki ayda da planlı günü olan kişiler alınır.
export type KisiFarki = { calisanId: number; onceki: number; sonraki: number; fark: number };

export function kisiFarklari(
  onceki: Map<number, Sayim>,
  sonraki: Map<number, Sayim>,
  kod: OlcuKodu,
): { kotulesen: KisiFarki[]; iyilesen: KisiFarki[]; ayni: number } {
  const farklar: KisiFarki[] = [];
  let ayni = 0;
  for (const [id, b] of sonraki) {
    const a = onceki.get(id);
    if (!a || a.planli === 0 || b.planli === 0) continue;
    const fark = b.adet[kod] - a.adet[kod];
    if (fark === 0) ayni++;
    else farklar.push({ calisanId: id, onceki: a.adet[kod], sonraki: b.adet[kod], fark });
  }
  // Büyük fark önce; eşitse sicil sırası (çağıran id sırasını korur) yerine id ile sabit sıra
  const sirala = (x: KisiFarki, y: KisiFarki) => Math.abs(y.fark) - Math.abs(x.fark) || x.calisanId - y.calisanId;
  return {
    kotulesen: farklar.filter((f) => f.fark > 0).sort(sirala),
    iyilesen: farklar.filter((f) => f.fark < 0).sort(sirala),
    ayni,
  };
}

// "%2,81" (Türkçe ondalık virgül); oran yoksa "—"
export function yuzdeMetni(deger: number | null, basamak = 2): string {
  return deger === null ? "—" : `%${deger.toLocaleString("tr-TR", { minimumFractionDigits: basamak, maximumFractionDigits: basamak })}`;
}

// "+0,59 puan" / "−0,27 puan" / "0,00 puan"
export function puanMetni(onceki: number | null, sonraki: number | null): string {
  if (onceki === null || sonraki === null) return "—";
  const fark = sonraki - onceki;
  const mutlak = Math.abs(fark).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (mutlak === "0,00") return "0,00 puan";
  return `${fark > 0 ? "+" : "−"}${mutlak} puan`;
}
