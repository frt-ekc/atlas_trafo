import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type Ton = "notr" | "dikkat" | "iyi";

// Ana sayfadaki sayı kartı. Bağlantı verilirse kartın tamamı ilgili ekrana gider.
export function OzetKarti({
  baslik,
  deger,
  aciklama,
  href,
  ton = "notr",
  secili,
  kaydirma = true,
  sabitDuzen = false,
}: {
  baslik: string;
  deger: ReactNode;
  aciklama?: ReactNode;
  href?: string;
  ton?: Ton;
  // Kart aynı sayfada bir liste açıp kapatıyorsa: liste açıkken true (kart vurgulanır)
  secili?: boolean;
  // false: bağlantı sayfayı başa kaydırmaz (aynı sayfada liste açan kartlar için)
  kaydirma?: boolean;
  // true: değer uzunluğu ne olursa olsun düzen aynıdır: sol üstte başlık, sağ üstte değer, altta açıklama.
  // Kart, ızgara hücresinin tüm yüksekliğini doldurur (eşit yükseklik için OzetIzgarasi ikiSutun ile).
  sabitDuzen?: boolean;
}) {
  // Sade, kısa kart: solda başlık ve açıklama, sağda sayı. Dar ekranda (ör. 13" dizüstü) başlık ve
  // açıklama "…" ile kesilmez, alt satıra geçer; açıklama en fazla iki satır olur.
  // Uzun değer (ör. "12.416 sa 41 dk") başlığı sıkıştırmasın diye başlığın altına iner.
  const uzun = !sabitDuzen && typeof deger === "string" && deger.length > 7;
  // Izgara: kısa değerde sayı sağda iki satırı kaplar; uzun değerde başlık, sayı ve açıklama alt alta.
  const icerik = (
    <>
      <div className="min-w-0 text-[0.8125rem] leading-snug font-medium text-pretty">{baslik}</div>
      <div
        className={cn(
          "font-semibold whitespace-nowrap tabular-nums",
          sabitDuzen
            ? "col-start-2 row-start-1 self-start text-xl leading-snug"
            : uzun
              ? "text-lg"
              : "col-start-2 row-span-2 row-start-1 self-center text-xl",
          ton === "dikkat" && "text-(--vurgu-canli)",
          ton === "iyi" && "text-iyi",
        )}
      >
        {deger}
      </div>
      {aciklama && (
        <div
          className={cn(
            "line-clamp-2 min-w-0 text-xs leading-snug text-pretty text-muted-foreground",
            sabitDuzen && "col-span-2 self-end",
          )}
          title={typeof aciklama === "string" ? aciklama : undefined}>
          {aciklama}
        </div>
      )}
    </>
  );

  const sinif = cn(
    "grid items-center gap-x-3 gap-y-0.5 rounded-xl border bg-card px-3.5 py-2.5",
    uzun ? "grid-cols-1" : "grid-cols-[minmax(0,1fr)_auto]",
    // Sabit düzen: 1. satır başlık + değer, 2. satır açıklama; kart uzarsa açıklama alta yaslanır
    sabitDuzen && "h-full grid-rows-[auto_1fr] items-start gap-y-1",
    secili && "bg-accent/50 ring-2 ring-ring/40",
  );

  return href ? (
    <Link
      href={href}
      scroll={kaydirma}
      aria-expanded={secili === undefined ? undefined : secili}
      className={cn(sinif, "transition-[transform,box-shadow,background-color] hover:-translate-y-px hover:bg-accent/40 hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/50 outline-none")}>
      {icerik}
    </Link>
  ) : (
    <div className={sinif}>{icerik}</div>
  );
}

// ikiSutun: telefonda tek sütun, tablet ve üstünde her satırda eşit genişlikte 2 kart.
// auto-rows-fr bütün satırları en uzun kartın yüksekliğine eşitler.
export function OzetIzgarasi({ children, ikiSutun = false }: { children: ReactNode; ikiSutun?: boolean }) {
  return (
    <div className={cn("grid gap-2.5", ikiSutun ? "auto-rows-fr sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4")}>
      {children}
    </div>
  );
}
