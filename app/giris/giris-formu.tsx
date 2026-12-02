"use client";

import { ArrowRightIcon, EyeIcon, EyeOffIcon, LoaderCircleIcon, LockIcon, MailIcon } from "lucide-react";
import { useActionState, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { girisYap, type GirisDurumu } from "./actions";

export function GirisFormu() {
  // useActionState: formu sunucudaki girisYap'a gönderir, dönen hatayı tutar. Giriş doğruysa
  // sunucu ana sayfaya yönlendirir.
  const [durum, gonder, bekliyor] = useActionState<GirisDurumu, FormData>(girisYap, {});
  const [sifreGorunur, setSifreGorunur] = useState(false);

  return (
    <form action={gonder} className="flex flex-col gap-4" aria-busy={bekliyor}>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="eposta" className="text-[0.8125rem] font-semibold text-[#1a1e4a]/85">E-posta</label>
        <div className="giris-alani group relative">
          <MailIcon className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[#2c3178]/45 transition-colors group-focus-within:text-[#4352c4]" aria-hidden />
          <input
            id="eposta"
            name="eposta"
            type="email"
            autoComplete="username"
            defaultValue={durum.eposta}
            placeholder="E-posta adresiniz"
            required
            className="h-11 w-full rounded-xl border border-[#2c3178]/18 bg-white/85 pr-3 pl-10 text-[0.95rem] text-[#1a1e4a] shadow-[inset_0_1px_2px_rgb(31_35_87/0.06)] outline-none transition-[border-color,box-shadow,background-color] placeholder:text-[#1a1e4a]/35 hover:border-[#4352c4]/45 focus:border-[#4352c4] focus:bg-white focus:shadow-[0_0_0_4px_rgb(67_82_196/0.15)]"
          />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="sifre" className="text-[0.8125rem] font-semibold text-[#1a1e4a]/85">Şifre</label>
        <div className="giris-alani group relative">
          <LockIcon className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[#2c3178]/45 transition-colors group-focus-within:text-[#4352c4]" aria-hidden />
          <input
            id="sifre"
            name="sifre"
            type={sifreGorunur ? "text" : "password"}
            autoComplete="current-password"
            placeholder="••••••••"
            required
            className="h-11 w-full rounded-xl border border-[#2c3178]/18 bg-white/85 pr-11 pl-10 text-[0.95rem] text-[#1a1e4a] shadow-[inset_0_1px_2px_rgb(31_35_87/0.06)] outline-none transition-[border-color,box-shadow,background-color] placeholder:text-[#1a1e4a]/35 hover:border-[#4352c4]/45 focus:border-[#4352c4] focus:bg-white focus:shadow-[0_0_0_4px_rgb(67_82_196/0.15)]"
          />
          <button
            type="button"
            onClick={() => setSifreGorunur((g) => !g)}
            aria-label={sifreGorunur ? "Şifreyi gizle" : "Şifreyi göster"}
            aria-pressed={sifreGorunur}
            className="absolute top-1/2 right-1.5 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-[#2c3178]/50 outline-none transition-colors hover:bg-[#2c3178]/8 hover:text-[#2c3178] focus-visible:ring-2 focus-visible:ring-[#6a9bfc]"
          >
            {sifreGorunur ? <EyeOffIcon className="size-4" aria-hidden /> : <EyeIcon className="size-4" aria-hidden />}
          </button>
        </div>
      </div>

      {durum.hata && (
        <Alert variant="destructive" aria-live="polite">
          <AlertDescription>{durum.hata}</AlertDescription>
        </Alert>
      )}

      {/* Giriş düğmesi: laciverten indigoya geçiş, üzerine gelince parlak bir ışık soldan sağa geçer
          ve ok kayar. Beklerken dönen simge. */}
      <button
        type="submit"
        disabled={bekliyor}
        className="giris-dugmesi group relative mt-1 flex h-11 items-center justify-center gap-2 overflow-hidden rounded-xl text-[0.95rem] font-semibold text-white shadow-[0_10px_24px_-10px_rgb(44_49_120/0.75),inset_0_1px_0_rgb(255_255_255/0.22)] outline-none transition-[transform,box-shadow] duration-200 hover:shadow-[0_14px_30px_-10px_rgb(44_49_120/0.85),inset_0_1px_0_rgb(255_255_255/0.25)] focus-visible:ring-4 focus-visible:ring-[#6a9bfc]/45 active:scale-[0.98] disabled:cursor-default"
        style={{ background: "linear-gradient(110deg, #1c2058 0%, #2c3178 35%, #3f49a8 70%, #5b6de0 100%)" }}
      >
        <span className="giris-isik pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-linear-to-r from-transparent via-white/25 to-transparent" aria-hidden />
        {bekliyor ? (
          <>
            <LoaderCircleIcon className="relative size-4 animate-spin" aria-hidden />
            <span className="relative">Giriş yapılıyor…</span>
          </>
        ) : (
          <>
            <span className="relative">Giriş yap</span>
            <ArrowRightIcon className="relative size-4 transition-transform duration-200 group-hover:translate-x-1" aria-hidden />
          </>
        )}
      </button>
    </form>
  );
}
