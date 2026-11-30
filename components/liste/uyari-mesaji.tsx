import type { ReactNode } from "react";
import { VURGU_DESENI, uyariParcala } from "@/lib/uyari-mesaji";

// Mesajın içinde yalnızca kart ve okuyucu kodları küçük etiket olur; tarih ve sayılar düz yazıdır
// (tek satırda çok fazla vurgu okumayı zorlaştırıyordu).
function kodlariIsaretle(metin: string): ReactNode[] {
  const parcalar: ReactNode[] = [];
  let son = 0;
  for (const m of metin.matchAll(VURGU_DESENI)) {
    const kod = m[2];
    if (!kod) continue;
    const i = m.index ?? 0;
    if (i > son) parcalar.push(metin.slice(son, i));
    parcalar.push(
      <span key={i} className="rounded-md bg-muted px-1 py-px font-mono text-[0.75rem] text-foreground">
        {kod}
      </span>,
    );
    son = i + kod.length;
  }
  if (son < metin.length) parcalar.push(metin.slice(son));
  return parcalar;
}

// Uyarı mesajı iki katmanlı: üstte ne olduğu (normal yazı), altta açıklama ve ne yapılacağı (gri, ayrı satırlar).
// Baştaki gün varsa cümlenin başında sade bir tarih olarak durur.
export function UyariMesaji({ mesaj }: { mesaj: string }) {
  const { gun, olay, ek } = uyariParcala(mesaj);
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-[0.9rem] font-medium text-foreground">
        {gun && <span className="mr-1.5 font-medium text-foreground tabular-nums">{gun} ·</span>}
        {kodlariIsaretle(olay)}
      </p>
      {ek.length > 0 && (
        <div className="flex flex-col gap-0.5 border-t border-(--vurgu-canli)/10 pt-1.5 text-[0.8125rem] text-foreground/70 dark:border-white/8">
          {ek.map((e) => (
            <p key={e}>{kodlariIsaretle(e)}</p>
          ))}
        </div>
      )}
    </div>
  );
}
