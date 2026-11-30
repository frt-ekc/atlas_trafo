// Devam oranı: kesinleşmiş çalışılan gün / (çalışılan gün + devamsız gün) × 100.
// Departmanlar ekranındaki özet kartı, tablo ve grafikler bu tek fonksiyonu kullanır;
// formül değişirse yalnızca burası değişir.
// Hiç gün yoksa (payda 0) oran yoktur: null döner, ekranda "—" yazılır.
export function devamOrani(calisilanGun: number, devamsizGun: number): number | null {
  const toplam = calisilanGun + devamsizGun;
  return toplam > 0 ? (calisilanGun / toplam) * 100 : null;
}

// %96,4 biçiminde yazı (Türkçe ondalık virgül); oran yoksa "—"
export function oranMetni(oran: number | null): string {
  return oran === null ? "—" : `%${oran.toLocaleString("tr-TR", { maximumFractionDigits: 1 })}`;
}
