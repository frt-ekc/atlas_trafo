import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// Sade çubuk grafikler: kütüphane yok, düz HTML. Her değer yazıyla da gösterilir;
// renk ayırt edemeyen ya da ekran okuyucu kullanan biri de grafiği okuyabilir.

const yuzde = (pay: number, payda: number) => (payda > 0 ? Math.round((pay / payda) * 100) : 0);

export function GrafikKarti({ baslik, aciklama, children }: { baslik: string; aciklama?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-lg border bg-card p-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold">{baslik}</h2>
        {aciklama && <p className="text-sm text-muted-foreground">{aciklama}</p>}
      </div>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------------
// Parçalı tek çubuk: bir bütünün nasıl bölündüğü (ör. düzeltmeleri kim yaptı)
// ---------------------------------------------------------------------
// kaydirma: false ise bağlantı sayfayı başa kaydırmaz (aynı sayfada liste açan dilimler için)
export type Dilim = { etiket: string; deger: number; renk: string; desenli?: boolean; href?: string; kaydirma?: boolean };

export function ParcaliCubuk({ dilimler, birim }: { dilimler: Dilim[]; birim: string }) {
  const toplam = dilimler.reduce((t, d) => t + d.deger, 0);
  const gorunen = dilimler.filter((d) => d.deger > 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex h-3.5 w-full overflow-hidden rounded-full bg-muted" role="img" aria-label={dilimler.map((d) => `${d.etiket}: ${d.deger}`).join(", ")}>
        {gorunen.map((d) => (
          <div
            key={d.etiket}
            className={cn("h-full border-r-2 border-card last:border-r-0", d.desenli && "desenli")}
            style={{ width: `${(d.deger / toplam) * 100}%`, backgroundColor: d.renk }}
          />
        ))}
      </div>

      <ul className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
        {dilimler.map((d) => {
          const icerik = (
            <>
              <span className={cn("size-3 shrink-0 rounded-sm", d.desenli && "desenli")} style={{ backgroundColor: d.renk }} aria-hidden />
              <span className="flex-1 text-sm">{d.etiket}</span>
              <span className="text-sm font-semibold tabular-nums">{d.deger}</span>
              <span className="w-10 text-right text-xs text-muted-foreground tabular-nums">%{yuzde(d.deger, toplam)}</span>
            </>
          );
          return (
            <li key={d.etiket}>
              {d.href ? (
                <Link href={d.href} scroll={d.kaydirma ?? true} className="-mx-2 flex items-center gap-2.5 rounded-md px-2 py-1 transition-colors hover:bg-muted">
                  {icerik}
                </Link>
              ) : (
                <div className="flex items-center gap-2.5 py-1">{icerik}</div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted-foreground">
        Toplam {toplam} {birim}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------
// Yatay çubuklar: her satır bir yüzde (ör. departmanların devam oranı).
// Ölçek her zaman 0–100'dür; sıra çağıranın verdiği sıradır (sıralama yapmaz).
// Tek renk kullanılır: renk iyi/kötü anlamı taşımaz, puanlama hissi vermez.
// ---------------------------------------------------------------------
export type Cubuk = { etiket: string; yuzde: number | null; metin: string; href?: string };

export function YatayCubuklar({ cubuklar, etiketGenisligi = "w-40" }: { cubuklar: Cubuk[]; etiketGenisligi?: string }) {
  return (
    <ul className="flex flex-col gap-2">
      {cubuklar.map((c) => {
        const icerik = (
          <>
            <span className={cn("shrink-0 truncate text-sm", etiketGenisligi)} title={c.etiket}>{c.etiket}</span>
            <span className="h-3 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
              <span
                className="block h-full rounded-full"
                style={{ width: `${Math.max(0, Math.min(100, c.yuzde ?? 0))}%`, backgroundColor: "var(--chart-2)" }}
              />
            </span>
            <span className="w-14 shrink-0 text-right text-sm font-medium tabular-nums">{c.metin}</span>
          </>
        );
        return (
          <li key={c.etiket}>
            {c.href ? (
              <Link href={c.href} scroll={false} className="-mx-2 flex items-center gap-3 rounded-md px-2 py-0.5 transition-colors hover:bg-muted">
                {icerik}
              </Link>
            ) : (
              <div className="flex items-center gap-3 py-0.5">{icerik}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
