import { Input } from "@/components/ui/input";
import { Secim } from "@/components/panel/secim";
import { Textarea } from "@/components/ui/textarea";
import { CalisanListesi, type ListeCalisani } from "@/components/panel/calisan-listesi";
import { CalisanSecici } from "@/components/panel/calisan-secici";
import { Alan, IslemPenceresi } from "@/components/panel/islem-penceresi";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { aramaSuzgeci } from "@/components/liste/arama";
import { BosDurum } from "@/components/liste/bos-durum";
import { DurumRozeti } from "@/components/liste/durum-rozeti";
import { FiltreAlani, FiltreCubugu } from "@/components/liste/filtre-cubugu";
import { TabloKutusu } from "@/components/liste/tablo-kutusu";
import { Zaman } from "@/components/liste/zaman";
import { tekDeger } from "@/lib/arama";
import { geciciKartIadeSaati } from "@/lib/ayar";
import { sure, tarihSaat } from "@/lib/bicim";
import { cn } from "@/lib/utils";
import { rolGerekli } from "@/lib/oturum";
import { tumSatirlar } from "@/lib/supabase/sayfali";
import { sunucuIstemcisi } from "@/lib/supabase/server";
import { kartDurumu, kartIadeAl, kartVer } from "./actions";

export const metadata = { title: "Geçici kartlar" };

const SON_HAREKET_SAYISI = 50;

// Kartlar bölümünün süzgeci. Ana sayfadaki "Kullanılabilir / Zimmetli / Geciken iade" kartları buraya gelir
// (?durum=bosta); sayım tanımları ana sayfadakiyle aynıdır.
const KART_SUZGECI = { bosta: "Kullanılabilir", zimmetli: "Zimmetli", geciken: "Geciken iade" } as const;
type KartSuzgeci = keyof typeof KART_SUZGECI;

type Kisi = { sicil_no: string; ad: string; soyad: string } | null;

type ZimmetSatiri = {
  id: number;
  gecici_kart_id: number;
  verilis_zamani: string;
  iade_zamani: string | null;
  aciklama: string | null;
  calisan: Kisi;
  veren: { ad_soyad: string } | null;
  iade_alan: { ad_soyad: string } | null;
};

// Zimmetle birlikte çalışanı ve işlemi yapan kullanıcıları da getirir.
// kullanici tablosuna iki ayrı bağ (veren_id, iade_alan_id) olduğu için hangisi olduğu "!" ile belirtilir.
// Güvenlik rolü başka kullanıcıların satırını göremez; o alanlar boş (null) gelir.
const ZIMMET_ALANLARI =
  "id, gecici_kart_id, verilis_zamani, iade_zamani, aciklama, " +
  "calisan:calisan_id(sicil_no, ad, soyad), " +
  "veren:kullanici!veren_id(ad_soyad), iade_alan:kullanici!iade_alan_id(ad_soyad)";

