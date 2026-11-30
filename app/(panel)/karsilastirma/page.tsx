import Link from "next/link";
import { ArrowDownRightIcon, ArrowUpRightIcon, MinusIcon } from "lucide-react";
import { BosDurum } from "@/components/liste/bos-durum";
import { FiltreAlani, FiltreCubugu } from "@/components/liste/filtre-cubugu";
import { Secim } from "@/components/panel/secim";
import { tekDeger } from "@/lib/arama";
import { bolumNumarasi, gorunurBolumler } from "@/lib/bolumler";
import { bugun } from "@/lib/hafta";
import {
  OLCULER,
  PLANLI_DURUMLAR,
  egilim,
  grupla,
  kisiFarklari,
  olcuBul,
  oran,
  puanMetni,
  say,
  yuzdeMetni,
  type Egilim,
  type GunSatiri,
  type KisiFarki,
  type Olcu,
  type Sayim,
} from "@/lib/karsilastirma";
import { rolGerekli } from "@/lib/oturum";
import { ayAdi, ayKaydir } from "@/lib/puantaj";
import { tumSatirlar } from "@/lib/supabase/sayfali";
import { sunucuIstemcisi } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata = { title: "Ay karşılaştırması" };

type Calisan = { id: number; sicil_no: string; ad: string; soyad: string; departman_id: number | null };

const AY_DESENI = /^\d{4}-(0[1-9]|1[0-2])$/;
const KISI_SINIRI = 8;

// "Ekim" (yıl aynıysa yılsız kısa ad)
const kisaAy = (ay: string) => ayAdi(ay).split(" ")[0];

