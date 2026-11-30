// Gün kaydına saat girişi: kullanıcı yalnızca saati yazar ("07:10"), gün sorunun / kaydın gününden gelir.
// Bu dosya saati tam zamana çevirir ("2026-11-14T07:10"). Sunucu bu değere önceden olduğu gibi
// +03:00 ekler (zamanAl), RPC parametreleri değişmez.
// Veritabanına gitmez ve "@/..." içe aktarması yoktur: Node'un test aracıyla sınanır (lib/saat-girisi.test.mjs).
//
// Zamanlar Türkiye saatiyle "YYYY-MM-DDTHH:MM" metnidir (datetime-local biçimi; yerelZamanGirdisi üretir).

const SAAT = /^([01]\d|2[0-3]):[0-5]\d$/;
const ZAMAN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export const saatGecerliMi = (saat: string) => SAAT.test(saat);

// "2026-11-14" + n gün
export function gunKaydir(gun: string, n: number): string {
  const d = new Date(`${gun}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// İki yerel zaman arasındaki fark (dakika). Metinler aynı saat diliminde olduğu için UTC gibi okunabilir.
const dakika = (zaman: string) => Date.parse(`${zaman}:00Z`) / 60_000;

// Tam zamanın saat kısmı: "2026-11-14T07:10" → "07:10" (boş ya da bozuksa "")
export function saatKismi(zaman: string | null | undefined): string {
  return zaman && ZAMAN.test(zaman) ? zaman.slice(11, 16) : "";
}

// Giriş: günün kendisi ya da (gece yarısı başlayan vardiyada, ör. 00–08) bir önceki gün olabilir.
// Vardiya planı varsa plandaki başlangıca en yakın olan seçilir; plan yoksa günün kendisi.
//   gün 14.11, 08:00, plan 14.11 08:00 → 14.11 08:00
//   gün 14.11, 23:50, plan 14.11 00:00 (00–08 vardiyası) → 13.11 23:50
export function girisZamani(gun: string, saat: string, planliBaslangic: string | null): string | null {
  if (!saatGecerliMi(saat)) return null;
  const adaylar = [`${gun}T${saat}`, `${gunKaydir(gun, -1)}T${saat}`];
  if (!planliBaslangic || !ZAMAN.test(planliBaslangic)) return adaylar[0];
  const p = dakika(planliBaslangic);
  // Eşitlikte günün kendisi kalır (dizideki ilk aday)
  return adaylar.reduce((en, a) => (Math.abs(dakika(a) - p) < Math.abs(dakika(en) - p) ? a : en));
}

// Çıkış: günün kendisi ya da ertesi gün.
// - Giriş biliniyorsa (girilen ya da kayıtlı): girişten sonraki ilk zaman. Çıkış saati girişten küçükse ertesi gün.
//     giriş 14.11 08:00, çıkış 17:00 → 14.11 17:00;  giriş 14.11 23:00, çıkış 07:00 → 15.11 07:00
// - Giriş yoksa: plandaki bitişe en yakın olan (gece vardiyasında ertesi gün); plan da yoksa günün kendisi.
export function cikisZamani(gun: string, saat: string, giris: string | null, planliBitis: string | null): string | null {
  if (!saatGecerliMi(saat)) return null;
  const ayni = `${gun}T${saat}`;
  const ertesi = `${gunKaydir(gun, 1)}T${saat}`;
  if (giris && ZAMAN.test(giris)) return dakika(ayni) > dakika(giris) ? ayni : ertesi;
  if (planliBitis && ZAMAN.test(planliBitis)) {
    const p = dakika(planliBitis);
    return Math.abs(dakika(ertesi) - p) < Math.abs(dakika(ayni) - p) ? ertesi : ayni;
  }
  return ayni;
}

// Alanın yanındaki not: zaman günün kendisinde değilse "ertesi gün" / "önceki gün"
export function gunFarki(gun: string, zaman: string | null): "ertesi" | "onceki" | null {
  if (!zaman) return null;
  const z = zaman.slice(0, 10);
  if (z === gunKaydir(gun, 1)) return "ertesi";
  if (z === gunKaydir(gun, -1)) return "onceki";
  return null;
}
