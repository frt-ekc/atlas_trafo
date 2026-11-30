"use client";

import { Popover } from "@base-ui/react/popover";
import { CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { SaatSecici } from "@/components/panel/saat-secici";
import { cn } from "@/lib/utils";

// Sistemin tarih alanı: tarayıcının biçimlendirilemeyen takvimi yerine kendi takvimimiz.
// Form için değer "yyyy-aa-gg" (saatli ise "yyyy-aa-ggTss:dd") olarak verilen "name" ile gönderilir;
// sunucu tarafı hiç değişmez. Süzgeç formunun (data-suzgec) içindeyse gün seçilince süzgeç uygulanır.
// Klavye: oklar gün / hafta, PageUp / PageDown ay değiştirir, Enter seçer, Esc kapatır.

const AYLAR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
const GUNLER = ["Pt", "Sa", "Ça", "Pe", "Cu", "Ct", "Pz"];

// Tarihler saat dilimi kaymasın diye UTC gün olarak hesaplanır
const parcala = (t: string) => t.split("-").map(Number) as [number, number, number];
const yaz = (d: Date) => d.toISOString().slice(0, 10);
const gunEkle = (t: string, n: number) => {
  const [y, a, g] = parcala(t);
  return yaz(new Date(Date.UTC(y, a - 1, g + n)));
};
const ayEkle = (t: string, n: number) => {
  const [y, a, g] = parcala(t);
  const son = new Date(Date.UTC(y, a + n, 0)).getUTCDate(); // hedef ayın son günü
  return yaz(new Date(Date.UTC(y, a - 1 + n, Math.min(g, son))));
};
const gosterim = (t: string) => (t ? `${t.slice(8, 10)}.${t.slice(5, 7)}.${t.slice(0, 4)}` : "");
const bugun = () => {
  // Türkiye saatine göre bugün
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());
  return p;
};
const gecerli = (t: string) => /^\d{4}-\d{2}-\d{2}$/.test(t);

type Ozellikler = {
  id?: string;
  name: string;
  defaultValue?: string;
  required?: boolean;
  min?: string;
  max?: string;
  saatli?: boolean; // tarih + saat (datetime-local yerine)
  className?: string;
};

