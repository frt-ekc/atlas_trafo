import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { aramaSuzgeci } from "@/components/liste/arama";
import { BosDurum } from "@/components/liste/bos-durum";
import { FiltreAlani, FiltreCubugu } from "@/components/liste/filtre-cubugu";
import { Sekmeler } from "@/components/liste/sekmeler";
import { TabloKutusu } from "@/components/liste/tablo-kutusu";
import { GrafikKarti, YatayCubuklar } from "@/components/panel/grafik";
import { OzetIzgarasi, OzetKarti } from "@/components/panel/ozet-karti";
import { Secim } from "@/components/panel/secim";
import { tekDeger } from "@/lib/arama";
import { bolumNumarasi, gorunurBolumler } from "@/lib/bolumler";
import { devamOrani, oranMetni } from "@/lib/devam";
import { bugun } from "@/lib/hafta";
import { rolGerekli } from "@/lib/oturum";
import { sureMetni } from "@/lib/bicim";
import { ayAdi, ayKaydir } from "@/lib/puantaj";
import { tumSatirlar } from "@/lib/supabase/sayfali";
import { sunucuIstemcisi } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata = { title: "Departmanlar" };

// pdks.v_departman_ozet: ay + departman başına devam özeti (gece işinin kurduğu gün kayıtlarından)
type DepartmanOzeti = {
  departman_id: number;
  departman: string;
  calisan_sayisi: number;
  calisilan_gun: number;
  devamsiz_gun: number;
  gec_kalinan_gun: number;
  gec_kalma_dk: number;
  erken_cikis_dk: number;
  fazla_mesai_dk: number;
  bekleyen_gun: number;
  acik_soru: number;
  acik_itiraz: number;
};

// pdks.v_esnek_mesai: esnek mesaili çalışanın aylık hedefi ve gerçekleşen süresi
type EsnekSatiri = { calisan_id: number; hedef_gun: number; hedef_dk: number; gerceklesen_dk: number; fark_dk: number; bekleyen_gun: number };
type Calisan = { id: number; sicil_no: string; ad: string; soyad: string; departman: { ad: string } | null };

// Görünümler sayıları metin (bigint) olarak döndürebilir; hesaptan önce sayıya çevrilir
function sayilastir<T extends Record<string, unknown>>(satir: T): T {
  return Object.fromEntries(
    Object.entries(satir).map(([k, v]) => [k, typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v]),
  ) as T;
}

// "+1:30" / "−0:45": esnek mesaide hedefin üstü ya da altı
function isaretliSure(dk: number): string {
  if (dk === 0) return "0:00";
  return `${dk > 0 ? "+" : "−"}${sureMetni(Math.abs(dk))}`;
}

// Seçili departmanın geçmiş ayları (küçük grafik için)
type AySatiri = { yil: number; ay: number; calisilan_gun: number; devamsiz_gun: number };

