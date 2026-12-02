// Soru süzgeçleri: Sorular ekranı ve ana sayfa kartları aynı tanımı kullanır, böylece
// kartta yazan sayı ile kartın açtığı listedeki kayıt sayısı hep aynı olur.

type RolBilgisi = { rol: string } | null;
export type SoruDurumBilgisi = { durum: string; atanan: RolBilgisi; eskale: RolBilgisi };

// İK'nın karar vereceği soru (soru_ik_karari): amirin "gelmedi / bilmiyorum" dediği soru, üst amir de
// süresinde cevaplamadığı için İK'ya geçen soru (ik_karari_bekliyor, T-39) ya da İK'ya eskale edilmiş /
// doğrudan İK'ya atanmış açık soru (ör. üst amiri olmayan amirin kendi günü).
export function ikteBekliyor(s: SoruDurumBilgisi): boolean {
  if (s.durum === "ik_karari_bekliyor") return true;
  return (s.durum === "acik" || s.durum === "eskale") && (s.eskale ?? s.atanan)?.rol === "ik";
}

// Amir cevabı bekleyen soru: açık ya da üst amire iletilmiş, sorumlusu İK değil (amir ya da üst amir).
// ikteBekliyor ile birlikte bütün kapanmamış soruları ayrık iki gruba böler.
export function amirdeBekliyor(s: SoruDurumBilgisi): boolean {
  return (s.durum === "acik" || s.durum === "eskale") && !ikteBekliyor(s);
}

// İK kararı bekleyen soru bu durumlardan birindedir; sorgu önce bunlarla daraltılır, sonra ikteBekliyor süzer
export const IK_SORU_DURUMLARI = ["ik_karari_bekliyor", "acik", "eskale"] as const;
