// Veritabanında henüz kurulmamış bir görünüm ya da tablo okunduğunda PostgREST "PGRST205"
// (şema önbelleğinde yok), PostgreSQL "42P01" (ilişki yok) döner. Ekran bu durumda eski yoldan okur
// ve çökmez (kurulum sırasına dayanıklılık: migration canlıya kurulmadan ekran yayına çıkabilir).
export function gorunumYok(hata: { code?: string } | null | undefined): boolean {
  return hata?.code === "PGRST205" || hata?.code === "42P01";
}
