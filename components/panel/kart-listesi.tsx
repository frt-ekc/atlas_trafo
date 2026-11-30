import Link from "next/link";
import type { ReactNode } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TabloKutusu } from "@/components/liste/tablo-kutusu";

// Ana sayfada bir kart tıklanınca kartların altında açılan kısa liste.
// Kartın sayısı = bu listenin satır sayısı. Uzun listede yalnızca ilk 50 satır gösterilir.
export const KART_LISTESI_SINIRI = 50;

export type KartListesiSatiri = {
  anahtar: string | number;
  href: string; // satırın tamamı bu adrese gider
  hucreler: ReactNode[]; // ilk hücre bağlantı metnidir (ör. çalışanın adı)
};

export function KartListesi({
  id,
  baslik,
  aciklama,
  kapatAdres,
  sutunlar,
  satirlar,
  alt,
}: {
  id: string;
  baslik: string;
  aciklama?: ReactNode;
  kapatAdres: string;
  sutunlar: string[];
  satirlar: KartListesiSatiri[];
  alt?: ReactNode; // tablonun altına (ör. süre toplamı)
}) {
  const gosterilen = satirlar.slice(0, KART_LISTESI_SINIRI);

  return (
    <section id={id} aria-labelledby={`${id}-baslik`} className="flex flex-col gap-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h3 id={`${id}-baslik`} className="text-base font-semibold">
            {baslik} <span className="font-normal text-muted-foreground tabular-nums">({satirlar.length})</span>
          </h3>
          {aciklama && <p className="text-sm text-muted-foreground">{aciklama}</p>}
        </div>
        <Link href={kapatAdres} scroll={false} className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
          Listeyi kapat
        </Link>
      </div>

      {satirlar.length === 0 ? (
        <p className="text-sm text-muted-foreground">Kayıt bulunmuyor.</p>
      ) : (
        <TabloKutusu>
          <Table>
            <TableHeader>
              <TableRow>
                {sutunlar.map((s) => <TableHead key={s}>{s}</TableHead>)}
              </TableRow>
            </TableHeader>
            <TableBody>
              {gosterilen.map((s) => (
                // Satırın tamamı tıklanır: ilk hücredeki bağlantı satırı kaplar (after:inset-0)
                <TableRow key={s.anahtar} className="relative hover:bg-muted/60">
                  {s.hucreler.map((h, i) => (
                    <TableCell key={i} className={i === 0 ? "font-medium" : "text-sm"}>
                      {i === 0 ? (
                        <Link href={s.href} className="underline-offset-4 after:absolute after:inset-0 hover:underline">
                          {h}
                        </Link>
                      ) : (
                        h
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TabloKutusu>
      )}
      {satirlar.length > KART_LISTESI_SINIRI && (
        <p className="text-sm text-muted-foreground">
          İlk {KART_LISTESI_SINIRI} gösteriliyor (toplam {satirlar.length}).
        </p>
      )}
      {alt}
    </section>
  );
}
