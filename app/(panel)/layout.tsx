import { SearchIcon } from "lucide-react";
import { CikisDugmesi } from "@/components/panel/cikis-dugmesi";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { cikisYap } from "@/app/giris/actions";
import { Konum } from "@/components/panel/konum";
import { MenuBaglantisi } from "@/components/panel/menu-baglantisi";
import { MenuGrubu } from "@/components/panel/menu-grubu";
import { MobilMenu } from "@/components/panel/mobil-menu";
import { MENU, gruplanmisMenu } from "@/lib/menu";
import { ROL_ADI, oturumKullanicisi, type OturumKullanicisi } from "@/lib/oturum";
import { IK_SORU_DURUMLARI, ikteBekliyor, type SoruDurumBilgisi } from "@/lib/soru";
import { tumSatirlar } from "@/lib/supabase/sayfali";
import { sunucuIstemcisi } from "@/lib/supabase/server";

// Menüdeki rozetler: bekleyen iş sayıları. Her sayı RLS'e göre kullanıcının görebildiğidir
// (amir yalnızca kendi sorularını sayar). Menüde olmayan sayfanın sayısı sorulmaz.
async function bekleyenSayilar(kullanici: OturumKullanicisi): Promise<Record<string, number>> {
  const yollar = new Set(MENU[kullanici.rol].map((o) => o.yol));
  const supabase = await sunucuIstemcisi();
  const SAYIM = { count: "exact", head: true } as const;
  const sorgular: [string, PromiseLike<{ count: number | null }>][] = [];
  if (yollar.has("/uyarilar")) sorgular.push(["/uyarilar", supabase.from("uyari").select("id", SAYIM).eq("goruldu", false)]);
  if (yollar.has("/sorular")) {
    if (kullanici.rol === "amir") {
      // Amir cevaplayacağı (kendisine atanmış ya da iletilmiş) soruları sayar; RLS süzer
      sorgular.push(["/sorular", supabase.from("amir_sorusu").select("id", SAYIM).in("durum", ["acik", "eskale"])]);
    } else {
      // İK ve yönetici: İK kararı bekleyen sorular. Ana sayfadaki "Karar bekleyen soru" kartı ve
      // Sorular ekranının "İK kararı bekleyenler" süzgeciyle aynı tanım (lib/soru.ts → ikteBekliyor).
      sorgular.push(["/sorular", tumSatirlar<SoruDurumBilgisi>((bas, son) =>
        supabase
          .from("amir_sorusu")
          .select("durum, atanan:kullanici!atanan_id(rol), eskale:kullanici!eskale_edilen_id(rol)")
          .in("durum", [...IK_SORU_DURUMLARI])
          .order("id")
          .range(bas, son),
      ).then((satirlar) => ({ count: satirlar.filter(ikteBekliyor).length }))]);
    }
  }
  if (yollar.has("/itirazlar")) sorgular.push(["/itirazlar", supabase.from("itiraz").select("id", SAYIM).in("durum", ["acik", "inceleniyor"])]);
  const sonuclar = await Promise.all(sorgular.map(([, s]) => s));
  return Object.fromEntries(sorgular.map(([yol], i) => [yol, sonuclar[i].count ?? 0]));
}