// Yönetici paneli: iki ayı göstergeler, departmanlar ve kişiler bazında karşılaştırır. Yalnızca okur.
// Oranlar planlı iş gününe göredir; aylar iş günü sayısı bakımından farklı olduğu için adet karşılaştırılmaz.
export default async function KarsilastirmaSayfasi({ searchParams }: PageProps<"/karsilastirma">) {
  const kullanici = await rolGerekli(["yonetici"]);
  const parametre = await searchParams;

  const buAy = bugun().slice(0, 7);
  const olcu = olcuBul(tekDeger(parametre.olcu));
  const istenenDepartman = bolumNumarasi(tekDeger(parametre.departman));
  const supabase = await sunucuIstemcisi();

  // Gün kaydı olan aylar (yeniden eskiye). Okunamazsa boş kalır ve sayfa takvim aylarıyla çalışır.
  const ozetAylari = await supabase.from("v_departman_ozet").select("yil, ay");
  const veriliAylar = [
    ...new Set(((ozetAylari.data ?? []) as { yil: number; ay: number }[]).map((r) => `${r.yil}-${String(r.ay).padStart(2, "0")}`)),
  ].sort((x, y) => y.localeCompare(x));
  const veriVar = (ay: string) => veriliAylar.length === 0 || veriliAylar.includes(ay);

  // Varsayılan: gün kaydı olan son iki ay; bitmiş aylar önce gelir (7 Aralık'ta Kasım ↔ Ekim).
  // Veri bilgisi yoksa geçen ay ile ondan önceki ay.
  const bitmisVeriliAylar = veriliAylar.filter((a) => a < buAy);
  const varsayilanSonraki = bitmisVeriliAylar[0] ?? veriliAylar[0] ?? ayKaydir(buAy, -1);
  let sonraki = AY_DESENI.test(tekDeger(parametre.sonraki)) ? tekDeger(parametre.sonraki) : varsayilanSonraki;
  const oncekiVarsayilan = veriliAylar.find((a) => a < sonraki) ?? ayKaydir(sonraki, -1);
  let onceki = AY_DESENI.test(tekDeger(parametre.onceki)) ? tekDeger(parametre.onceki) : oncekiVarsayilan;
  if (onceki > sonraki) [onceki, sonraki] = [sonraki, onceki];
  const ayGunleri = (ay: string) =>
    tumSatirlar<GunSatiri>((bas, son) =>
      supabase
        .from("gun_kaydi")
        .select("id, calisan_id, durum, gec_kalma_dk, erken_cikis_dk, fazla_mesai_dk, giris_kaynagi, cikis_kaynagi")
        .gte("is_gunu", `${ay}-01`)
        .lt("is_gunu", `${ayKaydir(ay, 1)}-01`)
        .in("durum", [...PLANLI_DURUMLAR])
        .order("id")
        .range(bas, son),
    );
  const [bolumler, calisanlar, oncekiGunler, sonrakiGunler] = await Promise.all([
    gorunurBolumler(supabase, kullanici.rol),
    tumSatirlar<Calisan>((bas, son) =>
      supabase.from("calisan").select("id, sicil_no, ad, soyad, departman_id").order("id").range(bas, son),
    ),
    ayGunleri(onceki),
    onceki === sonraki ? Promise.resolve([] as GunSatiri[]) : ayGunleri(sonraki),
  ]);

  const secili = bolumler.find((b) => b.id === istenenDepartman) ?? null;
  const calisanById = new Map(calisanlar.map((c) => [c.id, c]));
  const departmanAdi = new Map(bolumler.map((b) => [b.id, b.ad]));
  const departmani = (g: GunSatiri) => calisanById.get(g.calisan_id)?.departman_id ?? null;

  // Departman seçiliyse yalnızca o departmanın çalışanlarının günleri
  const suz = (l: GunSatiri[]) => (secili ? l.filter((g) => departmani(g) === secili.id) : l);
  const a = suz(oncekiGunler);
  const b = suz(sonrakiGunler);
  const genelA = say(a);
  const genelB = say(b);

  const depA = grupla(a, departmani);
  const depB = grupla(b, departmani);
  const kisiA = grupla(a, (g) => g.calisan_id);
  const kisiB = grupla(b, (g) => g.calisan_id);
  const kisiler = kisiFarklari(kisiA, kisiB, olcu.kod);

  // Departman satırları: iki ayda da planlı günü olanlar; en çok kötüleşen üstte
  const departmanSatirlari = [...depB.keys()]
    .filter((id) => depA.get(id)?.planli && depB.get(id)?.planli)
    .map((id) => {
      const oa = oran(depA.get(id)!, olcu.kod);
      const ob = oran(depB.get(id)!, olcu.kod);
      return { id, ad: departmanAdi.get(id) ?? "—", oa, ob, fark: (ob ?? 0) - (oa ?? 0), planliA: depA.get(id)!.planli, planliB: depB.get(id)!.planli };
    })
    .sort((x, y) => y.fark - x.fark || x.ad.localeCompare(y.ad, "tr"));
  // Grafikte yalnızca en az bir ayda görülen departmanlar; iki ayda da sıfır olanlar not olarak yazılır
  const grafikSatirlari = departmanSatirlari.filter((d) => (d.oa ?? 0) > 0 || (d.ob ?? 0) > 0);
  const sifirDepartman = departmanSatirlari.length - grafikSatirlari.length;
  const olcekUst = Math.max(0.5, ...departmanSatirlari.flatMap((d) => [d.oa ?? 0, d.ob ?? 0])) * 1.08;

  const adA = kisaAy(onceki);
  const adB = kisaAy(sonraki);
  const ayBitmedi = sonraki >= buAy;

  // Adres: aylar, departman ve gösterge birlikte taşınır
  const adres = (ek: Record<string, string | number | null>) => {
    const p = new URLSearchParams({ onceki, sonraki, olcu: olcu.kod });
    if (secili) p.set("departman", String(secili.id));
    for (const [k, v] of Object.entries(ek)) {
      if (v === null) p.delete(k);
      else p.set(k, String(v));
    }
    return `/karsilastirma?${p}`;
  };

  // Seçim listesi: bu ay dahil geriye 12 ay; gün kaydı olmayan ay "veri yok" diye işaretlenir
  const aylar = Array.from({ length: 12 }, (_, i) => ayKaydir(buAy, -i));
  const ayEtiketi = (m: string) => (veriVar(m) ? ayAdi(m) : `${ayAdi(m)} · veri yok`);
  const veriliAyMetni = veriliAylar.map(ayAdi).join(", ");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Ay karşılaştırması</h1>
        <p className="text-sm text-muted-foreground">
          {secili ? `${secili.ad}: ` : ""}
          {ayAdi(onceki)} ile {ayAdi(sonraki)}. Oranlar planlı iş gününe göredir; aylar iş günü sayısı bakımından farklı olabilir.
        </p>
      </div>

      <FiltreCubugu temizleAdres="/karsilastirma" suzgecVar={Boolean(secili) || tekDeger(parametre.onceki) !== "" || tekDeger(parametre.sonraki) !== ""}>
        <input type="hidden" name="olcu" value={olcu.kod} />
        <FiltreAlani etiket="Önceki ay" htmlFor="onceki">
          <Secim id="onceki" name="onceki" defaultValue={onceki} className="w-40">
            {aylar.map((m) => <option key={m} value={m}>{ayEtiketi(m)}</option>)}
          </Secim>
        </FiltreAlani>
        <FiltreAlani etiket="Sonraki ay" htmlFor="sonraki">
          <Secim id="sonraki" name="sonraki" defaultValue={sonraki} className="w-40">
            {aylar.map((m) => <option key={m} value={m}>{ayEtiketi(m)}</option>)}
          </Secim>
        </FiltreAlani>
        <FiltreAlani etiket="Departman" htmlFor="departman" className="min-w-0">
          <Secim id="departman" name="departman" defaultValue={secili?.id ?? ""} className="max-w-72">
            <option value="">Tüm departmanlar</option>
            {bolumler.map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}
          </Secim>
        </FiltreAlani>
      </FiltreCubugu>

      {onceki === sonraki ? (
        <BosDurum baslik="Aynı ay seçildi" aciklama="Karşılaştırmak için iki farklı ay seçin." />
      ) : genelA.planli === 0 || genelB.planli === 0 ? (
        <BosDurum
          baslik="Karşılaştırılacak kayıt yok"
          aciklama={
            veriliAylar.length > 0 && veriliAylar.length < 2
              ? `Gün kaydı yalnızca ${veriliAyMetni} ayında var. Karşılaştırma için en az iki ayda gece işi çalışmış olmalıdır.`
              : `${genelA.planli === 0 ? ayAdi(onceki) : ayAdi(sonraki)} için gün kaydı bulunmuyor.${veriliAyMetni ? ` Gün kaydı olan aylar: ${veriliAyMetni}.` : " Gece işi çalışmış bir ay seçin."}`
          }
        />
      ) : (
        <>
          <section aria-labelledby="gostergeler-baslik" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 id="gostergeler-baslik" className="text-lg font-semibold">Göstergeler</h2>
              <p className="text-xs text-muted-foreground tabular-nums">
                {adA} {genelA.planli.toLocaleString("tr-TR")} · {adB} {genelB.planli.toLocaleString("tr-TR")} planlı gün
                {ayBitmedi && ` · ${adB} henüz bitmedi, bugüne kadarki günler`}
              </p>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
              {OLCULER.map((o) => (
                <GostergeKarti
                  key={o.kod}
                  olcu={o}
                  a={genelA}
                  b={genelB}
                  adA={adA}
                  adB={adB}
                  secili={o.kod === olcu.kod}
                  href={adres({ olcu: o.kod })}
                />
              ))}
            </div>
            <p className="text-xs text-muted-foreground">Bir göstergeye tıklayınca departman ve kişi karşılaştırması o göstergeye göre değişir.</p>
          </section>

          {!secili && departmanSatirlari.length > 0 && (
            <section aria-labelledby="departman-baslik" className="flex flex-col gap-4 rounded-lg border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
                <div className="flex min-w-0 flex-col gap-1">
                  <h2 id="departman-baslik" className="text-base font-semibold">Departmanlara göre: {olcu.ad.toLocaleLowerCase("tr")}</h2>
                  <p className="text-sm text-muted-foreground">{olcu.aciklama}, planlı güne oranı. En çok artan üstte.</p>
                </div>
                <Lejant adA={adA} adB={adB} />
              </div>
              {grafikSatirlari.length === 0 && (
                <p className="text-sm text-muted-foreground">İki ayda da hiçbir departmanda görülmedi.</p>
              )}
              <ul className="flex flex-col">
                {grafikSatirlari.map((d) => (
                  <li key={d.id}>
                    <Link
                      href={adres({ departman: d.id })}
                      scroll={false}
                      className="-mx-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 rounded-md px-2 py-2 transition-colors hover:bg-muted/60 md:grid-cols-[minmax(8rem,13rem)_minmax(0,1fr)_auto]"
                    >
                      <span className="truncate text-sm" title={d.ad}>{d.ad}</span>
                      <span className="col-span-2 row-start-2 md:col-span-1 md:row-start-1 md:col-start-2">
                        <Halter oa={d.oa} ob={d.ob} ust={olcekUst} egilim={egilim(d.oa, d.ob, olcu.yon)} adA={adA} adB={adB} />
                      </span>
                      <span className="flex flex-col items-end text-right leading-tight tabular-nums md:col-start-3">
                        <span className="text-sm font-medium">
                          {yuzdeMetni(d.oa, 1)} → {yuzdeMetni(d.ob, 1)}
                        </span>
                        <span className={cn("text-xs", egilimRengi(egilim(d.oa, d.ob, olcu.yon)))}>{puanMetni(d.oa, d.ob)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              {sifirDepartman > 0 && grafikSatirlari.length > 0 && (
                <p className="text-xs text-muted-foreground">{sifirDepartman} departmanda iki ayda da görülmedi (tablo görünümünde).</p>
              )}
              <details className="group text-sm">
                <summary className="cursor-pointer text-muted-foreground select-none hover:text-foreground">Tablo görünümü</summary>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-muted-foreground">
                      <tr className="border-b">
                        <th className="py-2 pr-3 font-medium">Departman</th>
                        <th className="px-3 py-2 text-right font-medium">{adA} planlı gün</th>
                        <th className="px-3 py-2 text-right font-medium">{adA}</th>
                        <th className="px-3 py-2 text-right font-medium">{adB} planlı gün</th>
                        <th className="px-3 py-2 text-right font-medium">{adB}</th>
                        <th className="py-2 pl-3 text-right font-medium">Fark</th>
                      </tr>
                    </thead>
                    <tbody className="tabular-nums">
                      {departmanSatirlari.map((d) => (
                        <tr key={d.id} className="border-b last:border-0">
                          <td className="py-2 pr-3">{d.ad}</td>
                          <td className="px-3 py-2 text-right">{d.planliA}</td>
                          <td className="px-3 py-2 text-right">{yuzdeMetni(d.oa)}</td>
                          <td className="px-3 py-2 text-right">{d.planliB}</td>
                          <td className="px-3 py-2 text-right">{yuzdeMetni(d.ob)}</td>
                          <td className="py-2 pl-3 text-right whitespace-nowrap">{puanMetni(d.oa, d.ob)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </section>
          )}

          <section aria-labelledby="kisi-baslik" className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <h2 id="kisi-baslik" className="text-lg font-semibold">Kişilere göre: {olcu.ad.toLocaleLowerCase("tr")}</h2>
              <p className="text-sm text-muted-foreground">
                İki ayda da planlı günü olan çalışanlar; {olcu.aciklama.toLocaleLowerCase("tr")} sayısı. {kisiler.ayni} kişide değişiklik yok.
              </p>
            </div>
            <div className="grid gap-3 lg:grid-cols-2">
              <KisiListesi
                baslik={olcu.yon === "notr" ? "Artanlar" : "Kötüleşenler"}
                ton={olcu.yon === "notr" ? "notr" : "kotu"}
                liste={kisiler.kotulesen}
                calisanById={calisanById}
                departmanAdi={departmanAdi}
                adA={adA}
                adB={adB}
              />
              <KisiListesi
                baslik={olcu.yon === "notr" ? "Azalanlar" : "İyileşenler"}
                ton={olcu.yon === "notr" ? "notr" : "iyi"}
                liste={kisiler.iyilesen}
                calisanById={calisanById}
                departmanAdi={departmanAdi}
                adA={adA}
                adB={adB}
              />
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function egilimRengi(e: Egilim): string {
  return e === "kotu" ? "text-destructive" : e === "iyi" ? "text-iyi" : "text-muted-foreground";
}

// Eğilim etiketi: renk tek başına anlam taşımaz; ok simgesi ve yazı da vardır
function EgilimEtiketi({ e, artti }: { e: Egilim; artti: boolean }) {
  const Simge = e === "ayni" ? MinusIcon : artti ? ArrowUpRightIcon : ArrowDownRightIcon;
  const metin = { kotu: "Kötüleşti", iyi: "İyileşti", ayni: "Değişmedi", notr: artti ? "Arttı" : "Azaldı" }[e];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
        e === "kotu" && "bg-destructive/10 text-destructive",
        e === "iyi" && "bg-iyi-zemin text-iyi",
        (e === "ayni" || e === "notr") && "bg-muted text-muted-foreground",
      )}
    >
      <Simge className="size-3.5" aria-hidden />
      {metin}
    </span>
  );
}

// Gösterge kartı: büyük sayı sonraki ayın oranı; altında iki ince çubuk (önceki gri, sonraki koyu)
function GostergeKarti({
  olcu,
  a,
  b,
  adA,
  adB,
  secili,
  href,
}: {
  olcu: Olcu;
  a: Sayim;
  b: Sayim;
  adA: string;
  adB: string;
  secili: boolean;
  href: string;
}) {
  const oa = oran(a, olcu.kod);
  const ob = oran(b, olcu.kod);
  const e = egilim(oa, ob, olcu.yon);
  const ust = Math.max(oa ?? 0, ob ?? 0, 0.01);
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={secili ? "true" : undefined}
      className={cn(
        "flex min-w-0 flex-col gap-3 rounded-lg border bg-card px-4 py-3.5 outline-none transition-[box-shadow,background-color] hover:bg-accent/40 focus-visible:ring-3 focus-visible:ring-ring/50",
        secili && "ring-2 ring-foreground/70",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0 text-[0.8125rem] font-medium">{olcu.ad}</span>
        <EgilimEtiketi e={e} artti={(ob ?? 0) > (oa ?? 0)} />
      </div>
      <div className="flex items-baseline gap-2">
        <span className="text-2xl font-semibold tabular-nums">{yuzdeMetni(ob)}</span>
        <span className={cn("text-xs tabular-nums", egilimRengi(e))}>{puanMetni(oa, ob)}</span>
      </div>
      <div className="flex flex-col gap-1.5" aria-hidden>
        {[
          { ad: adA, deger: oa, adet: a.adet[olcu.kod], renk: "bg-muted-foreground/35" },
          { ad: adB, deger: ob, adet: b.adet[olcu.kod], renk: "bg-foreground/80" },
        ].map((s) => (
          <div key={s.ad} className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-2 text-xs text-muted-foreground">
            <span className="truncate">{s.ad}</span>
            <span className="h-1.5 overflow-hidden rounded-full bg-muted">
              <span className={cn("block h-full rounded-full", s.renk)} style={{ width: `${((s.deger ?? 0) / ust) * 100}%` }} />
            </span>
            <span className="tabular-nums">{yuzdeMetni(s.deger)} · {s.adet.toLocaleString("tr-TR")} gün</span>
          </div>
        ))}
      </div>
      <span className="sr-only">
        {adA} {yuzdeMetni(oa)}, {adB} {yuzdeMetni(ob)}.
      </span>
    </Link>
  );
}

function Lejant({ adA, adB }: { adA: string; adB: string }) {
  return (
    <div className="flex shrink-0 items-center gap-4 text-xs text-muted-foreground">
      <span className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-full border-2 border-muted-foreground/60 bg-card" aria-hidden />
        {adA}
      </span>
      <span className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-full bg-foreground" aria-hidden />
        {adB}
      </span>
    </div>
  );
}

// Halter grafiği: aynı eksende önceki ay (içi boş) ve sonraki ay (dolu) noktası; arayı çizgi bağlar.
// Çizginin rengi eğilimi gösterir; değerler satırın sağında yazıyla da vardır.
function Halter({ oa, ob, ust, egilim: e, adA, adB }: { oa: number | null; ob: number | null; ust: number; egilim: Egilim; adA: string; adB: string }) {
  const x = (v: number | null) => `${Math.min(100, ((v ?? 0) / ust) * 100)}%`;
  const sol = Math.min(oa ?? 0, ob ?? 0);
  const sag = Math.max(oa ?? 0, ob ?? 0);
  const cizgi = e === "kotu" ? "bg-destructive/70" : e === "iyi" ? "bg-iyi/70" : "bg-muted-foreground/40";
  return (
    <span className="relative block h-4" role="img" aria-label={`${adA} ${yuzdeMetni(oa)}, ${adB} ${yuzdeMetni(ob)}`}>
      <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-border" />
      <span className={cn("absolute top-1/2 h-0.5 -translate-y-1/2 rounded-full", cizgi)} style={{ left: x(sol), width: `calc(${x(sag)} - ${x(sol)})` }} />
      <span
        className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-muted-foreground/60 bg-card"
        style={{ left: x(oa) }}
      />
      <span className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground ring-2 ring-card" style={{ left: x(ob) }} />
    </span>
  );
}

function KisiListesi({
  baslik,
  ton,
  liste,
  calisanById,
  departmanAdi,
  adA,
  adB,
}: {
  baslik: string;
  ton: "kotu" | "iyi" | "notr";
  liste: KisiFarki[];
  calisanById: Map<number, Calisan>;
  departmanAdi: Map<number, string>;
  adA: string;
  adB: string;
}) {
  const gosterilen = liste.slice(0, KISI_SINIRI);
  return (
    <section className="flex min-w-0 flex-col rounded-lg border bg-card">
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <h3 className="text-sm font-semibold">{baslik}</h3>
        <span className="text-xs text-muted-foreground tabular-nums">{liste.length} kişi</span>
      </div>
      {gosterilen.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-muted-foreground">Kimse yok.</p>
      ) : (
        <ul className="flex flex-col py-1">
          {gosterilen.map((k) => {
            const c = calisanById.get(k.calisanId);
            return (
              <li key={k.calisanId}>
                <Link
                  href={`/calisanlar/${k.calisanId}`}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-2 transition-colors hover:bg-muted/60"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm">
                      {c ? `${c.ad} ${c.soyad}` : "—"}
                      {c && <span className="ml-1.5 font-mono text-xs text-muted-foreground">{c.sicil_no}</span>}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {(c?.departman_id && departmanAdi.get(c.departman_id)) || "—"}
                    </span>
                  </span>
                  <span className="flex items-center gap-2 tabular-nums">
                    <span className="text-xs text-muted-foreground" title={`${adA} ${k.onceki} gün, ${adB} ${k.sonraki} gün`}>
                      {k.onceki} → {k.sonraki} gün
                    </span>
                    <span
                      className={cn(
                        "min-w-9 rounded-full px-1.5 py-0.5 text-center text-xs font-semibold",
                        ton === "kotu" && "bg-destructive/10 text-destructive",
                        ton === "iyi" && "bg-iyi-zemin text-iyi",
                        ton === "notr" && "bg-muted text-muted-foreground",
                      )}
                    >
                      {k.fark > 0 ? "+" : "−"}{Math.abs(k.fark)}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {liste.length > KISI_SINIRI && (
        <p className="border-t px-4 py-2 text-xs text-muted-foreground">… ve {liste.length - KISI_SINIRI} kişi daha</p>
      )}
    </section>
  );
}
