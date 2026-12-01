import Image from "next/image";
import { ShieldCheckIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import fabrika from "@/public/gorsel/atlas_fabrika.jpg";
import { supabaseAyarlari } from "@/lib/supabase/ayarlar";
import { GirisFormu } from "./giris-formu";

export const metadata = { title: "Giriş" };

// Atlas işareti temanın vurgu rengine boyanır (beyaz PNG maske olarak kullanılır)
function AtlasIsareti({ className }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label="Atlas Trafo"
      className={className}
      style={{
        maskImage: "url(/logo/atlas_isaret_beyaz.png?v=2)",
        maskSize: "contain",
        maskRepeat: "no-repeat",
        WebkitMaskImage: "url(/logo/atlas_isaret_beyaz.png?v=2)",
        WebkitMaskSize: "contain",
        WebkitMaskRepeat: "no-repeat",
      }}
    />
  );
}

export default function GirisSayfasi() {
  const ayarlarHazir = supabaseAyarlari() !== null;

  return (
    <main className="relative isolate flex min-h-svh flex-1 flex-col items-center justify-center gap-6 bg-[#1f2357] px-4 py-8">
      {/* Arka plan: fabrika fotoğrafı, pencereye sabit. Bulanıklık yalnızca geniş ekranda: telefonda büyük bir
          görüntüyü bulanıklaştırmak kaydırmayı ve açılışı yavaşlatıyordu; orada koyu örtü yeterli. */}
      <div className="fixed inset-0 -z-20 transform-gpu md:-inset-2" aria-hidden>
        <Image
          src={fabrika}
          alt=""
          fill
          priority
          unoptimized // 185 KB'lık dosya olduğu gibi gider; büyük ekran için kopya üretmek ilk açılışı geciktiriyordu
          placeholder="blur" // fotoğraf gelene kadar küçük bulanık ön izlemesi görünür
          sizes="100vw"
          className="object-cover object-[34%_top] md:blur-[3px] lg:object-top"
        />
      </div>
      {/* Logonun lacivertiyle örtü: üstte gök mavisi ışıma, kenarlara doğru koyulaşma. Göz ortadaki karta gider. */}
      <div
        className="fixed inset-0 -z-10"
        style={{
          background:
            "radial-gradient(900px 520px at 50% -10%, rgb(106 155 252 / 0.35), transparent 70%), radial-gradient(ellipse at center, rgb(31 35 87 / 0.35) 0%, rgb(20 23 62 / 0.82) 100%), linear-gradient(rgb(44 49 120 / 0.35), rgb(44 49 120 / 0.35))",
        }}
        aria-hidden
      />

      {/* Giriş kartı: açık temadaki gibi renk geçişli zemin (beyazdan buza, sol üstte gök mavisi ışıma),
          ince beyaz kenar ve üst kenarda parlaklık. Arka plan bulanıklığı yok: kart neredeyse opak, bulanıklık
          görünmüyordu ama kart açılırken her karede yeniden hesaplanıyordu. */}
      <section
        className="giris-karti relative flex w-full max-w-[23rem] flex-col gap-6 overflow-hidden rounded-[1.75rem] border border-white/50 px-6 pt-8 pb-6 shadow-2xl shadow-[#0b0e28]/60 sm:px-7"
        style={{
          background:
            "radial-gradient(460px 280px at 0% 0%, rgb(106 155 252 / 0.55), transparent 68%), radial-gradient(380px 300px at 100% 100%, rgb(126 200 214 / 0.7), transparent 68%), radial-gradient(300px 200px at 100% 0%, rgb(67 82 196 / 0.18), transparent 70%), linear-gradient(165deg, rgb(250 252 255 / 0.96) 0%, rgb(230 238 252 / 0.95) 50%, rgb(208 232 238 / 0.95) 100%)",
        }}
      >
        <span
          className="pointer-events-none absolute inset-x-8 top-0 h-px bg-linear-to-r from-transparent via-white to-transparent"
          aria-hidden
        />
        <div className="flex flex-col items-center gap-4 text-center">
          {/* Orijinal logo: logonun laciverti */}
          <AtlasIsareti className="block h-8 w-[127px] bg-[#2c3178]" />
          <div className="flex flex-col items-center gap-3">
            <h1 className="giris-baslik text-[1.2rem] leading-tight font-bold tracking-tight sm:whitespace-nowrap">Personel Devam Kontrol Sistemi</h1>
            {/* Alt yazı: ince ayraç çizgilerinin arasında, kalkan simgeli sade yazı */}
            <div className="flex w-full items-center gap-2.5">
              <span className="h-px flex-1 bg-linear-to-r from-transparent to-[#2c3178]/20" aria-hidden />
              <ShieldCheckIcon className="size-3.5 shrink-0 text-[#4352c4]" aria-hidden />
              <span className="h-px flex-1 bg-linear-to-l from-transparent to-[#2c3178]/20" aria-hidden />
            </div>
            <div className="text-[0.8125rem] leading-snug font-medium text-[#2c3178]/75">
              Kurumsal e-posta adresi ve şifre ile giriş yapınız.
            </div>
          </div>
        </div>
        {ayarlarHazir ? (
          <GirisFormu />
        ) : (
          <Alert>
            <AlertTitle>Sistem yapılandırması eksik</AlertTitle>
            <AlertDescription>
              Sistem yöneticisi ile iletişime geçilmelidir.
            </AlertDescription>
          </Alert>
        )}
      </section>
    </main>
  );
}