// (panel) klasörü bir "route group": adresi değiştirmez, yalnızca giriş
// gerektiren sayfaları bu ortak düzenin (kenar çubuğu + üst bar) altında toplar.
export default async function PanelDuzeni({ children }: LayoutProps<"/">) {
  const kullanici = await oturumKullanicisi();

  if (!kullanici) {
    return (
      <main className="flex flex-1 items-center justify-center px-4">
        <div className="flex w-full max-w-md flex-col gap-4">
          <Alert>
            <AlertTitle>Hesap tanımlı değil</AlertTitle>
            <AlertDescription>
              Hesap, aktif bir PDKS kullanıcısına bağlı değil. İnsan Kaynakları ile iletişime geçilmelidir.
            </AlertDescription>
          </Alert>
          <form action={cikisYap}>
            <Button type="submit" variant="outline">Çıkış yap</Button>
          </form>
        </div>
      </main>
    );
  }

  const sayilar = await bekleyenSayilar(kullanici);
  const aramaVar = MENU[kullanici.rol].some((o) => o.yol === "/calisanlar");

  // Masaüstünde solda sabit durur; telefonda MobilMenu içinde açılır
  const kenarCubugu = (
    <div
      className="flex h-full flex-col overflow-hidden rounded-2xl text-sidebar-foreground shadow-xl shadow-black/10"
      style={{ background: "var(--kenar-zemin)" }}
    >
      <div className="flex flex-col gap-1 px-6 pt-6 pb-5">
        {/* Orijinal Atlas logosu: lacivert zeminde beyaz (beyaz PNG maske olarak kullanılır) */}
        <span
          role="img"
          aria-label="Atlas Trafo"
          className="block h-8 w-[127px] bg-sidebar-primary"
          style={{
            maskImage: "url(/logo/atlas_isaret_beyaz.png?v=2)",
            maskSize: "contain",
            maskRepeat: "no-repeat",
            WebkitMaskImage: "url(/logo/atlas_isaret_beyaz.png?v=2)",
            WebkitMaskSize: "contain",
            WebkitMaskRepeat: "no-repeat",
          }}
        />
        <span className="text-sm text-sidebar-foreground/70">PDKS</span>
      </div>

      {/* Ana sayfa tek başına en üstte; diğer sayfalar açılır-kapanır gruplarda. Tek sayfalık grup başlıksız görünür. */}
      <nav aria-label="Ana menü" className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 pb-4 [scrollbar-color:rgb(255_255_255/0.25)_transparent] [scrollbar-width:thin]">
        {gruplanmisMenu(kullanici.rol).map(({ grup, ogeler }) => {
          const baglantilar = ogeler.map((oge) => (
            <MenuBaglantisi key={oge.yol} yol={oge.yol} baslik={oge.baslik} simge={oge.simge} sayi={sayilar[oge.yol]} />
          ));
          if (grup === "Genel" || ogeler.length === 1) {
            return (
              <div key={grup} className="flex flex-col gap-0.5">
                {baglantilar}
              </div>
            );
          }
          return (
            <MenuGrubu
              key={grup}
              baslik={grup}
              yollar={ogeler.map((o) => o.yol)}
              sayi={ogeler.reduce((t, o) => t + (sayilar[o.yol] ?? 0), 0)}
            >
              {baglantilar}
            </MenuGrubu>
          );
        })}
      </nav>

      {/* Oturum kartı: menüden ince bir çizgiyle ayrılan, yumuşak zeminli kart. Baş harfler
          yuvarlatılmış karede; rol küçük bir etiket. Çıkış düğmesi kartın altında, tam genişlikte. */}
      <div className="px-3 pb-3">
        <div className="group/oturum relative flex flex-col gap-2 overflow-hidden rounded-xl border border-sidebar-foreground/[0.07] bg-sidebar-foreground/[0.04] p-2">
          {/* Üst kenarda ince ışık çizgisi */}
          <span
            className="pointer-events-none absolute inset-x-4 top-0 h-px bg-linear-to-r from-transparent via-sidebar-foreground/25 to-transparent"
            aria-hidden
          />
          <div className="flex items-center gap-3">
            <div
              className="grid size-10 shrink-0 place-items-center rounded-[0.7rem] text-[0.8125rem] font-semibold tracking-wide text-sidebar-primary shadow-[inset_0_0_0_1px_rgb(255_255_255/0.12)]"
              style={{ background: "linear-gradient(145deg, rgb(255 255 255 / 0.16), rgb(255 255 255 / 0.03))" }}
              aria-hidden
            >
              {kullanici.adSoyad
                .split(" ")
                .map((p) => p[0])
                .slice(0, 2)
                .join("")}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1 leading-none">
              <span className="truncate text-sm font-medium">{kullanici.adSoyad}</span>
              <span className="flex min-w-0 items-center gap-1.5 text-[0.6875rem] text-sidebar-foreground/60">
                <span className="size-1.5 shrink-0 rounded-full bg-sidebar-foreground/40" aria-hidden />
                <span className="truncate">{ROL_ADI[kullanici.rol]}</span>
              </span>
            </div>
          </div>
          <CikisDugmesi />
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-svh flex-1 gap-3 p-3 xl:gap-4">
      <aside className="sticky top-3 hidden h-[calc(100svh-1.5rem)] w-56 shrink-0 transform-gpu [contain:layout_paint] md:block xl:w-64">{kenarCubugu}</aside>

      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <header
          className="relative z-30 flex items-center gap-3 rounded-2xl border px-3 py-2 shadow-[inset_0_1px_0_rgb(255_255_255/0.7)] md:px-5 dark:shadow-none"
          style={{ background: "var(--ust-bar)" }}
        >
          <MobilMenu>{kenarCubugu}</MobilMenu>
          <div className="min-w-0 flex-1">
            <Konum sayfalar={MENU[kullanici.rol].map(({ yol, baslik }) => ({ yol, baslik }))} />
          </div>
          {aramaVar && (
            <form action="/calisanlar" role="search" className="relative hidden lg:block">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <input
                type="search"
                name="ara"
                placeholder="Çalışan ara (sicil, ad)…"
                aria-label="Çalışan ara"
                className="h-9 w-64 rounded-full border bg-card/60 pr-4 pl-9 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
              />
            </form>
          )}
        </header>

        <main className="min-w-0 flex-1 px-1 pb-6 xl:px-3">{children}</main>
      </div>
    </div>
  );
}