export function TarihSecici({ id, name, defaultValue = "", required, min, max, saatli, className }: Ozellikler) {
  const ilkTarih = defaultValue.slice(0, 10);
  const ilkSaat = saatli ? defaultValue.slice(11, 16) : "";
  const [tarih, setTarih] = useState(gecerli(ilkTarih) ? ilkTarih : "");
  const [saat, setSaat] = useState(ilkSaat);
  const [onceki, setOnceki] = useState(defaultValue);
  // Süzgeç sayfası yeni adresle çizilince (geri tuşu, "Süzgeçleri temizle") sunucunun değeri gelir
  if (defaultValue !== onceki) {
    setOnceki(defaultValue);
    setTarih(gecerli(defaultValue.slice(0, 10)) ? defaultValue.slice(0, 10) : "");
    setSaat(saatli ? defaultValue.slice(11, 16) : "");
  }

  const [acik, setAcik] = useState(false);
  const [odak, setOdak] = useState(tarih || bugun());
  const tetik = useRef<HTMLButtonElement>(null);
  const izgara = useRef<HTMLDivElement>(null);

  const izinli = (t: string) => (!min || t >= min.slice(0, 10)) && (!max || t <= max.slice(0, 10));
  const formDegeri = saatli ? (tarih && saat ? `${tarih}T${saat}` : "") : tarih;

  // Klavyeyle gezinirken odak, seçili güne taşınır (yalnızca DOM odağı; durum değişmez)
  useEffect(() => {
    if (acik) izgara.current?.querySelector<HTMLButtonElement>(`[data-gun="${odak}"]`)?.focus();
  }, [acik, odak]);

  function sec(t: string) {
    if (!izinli(t)) return;
    setTarih(t);
    setAcik(false);
    tetik.current?.focus();
    const form = tetik.current?.closest("form");
    if (form?.hasAttribute("data-suzgec")) setTimeout(() => form.requestSubmit(), 0);
  }

  function tus(e: KeyboardEvent<HTMLDivElement>) {
    const adim: Record<string, () => string> = {
      ArrowLeft: () => gunEkle(odak, -1),
      ArrowRight: () => gunEkle(odak, 1),
      ArrowUp: () => gunEkle(odak, -7),
      ArrowDown: () => gunEkle(odak, 7),
      PageUp: () => ayEkle(odak, -1),
      PageDown: () => ayEkle(odak, 1),
    };
    if (adim[e.key]) {
      e.preventDefault();
      setOdak(adim[e.key]());
    }
  }

  // Görünen ay: odaktaki günün ayı; Pazartesi'den başlayan 6 haftalık ızgara
  const [oy, oa] = parcala(odak);
  const ayBasi = `${oy}-${String(oa).padStart(2, "0")}-01`;
  const haftaGunu = (new Date(Date.UTC(oy, oa - 1, 1)).getUTCDay() + 6) % 7;
  const ilkGun = gunEkle(ayBasi, -haftaGunu);
  // Yalnızca ayın düştüğü haftalar (4–6 satır); sabit 6 satır takvimi gereksiz uzatıyordu
  const aydakiGun = new Date(Date.UTC(oy, oa, 0)).getUTCDate();
  const haftaSayisi = Math.ceil((haftaGunu + aydakiGun) / 7);
  const gunler = Array.from({ length: haftaSayisi * 7 }, (_, i) => gunEkle(ilkGun, i));
  const bugunTarih = bugun();

  return (
    <div className={cn("relative flex min-w-0 gap-2", className)}>
      <Popover.Root
        open={acik}
        onOpenChange={(a) => {
          if (a) {
            setOdak(tarih || (max && bugunTarih > max ? max.slice(0, 10) : bugunTarih));
            // Takvim alanın üstünde açılır. Üstte yer yoksa sayfa o kadar yukarı kaydırılır ki
            // takvim alanın üstüne binmesin (takvim en çok yaklaşık 215 px; üst çubuk payıyla 240).
            const ust = tetik.current?.getBoundingClientRect().top ?? 9999;
            if (ust < 240 && !tetik.current?.closest('[role="dialog"]')) window.scrollBy({ top: ust - 240, behavior: "instant" });
          }
          setAcik(a);
        }}
      >
        <Popover.Trigger
          ref={tetik}
          id={id}
          className={cn(
            "alan flex h-9 min-w-0 flex-1 items-center gap-2 rounded-xl border px-3 text-left text-sm outline-none",
          )}
        >
          <CalendarDaysIcon className="alan-simge size-4 shrink-0" aria-hidden />
          <span className={cn("truncate tabular-nums", !tarih && "text-muted-foreground")}>{tarih ? gosterim(tarih) : "gg.aa.yyyy"}</span>
        </Popover.Trigger>
        <Popover.Portal>
          {/* Takvim her zaman alanın üstünde ve sol kenarına hizalı açılır; alta ya da yana atlamaz.
              Ekrana sığmazsa yalnızca kayar (kenardan taşmaz). */}
          <Popover.Positioner
            side="top"
            align="start"
            sideOffset={6}
            collisionAvoidance={{ side: "shift", align: "shift", fallbackAxisSide: "none" }}
            className="z-[60] outline-none"
          >
            <Popover.Popup aria-label="Tarih seç" className="yuzen w-[13.5rem] px-2 pt-2 pb-1 outline-none">
              {/* Başlık: ay ve yıl solda kalın; gezinme okları sağda, vurgu renginde ve çerçevesiz */}
              <div className="mb-0.5 flex items-center justify-between pl-1.5">
                <div className="text-[0.8125rem] font-semibold tracking-tight" aria-live="polite">
                  {AYLAR[oa - 1]} <span className="tabular-nums">{oy}</span>
                </div>
                <div className="flex items-center">
                  {[
                    { ad: "Önceki ay", fark: -1, Simge: ChevronLeftIcon },
                    { ad: "Sonraki ay", fark: 1, Simge: ChevronRightIcon },
                  ].map(({ ad, fark, Simge }) => (
                    <button
                      key={ad}
                      type="button"
                      onClick={() => setOdak(ayEkle(odak, fark))}
                      className="grid size-6 place-items-center rounded-full text-(--vurgu-canli) outline-none transition-colors hover:bg-(--vurgu-canli)/10 focus-visible:ring-2 focus-visible:ring-ring"
                      aria-label={ad}
                    >
                      <Simge className="size-3.5" strokeWidth={2.5} aria-hidden />
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-7 text-center text-[0.5625rem] font-semibold tracking-wide text-muted-foreground uppercase" aria-hidden>
                {GUNLER.map((g) => (
                  <div key={g} className="py-0.5">{g}</div>
                ))}
              </div>
              {/* Ay değişince ızgara kısa bir solmayla yenilenir (key ile) */}
              <div
                key={ayBasi}
                ref={izgara}
                role="grid"
                aria-label={`${AYLAR[oa - 1]} ${oy}`}
                onKeyDown={tus}
                className="takvim-gir grid grid-cols-7 gap-y-px"
              >
                {gunler.map((g) => {
                  const buAy = g.slice(0, 7) === ayBasi.slice(0, 7);
                  const secili = g === tarih;
                  const izin = izinli(g);
                  const bugunMu = g === bugunTarih;
                  return (
                    <button
                      key={g}
                      type="button"
                      data-gun={g}
                      tabIndex={g === odak ? 0 : -1}
                      disabled={!izin}
                      onClick={() => sec(g)}
                      aria-pressed={secili}
                      aria-current={bugunMu ? "date" : undefined}
                      aria-label={gosterim(g)}
                      style={secili ? { background: "var(--secim-zemin)", color: "var(--secim-yazi)" } : undefined}
                      className={cn(
                        "mx-auto grid size-6 place-items-center rounded-full text-xs tabular-nums outline-none transition-colors duration-100",
                        "hover:bg-foreground/[0.06] focus-visible:ring-2 focus-visible:ring-ring",
                        !buAy && "text-muted-foreground/45",
                        bugunMu && !secili && "font-semibold text-(--vurgu-canli)",
                        secili && "font-semibold shadow-[0_2px_6px_-2px_rgb(67_82_196/0.6)]",
                        !izin && "pointer-events-none opacity-25",
                      )}
                    >
                      {Number(g.slice(8, 10))}
                    </button>
                  );
                })}
              </div>

              <div className="mt-0.5 flex items-center justify-between border-t border-foreground/[0.08] pt-0.5">
                <button
                  type="button"
                  onClick={() => sec(bugunTarih)}
                  disabled={!izinli(bugunTarih)}
                  className="rounded-md px-1.5 py-0.5 text-xs font-medium text-(--vurgu-canli) outline-none hover:bg-(--vurgu-canli)/10 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
                >
                  Bugün
                </button>
                {!required && tarih && (
                  <button
                    type="button"
                    onClick={() => {
                      setTarih("");
                      setAcik(false);
                      const form = tetik.current?.closest("form");
                      if (form?.hasAttribute("data-suzgec")) setTimeout(() => form.requestSubmit(), 0);
                    }}
                    className="rounded-md px-1.5 py-0.5 text-xs text-muted-foreground outline-none hover:bg-foreground/[0.06] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Temizle
                  </button>
                )}
              </div>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>

      {saatli && (
        <SaatSecici
          aria-label="Saat"
          value={saat}
          onChange={setSaat}
          required={required || Boolean(tarih)}
          className="w-[6.5rem] shrink-0"
        />
      )}

      {/* Formun okuduğu değer. Görünmez ama tarayıcının "zorunlu alan" denetimi bu alanda çalışır. */}
      <input
        name={name}
        value={formDegeri}
        required={required}
        onChange={() => {}}
        onFocus={() => tetik.current?.focus()}
        tabIndex={-1}
        aria-hidden
        className="pointer-events-none absolute size-px opacity-0"
      />
    </div>
  );
}
