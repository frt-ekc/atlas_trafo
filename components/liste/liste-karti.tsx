import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type Ozellikler = {
  baslik: ReactNode; // ör. uyarı türü
  kisi?: ReactNode; // ilgili kişi(ler) ve sicil
  zaman?: ReactNode; // sağ üstte
  children: ReactNode; // mesajın tamamı (kesilmez, satır içinde sarar)
  alt?: ReactNode; // sol altta küçük bilgi (ör. kim gördü)
  eylemler?: ReactNode; // sağ altta düğmeler
  secim?: ReactNode; // solda onay kutusu (toplu işlem)
  vurgu?: "karar" | "bilgi"; // "karar": başlığın yanında "İnceleme bekliyor" etiketi
  yeni?: boolean; // başta küçük nokta
  soluk?: boolean; // görülmüş / kapanmış kayıt
};

// Tablo yerine kart olarak gösterilen liste satırı (iOS kartı gibi: belirgin ince çerçeve, geniş köşe).
// Yazı renk sırası her kartta aynıdır:
//   başlık koyu ve kalın · kişi vurgu renginde · mesaj iç panelde normal · zaman ve ayrıntılar gri.
// Düğmeler ve "kim gördü" bilgisi altta, ince bir çizgiyle ayrılmış satırdadır.
export function ListeKarti({ baslik, kisi, zaman, children, alt, eylemler, secim, vurgu = "bilgi", yeni, soluk }: Ozellikler) {
  return (
    <article className={cn("flex gap-3 rounded-2xl border bg-card px-4 pt-3.5 pb-3", soluk && "bg-card/75")}>
      {secim && <div className="pt-0.5">{secim}</div>}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h3 className="flex flex-wrap items-center gap-2 text-base font-bold tracking-tight text-foreground">
            {yeni && (
              <>
                <span className="size-2 shrink-0 rounded-full bg-(--vurgu-canli)" aria-hidden />
                <span className="sr-only">Yeni:</span>
              </>
            )}
            {baslik}
            {vurgu === "karar" && (
              <span className="rounded-full bg-(--vurgu-canli)/10 px-2 py-0.5 text-[0.6875rem] font-semibold text-(--vurgu-canli)">
                İnceleme bekliyor
              </span>
            )}
          </h3>
          {zaman && <div className="text-xs text-muted-foreground tabular-nums">{zaman}</div>}
        </header>
        {kisi && <div className="text-sm font-semibold text-(--vurgu-canli) [&_a]:font-semibold [&_a]:text-(--vurgu-canli) [&_.font-mono]:font-medium [&_.font-mono]:text-foreground/60">{kisi}</div>}
        {/* Mesaj ayrı, çok açık indigo tonlu bir iç panelde: başlık ve kişiden görsel olarak ayrılır */}
        <div className="rounded-xl border border-(--vurgu-canli)/15 bg-(--vurgu-canli)/[0.06] px-3 py-2.5 text-sm leading-relaxed break-words text-foreground dark:border-white/8 dark:bg-white/[0.04]">
          {children}
        </div>
        {(alt || eylemler) && (
          <footer className="mt-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-foreground/[0.07] pt-2.5">
            <div className="text-xs font-medium text-foreground/60">{alt}</div>
            {eylemler && <div className="ml-auto flex flex-wrap items-center gap-2">{eylemler}</div>}
          </footer>
        )}
      </div>
    </article>
  );
}
