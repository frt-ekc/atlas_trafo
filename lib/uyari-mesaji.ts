// Uyarı mesajını ekranda düzenli göstermek için parçalara ayırır. Mesaj veritabanında tek metin
// olarak yazılır (ör. "24.11.2026: vardiya sonrası 100 dk kaldı; yazılı fazla mesai onayı yok. Karar İK'da.").
// Ekranda: baştaki gün ayrı, "ne oldu" ilk satırda, açıklama ve "ne yapılmalı" ayrı satırlarda.
// Metin değişmez, yalnızca bölünür; hiçbir kelime atılmaz. Test: lib/uyari-mesaji.test.mjs

export type UyariParcalari = {
  gun: string | null; // baştaki "24.11.2026:" ön eki
  olay: string; // ne oldu (ilk cümle ya da ilk ";" öncesi)
  ek: string[]; // açıklama, öneri (her biri ayrı satır)
};

const BUYUK = (t: string) => (t ? t.charAt(0).toLocaleUpperCase("tr") + t.slice(1) : t);
const NOKTALI = (t: string) => (/[.!?]$/.test(t) ? t : `${t}.`);

export function uyariParcala(mesaj: string): UyariParcalari {
  let metin = mesaj.trim().replace(/\s+/g, " ");

  // Kart ve okuyucu kodları parantez içinde yazılmışsa parantez kalkar: "kartı (K1010)" → "kartı K1010"
  metin = metin.replace(/\s*\(((?:GK|K|PDKS|KAPI|SRV|YMK)-?\d+)\)/g, " $1");

  let gun: string | null = null;
  const onEk = /^(\d{2}\.\d{2}\.\d{4}):\s*/.exec(metin);
  if (onEk) {
    gun = onEk[1];
    metin = BUYUK(metin.slice(onEk[0].length));
  }

  // Cümleler: noktadan sonra boşluk ve büyük harf / rakam (tarihlerdeki noktalar bölünmez)
  const cumleler = metin.split(/(?<=[.!?])\s+(?=[A-ZÇĞİÖŞÜ0-9])/).filter(Boolean);
  let olay = cumleler[0] ?? "";
  const ek = cumleler.slice(1);

  // İlk cümlede ";" varsa sonrası açıklamadır: "… okutma almamış olabilir; İK onayı bekliyor."
  const nokta = olay.indexOf("; ");
  if (nokta > 0) {
    ek.unshift(NOKTALI(BUYUK(olay.slice(nokta + 2))));
    olay = olay.slice(0, nokta);
  }

  return { gun, olay: NOKTALI(olay), ek: ek.map((e) => NOKTALI(e)) };
}

// Mesajın içinde öne çıkarılacak parçalar: tarih / saat, kart ve okuyucu kodu, süre ve adet
export const VURGU_DESENI =
  /(\d{2}\.\d{2}\.\d{4}(?: \d{2}:\d{2})?|\b\d{2}\.\d{4}\b|\b\d{2}:\d{2}\b)|((?:GK|PDKS|KAPI|SRV|YMK)-\d+|\bK\d{3,}\b)|(\b\d+ (?:dk|saniye|gün|kez|saat)\b)/g;