export default async function GeciciKartlarSayfasi({ searchParams }: PageProps<"/gecici-kartlar">) {
  const kullanici = await rolGerekli(["guvenlik", "ik", "yonetici"]);
  const parametre = await searchParams;
  const araMetni = tekDeger(parametre.ara).slice(0, 100);
  const istenenDurum = tekDeger(parametre.durum);
  const kartSuzgeci = istenenDurum in KART_SUZGECI ? (istenenDurum as KartSuzgeci) : null;
  const uyar = aramaSuzgeci(araMetni);
  // Kart verip iade alabilen yalnızca güvenliktir (veritabanı da aynısını denetler). İK ve yönetici yalnızca okur.
  const yazabilir = kullanici.rol === "guvenlik";
  const supabase = await sunucuIstemcisi();

  const [kartSonucu, acikSonucu, sonSonucu, iadeSaati] = await Promise.all([
    supabase.from("gecici_kart").select("id, kart_no, durum").order("kart_no"),
    supabase.from("gecici_kart_zimmet").select(ZIMMET_ALANLARI).is("iade_zamani", null),
    supabase
      .from("gecici_kart_zimmet")
      .select(ZIMMET_ALANLARI)
      .order("verilis_zamani", { ascending: false })
      .limit(SON_HAREKET_SAYISI),
    geciciKartIadeSaati(supabase),
  ]);

  // Kart verirken sicil numarası listeden seçilebilsin diye aktif çalışanlar
  const calisanlar = yazabilir
    ? await tumSatirlar<ListeCalisani>((bas, son) =>
        supabase.from("calisan").select("sicil_no, ad, soyad").eq("aktif", true).order("sicil_no").range(bas, son),
      )
    : [];

  for (const s of [kartSonucu, acikSonucu, sonSonucu]) {
    if (s.error) throw new Error(`Geçici kart bilgisi okunamadı: ${s.error.message}`);
  }

  const kartlar = kartSonucu.data ?? [];

  // T-85: kartın durum nedeni ve zamanı. Bu sütunlar veritabanında henüz yoksa (canlıya kurulmadıysa)
  // sorgu hata verir: durum düğmesi gösterilmez, sayfa eskisi gibi çalışır.
  const durumSonucu = await supabase
    .from("gecici_kart")
    .select("id, durum_nedeni, durum_zamani, degistiren:kullanici!durum_degistiren_id(ad_soyad)");
  const durumDestekli = !durumSonucu.error;
  const durumAyrintisi = new Map(
    ((durumSonucu.data ?? []) as unknown as KartDurumAyrintisi[]).map((d) => [d.id, d]),
  );
  const acikZimmetler = (acikSonucu.data ?? []) as unknown as ZimmetSatiri[];
  const sonHareketler = (sonSonucu.data ?? []) as unknown as ZimmetSatiri[];

  const simdi = new Date();
  const kartNo = new Map(kartlar.map((k) => [k.id, k.kart_no]));
  const kimde = new Map(acikZimmetler.map((z) => [z.gecici_kart_id, z]));
  const gecikti = (z: ZimmetSatiri) =>
    !z.iade_zamani && simdi.getTime() - new Date(z.verilis_zamani).getTime() > iadeSaati * 3600_000;

  const bostaMi = (k: { id: number; durum: string }) => k.durum === "aktif" && !kimde.has(k.id);
  const bostaSayisi = kartlar.filter(bostaMi).length;
  const gosterilenKartlar = kartlar.filter((k) => {
    const z = kimde.get(k.id);
    if (kartSuzgeci === "bosta") return bostaMi(k);
    if (kartSuzgeci === "zimmetli") return Boolean(z);
    if (kartSuzgeci === "geciken") return Boolean(z && gecikti(z));
    return true;
  });
  // İki süzgeç formu birbirinin seçimini kaybetmesin diye diğerinin değeri gizli alanla taşınır
  const araAdresi = araMetni ? `?ara=${encodeURIComponent(araMetni)}` : "";
  const durumAdresi = kartSuzgeci ? `?durum=${kartSuzgeci}` : "";
  const gecikenSayisi = acikZimmetler.filter(gecikti).length;
  // Hareketlerde ad / sicil / kart numarası araması ekranda yapılır
  const gosterilenHareketler = sonHareketler.filter((z) =>
    uyar(z.calisan?.ad, z.calisan?.soyad, z.calisan?.sicil_no, kartNo.get(z.gecici_kart_id)),
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Geçici kartlar</h1>
        <p className="text-sm text-muted-foreground">
          {kartlar.length} kart · {bostaSayisi} kullanılabilir · {acikZimmetler.length} zimmetli
          {gecikenSayisi > 0 && ` · ${gecikenSayisi} kart ${iadeSaati} saatten uzun süredir iade edilmedi`}
        </p>
        <p className="text-sm text-muted-foreground">Kart verme ve iade işlemlerini güvenlik yapar.</p>
      </div>

      <section className="flex flex-col gap-3" aria-labelledby="kartlar-baslik">
        <h2 id="kartlar-baslik" className="text-lg font-semibold">Kartlar</h2>
        <FiltreCubugu temizleAdres={`/gecici-kartlar${araAdresi}`} suzgecVar={Boolean(kartSuzgeci)}>
          {araMetni && <input type="hidden" name="ara" value={araMetni} />}
          <FiltreAlani etiket="Kart durumu" htmlFor="durum">
            <Secim id="durum" name="durum" defaultValue={kartSuzgeci ?? ""}>
              <option value="">Tümü</option>
              {Object.entries(KART_SUZGECI).map(([k, ad]) => <option key={k} value={k}>{ad}</option>)}
            </Secim>
          </FiltreAlani>
        </FiltreCubugu>
        {kartSuzgeci && (
          <p className="text-sm text-muted-foreground" aria-live="polite">{gosterilenKartlar.length} kart</p>
        )}
        {gosterilenKartlar.length === 0 ? (
          <BosDurum aciklama={kartlar.length === 0 ? "Kayıt bulunmuyor." : "Seçilen filtrelere uygun kayıt bulunmuyor."} />
        ) : (
          // Kart başına küçük bir kutu: boşta ise "Ver", zimmetliyse kişi ve süreyle "İade al"
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {gosterilenKartlar.map((k) => {
              const z = kimde.get(k.id);
              const gec = z ? gecikti(z) : false;
              return (
                // Sade kart: üstte numara ve durum, ortada kısa bilgi, sağ altta küçük işlem düğmesi
                <li
                  key={k.id}
                  className={cn(
                    "group relative flex flex-col gap-3 overflow-hidden rounded-xl border bg-card p-3.5 transition-shadow hover:shadow-md",
                    gec && "border-kotu/40",
                    (k.durum === "kayip" || k.durum === "iptal") && "opacity-60",
                  )}
                >
                  {/* Üstte ince renk şeridi: durumun rengi */}
                  <span
                    className={cn("absolute inset-x-0 top-0 h-0.5", gec ? "bg-kotu" : z ? "bg-dikkat" : k.durum === "aktif" ? "bg-[image:var(--dugme-gecis)]" : "bg-border")}
                    aria-hidden
                  />
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
                    <span className="font-mono text-[0.9375rem] font-semibold tracking-wide whitespace-nowrap">{k.kart_no}</span>
                    <KartDurumu durum={k.durum} zimmetli={Boolean(z)} gecikti={gec} />
                  </div>
                  {z ? (
                    <dl className="flex flex-1 flex-col gap-0.5 text-sm">
                      <dt className="sr-only">Zimmetli çalışan</dt>
                      <dd className="truncate"><KisiAdi kisi={z.calisan} /></dd>
                      <dt className="sr-only">Veriliş zamanı ve süre</dt>
                      <dd className={cn("text-xs tabular-nums", gec ? "font-medium text-kotu" : "text-muted-foreground")}>
                        <Zaman deger={z.verilis_zamani} /> · {sure(z.verilis_zamani, null, simdi)}
                      </dd>
                    </dl>
                  ) : (
                    <p className="flex-1 text-xs text-muted-foreground">
                      {k.durum === "aktif" ? (
                        "Zimmet yok"
                      ) : durumAyrintisi.get(k.id)?.durum_nedeni ? (
                        // Kayıp ya da iptal: nedeni ve zamanı
                        <>
                          {durumAyrintisi.get(k.id)?.durum_nedeni}
                          <span className="block tabular-nums">
                            {tarihSaat(durumAyrintisi.get(k.id)?.durum_zamani ?? null)}
                            {durumAyrintisi.get(k.id)?.degistiren?.ad_soyad && ` · ${durumAyrintisi.get(k.id)?.degistiren?.ad_soyad}`}
                          </span>
                        </>
                      ) : (
                        "Kullanılamaz"
                      )}
                    </p>
                  )}
                  {yazabilir && (z || k.durum === "aktif" || (durumDestekli && k.durum === "kayip")) && (
                    <div className="flex flex-wrap justify-end gap-1.5">
                      {/* T-85: kayıp bildir, bulundu, iptal et */}
                      {durumDestekli && k.durum !== "iptal" && (
                        <KartDurumPenceresi kartId={k.id} kartNo={k.kart_no} durum={k.durum} zimmet={z} />
                      )}
                      {z ? (
                        <IadeAlPenceresi kartNo={k.kart_no} zimmet={z} />
                      ) : (
                        k.durum === "aktif" && <KartVerPenceresi kartId={k.id} kartNo={k.kart_no} />
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {yazabilir && (
          <CalisanListesi id="calisan-listesi" calisanlar={calisanlar} />
        )}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="hareket-baslik">
        <div className="flex flex-col gap-1">
          <h2 id="hareket-baslik" className="text-lg font-semibold">Son zimmet hareketleri</h2>
          <p className="text-sm text-muted-foreground">Son {SON_HAREKET_SAYISI} kayıt gösterilir. Zimmet kayıtları silinemez.</p>
        </div>
        <FiltreCubugu temizleAdres={`/gecici-kartlar${durumAdresi}`} suzgecVar={Boolean(araMetni)}>
          {kartSuzgeci && <input type="hidden" name="durum" value={kartSuzgeci} />}
          <FiltreAlani etiket="Çalışan veya kart ara" htmlFor="ara" className="min-w-48 flex-1 sm:max-w-xs">
            <Input id="ara" name="ara" type="search" defaultValue={araMetni} placeholder="Ad, sicil veya GK-01" />
          </FiltreAlani>
        </FiltreCubugu>
        {gosterilenHareketler.length === 0 ? (
          <BosDurum aciklama={sonHareketler.length === 0 ? "Kayıt bulunmuyor." : "Seçilen filtrelere uygun kayıt bulunmuyor."} />
        ) : (
          <TabloKutusu>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Veriliş zamanı</TableHead>
                  <TableHead>Kart</TableHead>
                  <TableHead>Çalışan</TableHead>
                  <TableHead>İade</TableHead>
                  <TableHead>Süre</TableHead>
                  <TableHead>Veren / İade alan</TableHead>
                  <TableHead className="w-full">Açıklama</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {gosterilenHareketler.map((z) => (
                  <TableRow key={z.id}>
                    <TableCell className="tarih-hucre whitespace-normal xl:whitespace-nowrap">{tarihSaat(z.verilis_zamani)}</TableCell>
                    <TableCell className="font-mono">{kartNo.get(z.gecici_kart_id) ?? "—"}</TableCell>
                    <TableCell><KisiAdi kisi={z.calisan} /></TableCell>
                    <TableCell className="tabular-nums whitespace-normal xl:whitespace-nowrap">
                      {z.iade_zamani ? (
                        tarihSaat(z.iade_zamani)
                      ) : (
                        <DurumRozeti ton={gecikti(z) ? "kotu" : "dikkat"}>
                          {gecikti(z) ? "İade bekleniyor" : "Zimmetli"}
                        </DurumRozeti>
                      )}
                    </TableCell>
                    <TableCell className="tabular-nums">{sure(z.verilis_zamani, z.iade_zamani, simdi)}</TableCell>
                    <TableCell className="min-w-28 whitespace-normal xl:min-w-36">
                      {z.veren?.ad_soyad ?? "—"} / {z.iade_zamani ? (z.iade_alan?.ad_soyad ?? "—") : "—"}
                    </TableCell>
                    <TableCell className="min-w-28 whitespace-normal text-muted-foreground xl:min-w-48">{z.aciklama ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TabloKutusu>
        )}
      </section>
    </div>
  );
}

function KartVerPenceresi({ kartId, kartNo }: { kartId: number; kartNo: string }) {
  return (
    <IslemPenceresi
      dugme="Zimmetle"
      dugmeTuru="default"
      baslik={`${kartNo} kartını zimmetle`}
      aciklama="Geçici kart çalışana zimmetlenir. Kart gün sonunda iade alınmalıdır."
      onay="Zimmetle"
      islem={kartVer}
      gizli={{ kart_id: kartId, kart_no: kartNo }}
    >
      <Alan etiket="Çalışanın sicil numarası" htmlFor="sicil" ipucu="Kullanıcı kendisine kart zimmetleyemez.">
        <CalisanSecici listeId="calisan-listesi" id="sicil" required autoFocus />
      </Alan>
      <Alan etiket="Açıklama (isteğe bağlı)" htmlFor="aciklama">
        <Textarea id="aciklama" name="aciklama" rows={2} maxLength={500} placeholder="ör. Kart unutuldu" />
      </Alan>
    </IslemPenceresi>
  );
}

function IadeAlPenceresi({ kartNo, zimmet }: { kartNo: string; zimmet: ZimmetSatiri }) {
  const kisi = zimmet.calisan ? `${zimmet.calisan.ad} ${zimmet.calisan.soyad}` : "çalışan";
  return (
    <IslemPenceresi
      dugme="İade al"
      dugmeTuru="outline"
      baslik={`${kartNo} kartını iade al`}
      aciklama={`${kisi} kartı ${tarihSaat(zimmet.verilis_zamani)} tarihinde teslim almıştır. İade zamanı sonradan değiştirilemez.`}
      onay="İade al"
      islem={kartIadeAl}
      gizli={{ zimmet_id: zimmet.id, kart_no: kartNo }}
    />
  );
}

type KartDurumAyrintisi = { id: number; durum_nedeni: string | null; durum_zamani: string | null; degistiren: { ad_soyad: string } | null };

// T-85: Geçici kartın durumu (gecici_kart_durum). Aktif kart: kayıp bildir / iptal et. Kayıp kart: bulundu / iptal et.
// Kayıp ya da iptal yapılırsa üstündeki açık zimmet kapanır; kayıp kart okutulursa İK'ya uyarı gider.
function KartDurumPenceresi({ kartId, kartNo, durum, zimmet }: { kartId: number; kartNo: string; durum: string; zimmet?: ZimmetSatiri }) {
  const secenekler =
    durum === "kayip"
      ? [
          { deger: "aktif", ad: "Bulundu (yeniden kullanılabilir)" },
          { deger: "iptal", ad: "İptal et (bir daha kullanılmaz)" },
        ]
      : [
          { deger: "kayip", ad: "Kayıp bildir" },
          { deger: "iptal", ad: "İptal et (bir daha kullanılmaz)" },
        ];
  const kisi = zimmet?.calisan ? `${zimmet.calisan.ad} ${zimmet.calisan.soyad}` : null;
  return (
    <IslemPenceresi
      dugme="Durum"
      dugmeTuru="ghost"
      baslik={`${kartNo} kartının durumu`}
      aciklama={durum === "kayip" ? "Kart kayıp olarak işaretli." : "Kart kullanımda."}
      onay="Kaydet"
      islem={kartDurumu}
      gizli={{ kart_id: kartId, kart_no: kartNo }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Yeni durum</legend>
        {secenekler.map((o) => (
          <label key={o.deger} className="flex items-center gap-2 text-sm">
            <input type="radio" name="durum" value={o.deger} required /> {o.ad}
          </label>
        ))}
      </fieldset>
      <Alan etiket="Gerekçe" htmlFor={`durum-gerekce-${kartId}`}>
        <Textarea
          id={`durum-gerekce-${kartId}`}
          name="gerekce"
          rows={2}
          required
          minLength={5}
          maxLength={500}
          placeholder={durum === "kayip" ? "ör. Kart yemekhanede bulundu" : "ör. Çalışan kartı kaybettiğini bildirdi"}
        />
      </Alan>
      {kisi && (
        <p className="rounded-lg bg-dikkat-zemin p-3 text-sm text-dikkat">
          Kart şu anda {kisi} adına zimmetli. Kayıp ya da iptal yapılırsa zimmet bu anda kapanır.
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        İptal edilen kart bir daha kullanılamaz. Kayıp kart okutulursa İK&apos;ya uyarı gider.
      </p>
    </IslemPenceresi>
  );
}

function KartDurumu({ durum, zimmetli, gecikti }: { durum: string; zimmetli: boolean; gecikti: boolean }) {
  if (durum === "kayip") return <DurumRozeti ton="kotu">Kayıp</DurumRozeti>;
  if (durum === "iptal") return <DurumRozeti ton="notr">İptal</DurumRozeti>;
  if (zimmetli) return <DurumRozeti ton={gecikti ? "kotu" : "dikkat"}>{gecikti ? "İade bekleniyor" : "Zimmetli"}</DurumRozeti>;
  return <DurumRozeti ton="iyi">Kullanılabilir</DurumRozeti>;
}

function KisiAdi({ kisi }: { kisi: Kisi }) {
  if (!kisi) return <span className="text-muted-foreground">—</span>;
  return (
    <span>
      {kisi.ad} {kisi.soyad} <span className="font-mono text-xs text-muted-foreground">{kisi.sicil_no}</span>
    </span>
  );
}