// Yönetici paneli: departmanların aylık devam raporu. Yönetici ve İK tüm departmanları,
// amir yalnızca sorumlu olduğu departmanları görür (seçim listesi + RLS). Sayfa yalnızca okur.
// ?departman= boşsa "Tüm departmanlar", doluysa tek departman görünümü.
export default async function DepartmanlarSayfasi({ searchParams }: PageProps<"/departmanlar">) {
  const kullanici = await rolGerekli(["yonetici", "ik", "amir"]);
  const parametre = await searchParams;
  const istenen = tekDeger(parametre.ay);
  const ay = /^\d{4}-(0[1-9]|1[0-2])$/.test(istenen) ? istenen : bugun().slice(0, 7);
  const [yil, ayNo] = ay.split("-").map(Number);
  const esnekSekmesi = tekDeger(parametre.sekme) === "esnek";
  const araMetni = tekDeger(parametre.ara).slice(0, 100);
  const uyar = aramaSuzgeci(araMetni);
  const istenenDepartman = bolumNumarasi(tekDeger(parametre.departman));

  const supabase = await sunucuIstemcisi();
  const [bolumler, ozetSonucu, gecmisSonucu, yakaSonucu, esnekler, calisanlar] = await Promise.all([
    // Seçim listesi: alfabetik; amire yalnızca kendi departmanları
    gorunurBolumler(supabase, kullanici.rol),
    supabase.from("v_departman_ozet").select("*").eq("yil", yil).eq("ay", ayNo).order("departman"),
    // Seçili departmanın, seçili ay dahil geriye doğru veri olan son 3 ayı
    istenenDepartman
      ? supabase
          .from("v_departman_ozet")
          .select("yil, ay, calisilan_gun, devamsiz_gun")
          .eq("departman_id", istenenDepartman)
          .or(`yil.lt.${yil},and(yil.eq.${yil},ay.lte.${ayNo})`)
          .order("yil", { ascending: false })
          .order("ay", { ascending: false })
          .limit(3)
      : Promise.resolve(null),
    supabase.from("departman").select("id, yaka"),
    tumSatirlar<EsnekSatiri>((bas, son) =>
      supabase
        .from("v_esnek_mesai")
        .select("calisan_id, hedef_gun, hedef_dk, gerceklesen_dk, fark_dk, bekleyen_gun")
        .eq("yil", yil)
        .eq("ay", ayNo)
        .order("calisan_id")
        .range(bas, son),
    ),
    tumSatirlar<Calisan>((bas, son) =>
      supabase.from("calisan").select("id, sicil_no, ad, soyad, departman:departman_id(ad)").order("id").range(bas, son),
    ),
  ]);
  if (ozetSonucu.error) throw new Error(`Departman özeti okunamadı: ${ozetSonucu.error.message}`);
  if (gecmisSonucu?.error) throw new Error(`Departman geçmişi okunamadı: ${gecmisSonucu.error.message}`);

  // Listede olmayan departman (ör. amirin sorumlu olmadığı) seçilmiş sayılmaz
  const secili = bolumler.find((b) => b.id === istenenDepartman) ?? null;
  const departmanId = secili?.id ?? null;

  const departmanlar = ((ozetSonucu.data ?? []) as DepartmanOzeti[]).map(sayilastir);
  const yaka = new Map(((yakaSonucu.data ?? []) as { id: number; yaka: string }[]).map((d) => [d.id, d.yaka]));
  const calisanById = new Map(calisanlar.map((c) => [c.id, c]));
  const esnek = esnekler.map(sayilastir).sort((a, b) => a.fark_dk - b.fark_dk);

  // Kartların kapsamı: tüm departmanlar ya da yalnızca seçili departman
  const kapsam = departmanId ? departmanlar.filter((d) => d.departman_id === departmanId) : departmanlar;
  const top = (alan: keyof DepartmanOzeti) => kapsam.reduce((t, d) => t + Number(d[alan] ?? 0), 0);
  const devamsiz = top("devamsiz_gun");
  const genelOran = devamOrani(top("calisilan_gun"), devamsiz);
  const acikIs = top("acik_soru") + top("acik_itiraz");

  // Seçili departmanın son 3 ayı, eskiden yeniye (Ekim, Kasım, Aralık)
  const gecmis = departmanId
    ? ((gecmisSonucu?.data ?? []) as AySatiri[]).map(sayilastir).reverse()
    : [];

  // Adres: ay, departman ve sekme birlikte taşınır; ay değişince seçim kaybolmaz
  const adres = (a: string, sekme: "devam" | "esnek" = esnekSekmesi ? "esnek" : "devam") =>
    `/departmanlar?ay=${a}${departmanId ? `&departman=${departmanId}` : ""}${sekme === "esnek" ? "&sekme=esnek" : ""}`;
  const gosterilenEsnek = esnek.filter((e) => {
    const c = calisanById.get(e.calisan_id);
    return uyar(c?.ad, c?.soyad, c?.sicil_no, c?.departman?.ad);
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">
          {secili ? secili.ad : "Departmanlar"} · {ayAdi(ay)}
        </h1>
        <p className="text-sm text-muted-foreground">
          {secili
            ? "Departmanın aylık devam raporu."
            : kullanici.rol === "amir"
              ? "Sorumlu olunan departmanların aylık devam özeti."
              : "Departmanların aylık devam özeti."}
        </p>
      </div>

      <nav aria-label="Ay" className="flex flex-wrap gap-2">
        <Link href={adres(ayKaydir(ay, -1))} className={buttonVariants({ variant: "outline", size: "sm" })}>← {ayAdi(ayKaydir(ay, -1))}</Link>
        <Link href={adres(bugun().slice(0, 7))} className={buttonVariants({ variant: "ghost", size: "sm" })}>Bu ay</Link>
        <Link href={adres(ayKaydir(ay, 1))} className={buttonVariants({ variant: "outline", size: "sm" })}>{ayAdi(ayKaydir(ay, 1))} →</Link>
      </nav>

      <Sekmeler
        etiket="Departman bölümleri"
        sekmeler={[
          { ad: "Devam özeti", adres: adres(ay, "devam"), sayi: departmanId ? kapsam.length : departmanlar.length, aktif: !esnekSekmesi },
          { ad: "Esnek çalışma", adres: adres(ay, "esnek"), sayi: esnek.length, aktif: esnekSekmesi },
        ]}
      />

      {esnekSekmesi ? (
        <FiltreCubugu temizleAdres={adres(ay)} suzgecVar={Boolean(araMetni)}>
          <input type="hidden" name="ay" value={ay} />
          {departmanId && <input type="hidden" name="departman" value={departmanId} />}
          <input type="hidden" name="sekme" value="esnek" />
          <FiltreAlani etiket="Çalışan ara" htmlFor="ara" className="min-w-48 flex-1 sm:max-w-xs">
            <Input
              id="ara"
              name="ara"
              type="search"
              autoComplete="off"
              defaultValue={araMetni}
              placeholder="Ad, sicil veya departman"
            />
          </FiltreAlani>
        </FiltreCubugu>
      ) : (
        <FiltreCubugu temizleAdres={`/departmanlar?ay=${ay}`} suzgecVar={Boolean(departmanId)}>
          <input type="hidden" name="ay" value={ay} />
          <FiltreAlani etiket="Departman" htmlFor="departman">
            <Secim id="departman" name="departman" defaultValue={departmanId ?? ""} className="max-w-80">
              <option value="">Tüm departmanlar</option>
              {bolumler.map((b) => (
                <option key={b.id} value={b.id}>{b.ad}</option>
              ))}
            </Secim>
          </FiltreAlani>
        </FiltreCubugu>
      )}

      {!esnekSekmesi && (kapsam.length === 0 ? (
        <BosDurum aciklama={secili ? "Bu departmanın seçilen ayda kaydı bulunmuyor." : "Kayıt bulunmuyor."} />
      ) : (
        <OzetIzgarasi>
          <OzetKarti
            baslik="Devam oranı"
            deger={oranMetni(genelOran)}
            aciklama={
              secili
                ? `${top("calisan_sayisi")} çalışan · ${devamsiz} devamsız gün`
                : `${top("calisan_sayisi")} çalışan, ${departmanlar.length} departman · ${devamsiz} devamsız gün`
            }
            ton={devamsiz ? "dikkat" : "iyi"}
          />
          <OzetKarti
            baslik="Geç kalma"
            deger={sureMetni(top("gec_kalma_dk"))}
            aciklama={`${top("gec_kalinan_gun")} gün · erken çıkış ${sureMetni(top("erken_cikis_dk"))}`}
          />
          <OzetKarti baslik="Fazla mesai" deger={sureMetni(top("fazla_mesai_dk"))} aciklama="Onaylı" />
          <OzetKarti
            baslik="Açık işlem"
            deger={acikIs}
            aciklama={`${top("acik_soru")} soru · ${top("acik_itiraz")} itiraz · ${top("bekleyen_gun")} kesinleşmemiş gün`}
            ton={acikIs ? "dikkat" : "iyi"}
          />
        </OzetIzgarasi>
      ))}

      {/* Tek departman: son 3 ayın devam oranı ve çalışanlar bağlantısı (kişi bazında oran yok) */}
      {!esnekSekmesi && secili && (
        <>
          <GrafikKarti
            baslik="Son 3 ayın devam oranı"
            aciklama="Seçili ay dahil, kaydı olan son üç ay."
          >
            {gecmis.length === 0 ? (
              <p className="text-sm text-muted-foreground">Kayıt bulunmuyor.</p>
            ) : (
              <YatayCubuklar
                etiketGenisligi="w-28"
                cubuklar={gecmis.map((g) => {
                  const oran = devamOrani(g.calisilan_gun, g.devamsiz_gun);
                  const ayKodu = `${g.yil}-${String(g.ay).padStart(2, "0")}`;
                  return { etiket: ayAdi(ayKodu), yuzde: oran, metin: oranMetni(oran), href: `/departmanlar?ay=${ayKodu}&departman=${secili.id}` };
                })}
              />
            )}
          </GrafikKarti>
          <Link
            href={`/calisanlar?departman=${secili.id}`}
            className="self-start text-sm font-medium underline-offset-4 hover:underline"
          >
            Bu departmanın çalışanları →
          </Link>
        </>
      )}

      {/* Tüm departmanlar: alfabetik devam oranı grafiği ve tablo */}
      {!esnekSekmesi && !secili && departmanlar.length > 0 && (
        <>
          <GrafikKarti
            baslik="Departmanlara göre devam oranı"
            aciklama="Departmanlar alfabetik sıradadır. Departmanın raporunu açmak için adına tıklayın."
          >
            <YatayCubuklar
              cubuklar={departmanlar.map((d) => {
                const oran = devamOrani(d.calisilan_gun, d.devamsiz_gun);
                return { etiket: d.departman, yuzde: oran, metin: oranMetni(oran), href: `/departmanlar?ay=${ay}&departman=${d.departman_id}` };
              })}
            />
          </GrafikKarti>

          {/* Dar ekranda sayı sütunları yana kayar; departman adı solda sabit kalır */}
          <TabloKutusu>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="sticky left-0 z-10 bg-card shadow-[inset_-1px_0_0_var(--border)]">Departman</TableHead>
                  <TableHead className="text-right">Çalışan</TableHead>
                  <TableHead className="text-right">Çalışılan gün</TableHead>
                  <TableHead className="text-right">Devamsız</TableHead>
                  <TableHead className="text-right">Devam oranı</TableHead>
                  <TableHead className="text-right">Geç kalma</TableHead>
                  <TableHead className="text-right">Erken çıkış</TableHead>
                  <TableHead className="text-right">Fazla mesai</TableHead>
                  <TableHead className="text-right">Açık işlem</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {departmanlar.map((d) => (
                  <TableRow key={d.departman_id}>
                    <TableCell className="sticky left-0 z-10 min-w-40 bg-inherit xl:min-w-52 whitespace-normal shadow-[inset_-1px_0_0_var(--border)]">
                      <Link href={`/departmanlar?ay=${ay}&departman=${d.departman_id}`} className="underline-offset-4 hover:underline">{d.departman}</Link>
                      {yaka.get(d.departman_id) && <div className="text-xs text-muted-foreground">{yaka.get(d.departman_id)} yaka</div>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{d.calisan_sayisi}</TableCell>
                    <TableCell className="text-right tabular-nums">{d.calisilan_gun}</TableCell>
                    <TableCell className={cn("text-right tabular-nums", d.devamsiz_gun > 0 && "font-medium text-destructive")}>{d.devamsiz_gun || "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{oranMetni(devamOrani(d.calisilan_gun, d.devamsiz_gun))}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {d.gec_kalma_dk ? sureMetni(d.gec_kalma_dk) : "—"}
                      {d.gec_kalinan_gun > 0 && <div className="text-xs text-muted-foreground">{d.gec_kalinan_gun} gün</div>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{d.erken_cikis_dk ? sureMetni(d.erken_cikis_dk) : "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{d.fazla_mesai_dk ? sureMetni(d.fazla_mesai_dk) : "—"}</TableCell>
                    <TableCell className="text-right">
                      {d.acik_soru + d.acik_itiraz > 0 ? (
                        <Badge variant="default">{d.acik_soru + d.acik_itiraz}</Badge>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                      {d.bekleyen_gun > 0 && <div className="text-xs text-muted-foreground">{d.bekleyen_gun} gün bekliyor</div>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TabloKutusu>
        </>
      )}

      {esnekSekmesi && (
      <section aria-labelledby="esnek-baslik" className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="esnek-baslik" className="text-lg font-semibold">Esnek çalışma</h2>
          <p className="text-sm text-muted-foreground">
            Esnek çalışan personelin aylık hedef ve gerçekleşen süreleri. Eksi değer, hedefin altında kalan süreyi gösterir. İzin ve tatil günleri hedefe dahil edilmez.
          </p>
        </div>
        {gosterilenEsnek.length === 0 ? (
          <BosDurum aciklama={esnek.length === 0 ? "Kayıt bulunmuyor." : "Seçilen filtrelere uygun kayıt bulunmuyor."} />
        ) : (
          <TabloKutusu>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Çalışan</TableHead>
                  <TableHead className="w-full">Departman</TableHead>
                  <TableHead className="text-right">Hedef gün</TableHead>
                  <TableHead className="text-right">Hedef</TableHead>
                  <TableHead className="text-right">Gerçekleşen</TableHead>
                  <TableHead className="text-right">Fark</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {gosterilenEsnek.map((e) => {
                  const c = calisanById.get(e.calisan_id);
                  return (
                    <TableRow key={e.calisan_id}>
                      <TableCell>
                        {c ? `${c.ad} ${c.soyad}` : "—"}
                        {c && <span className="ml-1.5 font-mono text-xs text-muted-foreground">{c.sicil_no}</span>}
                      </TableCell>
                      <TableCell className="whitespace-normal text-sm">{c?.departman?.ad ?? "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{e.hedef_gun}</TableCell>
                      <TableCell className="text-right tabular-nums">{sureMetni(e.hedef_dk)}</TableCell>
                      <TableCell className="text-right tabular-nums">{sureMetni(e.gerceklesen_dk)}</TableCell>
                      <TableCell className={cn("text-right font-medium tabular-nums", e.fark_dk < 0 ? "text-destructive" : "text-iyi")}>
                        {isaretliSure(e.fark_dk)}
                        {e.bekleyen_gun > 0 && <div className="text-xs font-normal text-muted-foreground">{e.bekleyen_gun} gün bekliyor</div>}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TabloKutusu>
        )}
      </section>
      )}
    </div>
  );
}
