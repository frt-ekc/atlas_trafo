"use client";

import { ArrowRightIcon, LoaderCircleIcon } from "lucide-react";
import { useFormStatus } from "react-dom";
import { cikisYap } from "@/app/giris/actions";

// Oturum kartının altındaki çıkış düğmesi: kart genişliğinde, yazılı bir satır ("Çıkış yap  →").
// Üzerine gelince alttan sıcak kırmızı bir ışıma yükselir, yazı açılır ve ok sağa kayar.
// Basınca dönen simge görünür (çift tıklama olmaz).
function Dugme() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="group/cikis relative flex h-8 w-full items-center justify-between overflow-hidden rounded-lg border border-sidebar-foreground/12 bg-sidebar-foreground/[0.05] px-3 text-xs font-medium text-sidebar-foreground/75 outline-none transition-[border-color,color,transform] duration-200 hover:border-rose-300/45 hover:text-rose-50 focus-visible:ring-2 focus-visible:ring-sidebar-foreground/45 active:scale-[0.98] disabled:opacity-70"
    >
      {/* Üzerine gelince alttan yükselen sıcak ışıma */}
      <span
        className="pointer-events-none absolute inset-0 translate-y-full bg-linear-to-t from-rose-400/35 to-rose-400/5 transition-transform duration-300 group-hover/cikis:translate-y-0"
        aria-hidden
      />
      <span className="relative">{pending ? "Çıkış yapılıyor…" : "Çıkış yap"}</span>
      {pending ? (
        <LoaderCircleIcon className="relative size-3.5 animate-spin" aria-hidden />
      ) : (
        <ArrowRightIcon className="relative size-3.5 transition-transform duration-200 group-hover/cikis:translate-x-0.5" aria-hidden />
      )}
    </button>
  );
}

export function CikisDugmesi() {
  return (
    <form action={cikisYap} className="w-full">
      <Dugme />
    </form>
  );
}
