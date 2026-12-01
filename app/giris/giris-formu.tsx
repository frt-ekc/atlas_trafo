"use client";

import { ArrowRightIcon, CheckIcon, EyeIcon, EyeOffIcon, LoaderCircleIcon, LockIcon, MailIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { girisYap, type GirisDurumu } from "./actions";

// Başarılı girişten sonraki geçiş süresi (ms). Hareket azaltma tercihi varsa beklenmez.
// Onay işareti animasyonu yaklaşık 1,8 sn'de tamamlanır; kısa bir an ekranda kalır.
const GECIS_SURESI = 2200;

export function GirisFormu() {
  // useActionState: formu sunucudaki girisYap'a gönderir, dönen hatayı ya da "tamam" bilgisini tutar.
  const [durum, gonder, bekliyor] = useActionState<GirisDurumu, FormData>(girisYap, {});
  const [sifreGorunur, setSifreGorunur] = useState(false);
  const router = useRouter();
  const dugme = useRef<HTMLButtonElement>(null);
  // Geçiş dairesinin merkezi (düğmenin ortası) ve ekranın en uzak köşesine yetecek yarıçap
  const [merkez, setMerkez] = useState<{ x: number; y: number; r: number } | null>(null);

  // Giriş doğruysa: geçiş efekti oynar, sonra ana sayfaya gidilir.
  useEffect(() => {
    if (!durum.tamam) return;
    const d = dugme.current?.getBoundingClientRect();
    const x = d ? d.left + d.width / 2 : innerWidth / 2;
    const y = d ? d.top + d.height / 2 : innerHeight / 2;
    setMerkez({ x, y, r: Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 4 });
    const azHareket = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Ana sayfa, onay işareti çizildikten sonra önceden yüklenir: yükleme işlemciyi meşgul edip
    // çizim animasyonunu takıltmasın diye animasyonun ortasında değil sonunda başlar.
    const on = setTimeout(() => router.prefetch("/"), azHareket ? 0 : 1500);
    const t = setTimeout(() => router.replace("/"), azHareket ? 0 : GECIS_SURESI);
    return () => {
      clearTimeout(on);
      clearTimeout(t);
    };
  }, [durum.tamam, router]);

  const tamam = Boolean(durum.tamam);

  return (
    <>
      <form action={gonder} className="flex flex-col gap-4" aria-busy={bekliyor || tamam}>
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
              disabled={tamam}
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
              disabled={tamam}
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
            ve ok kayar. Beklerken dönen simge, giriş doğruysa onay işareti. */}
        <button
          ref={dugme}
          type="submit"
          disabled={bekliyor || tamam}
          className="giris-dugmesi group relative mt-1 flex h-11 items-center justify-center gap-2 overflow-hidden rounded-xl text-[0.95rem] font-semibold text-white shadow-[0_10px_24px_-10px_rgb(44_49_120/0.75),inset_0_1px_0_rgb(255_255_255/0.22)] outline-none transition-[transform,box-shadow] duration-200 hover:shadow-[0_14px_30px_-10px_rgb(44_49_120/0.85),inset_0_1px_0_rgb(255_255_255/0.25)] focus-visible:ring-4 focus-visible:ring-[#6a9bfc]/45 active:scale-[0.98] disabled:cursor-default"
          style={{ background: "linear-gradient(110deg, #1c2058 0%, #2c3178 35%, #3f49a8 70%, #5b6de0 100%)" }}
        >
          <span className="giris-isik pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-linear-to-r from-transparent via-white/25 to-transparent" aria-hidden />
          {tamam ? (
            <>
              <CheckIcon className="relative size-4" strokeWidth={3} aria-hidden />
              <span className="relative">Giriş başarılı</span>
            </>
          ) : bekliyor ? (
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

      {/* Başarılı giriş geçişi: düğmeden başlayan renk geçişli bir daire ekranı kaplar; ortada logo,
          çizilerek beliren onay işareti ve "Başarıyla giriş yapıldı" yazısı; ardından ana sayfa açılır. Katman doğrudan body'ye taşınır (portal):
          kartın animasyonu ve bulanıklığı içindeki "fixed" öğeyi karta hapsediyordu. */}
      {tamam && merkez && createPortal(
        <div className="fixed inset-0 z-50 grid place-items-center overflow-hidden" role="status" aria-live="polite">
          {/* Akıcılık için: daire "clip-path" ile değil, büyüyen (scale) bir yuvarlakla açılır; ekran kartı
              bunu yeniden boyamadan yapar. Ardından tam ekran renk geçişli zemin saydamlıkla belirir. */}
          <span
            className="giris-daire absolute rounded-full"
            style={{ left: merkez.x - merkez.r, top: merkez.y - merkez.r, width: merkez.r * 2, height: merkez.r * 2 }}
            aria-hidden
          />
          <span className="giris-zemin absolute inset-0" aria-hidden />
          <div className="relative flex flex-col items-center gap-7 px-6 text-center text-white md:gap-9">
            <span
              className="giris-gecisi-logo block h-12 w-[190px] bg-white md:h-16 md:w-[254px]"
              style={{
                maskImage: "url(/logo/atlas_isaret_beyaz.png?v=2)",
                maskSize: "contain",
                maskRepeat: "no-repeat",
                WebkitMaskImage: "url(/logo/atlas_isaret_beyaz.png?v=2)",
                WebkitMaskSize: "contain",
                WebkitMaskRepeat: "no-repeat",
              }}
              aria-hidden
            />
            {/* Onay işareti: önce halka çizilir, içi dolar, sonra tik çizilir ve halka hafifçe zıplar */}
            <span className="giris-onay block" aria-hidden>
              <svg viewBox="0 0 88 88" className="size-24 md:size-32">
                <circle className="onay-ic" cx="44" cy="44" r="40" fill="rgb(255 255 255 / 0.16)" />
                <circle
                  className="onay-halka"
                  cx="44"
                  cy="44"
                  r="40"
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="4"
                  strokeLinecap="round"
                  transform="rotate(-90 44 44)"
                />
                <path
                  className="onay-tik"
                  d="M27 45.5 L38.5 57 L61 33"
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="5.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <span className="giris-gecisi-yazi text-[1.75rem] leading-tight md:text-[2.375rem] font-semibold tracking-tight [text-shadow:0_2px_12px_rgb(0_0_0/0.25)]">
              Başarıyla giriş yapıldı
            </span>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
