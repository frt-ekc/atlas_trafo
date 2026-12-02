import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { GrafikKarti } from "@/components/panel/grafik";
import { GununOzeti } from "@/components/panel/gunun-ozeti";
import { KartListesi } from "@/components/panel/kart-listesi";
import { GeceIsiGrafigi, type GeceIsiGunu } from "@/components/panel/gece-isi-grafigi";
import { OzetIzgarasi, OzetKarti } from "@/components/panel/ozet-karti";
import { VardiyaEtiketi } from "@/components/panel/vardiya-etiketi";
import { tekDeger } from "@/lib/arama";
import { geciciKartIadeSaati } from "@/lib/ayar";
import { tarih, tarihSaat, uzunTarih } from "@/lib/bicim";
import { ekibiAyir, type EkipPlani } from "@/lib/gunun-ozeti";
import { bugun } from "@/lib/hafta";
import { ROL_ADI, oturumKullanicisi } from "@/lib/oturum";
import { IK_SORU_DURUMLARI, amirdeBekliyor, ikteBekliyor, type SoruDurumBilgisi } from "@/lib/soru";
import { cn } from "@/lib/utils";
import { tumSatirlar } from "@/lib/supabase/sayfali";
import { sunucuIstemcisi } from "@/lib/supabase/server";

type Istemci = Awaited<ReturnType<typeof sunucuIstemcisi>>;
type SayimYaniti = { count: number | null; error: { message: string } | null };

// Satırları indirmeden yalnızca sayısını alır (count + head). 2000 kişide de hızlıdır.
// Hangi satırların sayılacağına yine RLS karar verir.
async function say(sorgu: PromiseLike<SayimYaniti>, ne: string): Promise<number> {
  const { count, error } = await sorgu;
  if (error) throw new Error(`${ne} sayılamadı: ${error.message}`);
  return count ?? 0;
}

const SAYIM = { count: "exact", head: true } as const;

export default async function AnaSayfa({ searchParams }: PageProps<"/">) {
  // Layout zaten kontrol etti; cache() sayesinde veritabanına tekrar gidilmez.
  const kullanici = await oturumKullanicisi();
  if (!kullanici) return null;

  const supabase = await sunucuIstemcisi();
  const bugunTarih = bugun();
  // İK panosunda seçilen gün (?gun=2026-11-27); geçersizse panodaki varsayılan gün gösterilir
  const parametre = await searchParams;
  const istenenGun = tekDeger(parametre.gun) || undefined;
  // Kartın altında açık olan liste (?liste=gec); kart tekrar tıklanınca adresten kalkar
  const istenenListe = tekDeger(parametre.liste) || undefined;

  return (
    <div className="flex max-w-6xl flex-col gap-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Hoş geldiniz, {kullanici.adSoyad}</h1>
        <p className="text-sm text-muted-foreground">
          {uzunTarih(bugunTarih)} · {ROL_ADI[kullanici.rol]}
        </p>
      </div>

      {(kullanici.rol === "ik" || kullanici.rol === "yonetici") && (
        <IkOzeti
          supabase={supabase}
          bugunTarih={bugunTarih}
          istenenGun={istenenGun}
          istenenListe={istenenListe}
          saltOkur={kullanici.rol === "yonetici"}
        />
      )}
      {kullanici.rol === "amir" && <AmirOzeti supabase={supabase} bugunTarih={bugunTarih} istenenListe={istenenListe} />}
      {kullanici.rol === "guvenlik" && <GuvenlikOzeti supabase={supabase} />}
      {kullanici.rol === "isg" && <IsgOzeti supabase={supabase} />}
      {kullanici.rol === "admin" && <AdminOzeti supabase={supabase} />}
    </div>
  );
}

// ---------------------------------------------------------------------
// İK ve yönetici: fabrika geneli. Yönetici aynı sayıları görür ama karar vermez.
// Yukarıdan aşağıya: yapılacak işler → son işlenen günün panosu → otomatik düzeltme oranı → son gece işi.
// ---------------------------------------------------------------------

// Yapılacak işler ızgarası: kart sayısına göre sütun (≤4 tek satır; 5–6 → 3 sütun; 7–8 → 4 sütun).
// Kartlar satırı doldurmak için genişler, son satırda tek kart yalnız kalmaz (5 → 3 + 2, 7 → 4 + 3).
const SUTUN_GENISLIGI: Record<number, string> = {
  1: "lg:basis-full",
  2: "lg:basis-[calc(50%-0.3125rem)]",
  3: "lg:basis-[calc(33.333%-0.4167rem)]",
  4: "lg:basis-[calc(25%-0.46875rem)]",
};

async function IkOzeti({
  supabase,
  bugunTarih,
  istenenGun,
  istenenListe,
  saltOkur,
}: {
  supabase: Istemci;
  bugunTarih: string;
  istenenGun: string | undefined;
  istenenListe: string | undefined;
  saltOkur: boolean;
}) {
  // Fazla mesai ekranı seçili yılı (varsayılan bu yıl) listeler; kartlar da bu yılı sayar
  const yilBasi = `${bugunTarih.slice(0, 4)}-01-01`;
  const yilSonu = `${bugunTarih.slice(0, 4)}-12-31`;
  const [sorular, gorulmemisUyari, onaysizFm, fmTalebi, vardiyaOnayi, acikItiraz, zimmetSonucu, iadeSaati, ilkBekleyenPlan, sonGeceIsi, otomatik] =
    await Promise.all([
      // Açık sorular, sorumlu rolüyle: İK kararı bekleyen / amir cevabı bekleyen (lib/soru.ts; Sorular ekranıyla aynı)
      tumSatirlar<SoruDurumBilgisi>((bas, son) =>
        supabase
          .from("amir_sorusu")
          .select("durum, atanan:kullanici!atanan_id(rol), eskale:kullanici!eskale_edilen_id(rol)")
          .in("durum", [...IK_SORU_DURUMLARI])
          .order("id")
          .range(bas, son),
      ),
      say(supabase.from("uyari").select("id", SAYIM).eq("goruldu", false), "Uyarılar"),
      say(
        supabase.from("fazla_mesai_inceleme").select("id", SAYIM).eq("durum", "inceleme_bekliyor").gte("is_gunu", yilBasi).lte("is_gunu", yilSonu),
        "Onaysız fazla mesai",
      ),
      say(
        supabase.from("fazla_mesai_plani").select("id", SAYIM).eq("durum", "talep").gte("is_gunu", yilBasi).lte("is_gunu", yilSonu),
        "Fazla mesai talepleri",
      ),
      say(supabase.from("vardiya_plani").select("id", SAYIM).eq("ik_onay_durumu", "bekliyor"), "Vardiya onayları"),
      say(supabase.from("itiraz").select("id", SAYIM).in("durum", ["acik", "inceleniyor"]), "İtirazlar"),
      supabase.from("gecici_kart_zimmet").select("gecici_kart_id, verilis_zamani").is("iade_zamani", null),
      geciciKartIadeSaati(supabase),
      supabase.from("vardiya_plani").select("tarih").eq("ik_onay_durumu", "bekliyor").order("tarih").limit(1).maybeSingle(),
      supabase.from("gece_isi").select("islenen_gun, durum, bitis").order("baslangic", { ascending: false }).order("islenen_gun", { ascending: false }).limit(1).maybeSingle(),
      otomatikDuzeltmeOrani(supabase, bugunTarih),
    ]);
  if (zimmetSonucu.error) throw new Error(`Zimmetler okunamadı: ${zimmetSonucu.error.message}`);

  const kararBekleyen = sorular.filter(ikteBekliyor).length;
  const amirdeBekleyen = sorular.filter(amirdeBekliyor).length;
  const gecikenIade = gecikenIadeSayisi(zimmetSonucu.data ?? [], iadeSaati);
  const geceIsi = sonGeceIsi.data as { islenen_gun: string; durum: string; bitis: string | null } | null;
  const ilkPlanTarihi = (ilkBekleyenPlan.data as { tarih: string } | null)?.tarih;
  const bekliyorMetni = saltOkur ? "İK kararı bekliyor" : "Karar bekliyor";

  // Kart sayısı = kartın açtığı listedeki kayıt sayısı (her bağlantı aynı tanımla süzülmüş açar)
  const isler = [
    { baslik: "Karar bekleyen soru", deger: kararBekleyen, aciklama: bekliyorMetni, href: "/sorular?durum=ik" },
    { baslik: "Amir cevabı bekleyen soru", deger: amirdeBekleyen, aciklama: "Amir ya da üst amirde", href: "/sorular?durum=amirde" },
    { baslik: "Yeni uyarı", deger: gorulmemisUyari, aciklama: "Henüz görüldü olarak işaretlenmedi", href: "/uyarilar" },
    { baslik: "Onaysız fazla mesai", deger: onaysizFm, aciklama: bekliyorMetni, href: "/fazla-mesai?sekme=havuz&durum=inceleme_bekliyor" },
    { baslik: "Geciken geçici kart iadesi", deger: gecikenIade, aciklama: `${iadeSaati} saatten uzun süredir zimmetli`, href: "/gecici-kartlar?durum=geciken" },
    {
      baslik: "Geriye dönük vardiya değişikliği",
      deger: vardiyaOnayi,
      aciklama: bekliyorMetni,
      href: ilkPlanTarihi ? `/vardiya-plani?hafta=${ilkPlanTarihi}#onay-baslik` : "/vardiya-plani",
    },
    { baslik: "Fazla mesai talebi", deger: fmTalebi, aciklama: bekliyorMetni, href: "/fazla-mesai?durum=talep" },
    { baslik: "Açık itiraz", deger: acikItiraz, aciklama: bekliyorMetni, href: "/itirazlar" },
  ].filter((k) => k.deger > 0);
  const sutun = isler.length <= 4 ? isler.length : isler.length <= 6 ? 3 : 4;

  return (
    <>
      {!geceIsi && (
        <Alert>
          <AlertTitle>Gece işlemi henüz çalıştırılmadı</AlertTitle>
          <AlertDescription>
            Gün kayıtları, sorular ve uyarılar gece işleminden sonra görüntülenir.
          </AlertDescription>
        </Alert>
      )}

      <section aria-labelledby="isler-baslik" className="flex flex-col gap-3">
        <h2 id="isler-baslik" className="text-lg font-semibold">Yapılacak işler</h2>
        {isler.length === 0 ? (
          <p className="text-sm text-muted-foreground">Bekleyen iş yok.</p>
        ) : (
          <div className="flex flex-wrap gap-2.5">
            {isler.map((k) => (
              <div key={k.baslik} className={cn("grow basis-full sm:basis-[calc(50%-0.3125rem)]", SUTUN_GENISLIGI[sutun])}>
                <OzetKarti baslik={k.baslik} deger={k.deger} aciklama={k.aciklama} href={k.href} ton="dikkat" />
              </div>
            ))}
          </div>
        )}
      </section>

      <GununOzeti supabase={supabase} istenenGun={istenenGun} istenenListe={istenenListe} bugunTarih={bugunTarih} />

      {otomatik !== null && (
        <p className="text-sm text-muted-foreground">
          Son 30 günde kayıtların <strong className="text-foreground">%{otomatik}</strong>&apos;i sistem tarafından otomatik düzeltildi.
        </p>
      )}

      {geceIsi && (
        <p className="text-xs text-muted-foreground">
          Son gece işlemi: {tarih(geceIsi.islenen_gun)} günü ·{" "}
          {geceIsi.durum === "basarili"
            ? `başarılı (${tarihSaat(geceIsi.bitis)})`
            : geceIsi.durum === "calisiyor"
              ? "çalışıyor"
              : "işlem tamamlanamadı"}
        </p>
      )}
    </>
  );
}

// Son 30 günde düzeltilen ya da cevap bekleyen kayıtlardan sistemin kanıtla kendisinin düzelttiği pay (%).
// Payda: gece işi + amir + İK düzeltmeleri + kapanmamış sorular (eski "Kayıt düzeltme dağılımı" grafiğiyle aynı).
async function otomatikDuzeltmeOrani(supabase: Istemci, bugunTarih: string): Promise<number | null> {
  const d = new Date(`${bugunTarih}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 29);
  const baslangic = d.toISOString().slice(0, 10);
  const duzeltme = (kaynak: string) =>
    say(
      supabase.from("duzeltme").select("id, gun:gun_kaydi_id!inner(is_gunu)", SAYIM).eq("kaynak", kaynak).gte("gun.is_gunu", baslangic),
      "Düzeltmeler",
    );
  const [sistem, amir, ik, bekleyen] = await Promise.all([
    duzeltme("gece_isi"),
    duzeltme("amir"),
    duzeltme("ik"),
    say(
      supabase
        .from("amir_sorusu")
        .select("id, gun:gun_kaydi_id!inner(is_gunu)", SAYIM)
        .in("durum", ["acik", "eskale", "ik_karari_bekliyor"])
        .gte("gun.is_gunu", baslangic),
      "Sorular",
    ),
  ]);
  const toplam = sistem + amir + ik + bekleyen;
  return toplam ? Math.round((sistem / toplam) * 100) : null;
}

// ---------------------------------------------------------------------
// Amir: kendi bölümleri (RLS süzer)
// ---------------------------------------------------------------------
type BugunPlan = EkipPlani & { calisan: { id: number; ad: string; soyad: string; sicil_no: string } | null };
type EkipKisisi = { id: number; ad: string; soyad: string; sicil_no: string };

// Plan durumu: geriye dönük değişiklik İK onayı bekliyorsa ya da reddedildiyse belirtilir
const PLAN_DURUMU: Record<string, string> = { bekliyor: "Planlı · İK onayı bekliyor", reddedildi: "Planlı · değişiklik reddedildi" };

async function AmirOzeti({ supabase, bugunTarih, istenenListe }: { supabase: Istemci; bugunTarih: string; istenenListe: string | undefined }) {
  const [bekleyenSoru, acikItiraz, fmTalebi, planlar, izinliler] = await Promise.all([
    say(supabase.from("amir_sorusu").select("id", SAYIM).in("durum", ["acik", "eskale"]), "Sorular"),
    say(supabase.from("itiraz").select("id", SAYIM).in("durum", ["acik", "inceleniyor"]), "İtirazlar"),
    say(supabase.from("fazla_mesai_plani").select("id", SAYIM).eq("durum", "talep"), "Fazla mesai talepleri"),
    tumSatirlar<BugunPlan>((bas, son) =>
      supabase
        .from("vardiya_plani")
        .select("calisan_id, ik_onay_durumu, vardiya:vardiya_id(kod, ad, baslangic), calisan:calisan_id(id, ad, soyad, sicil_no)")
        .eq("tarih", bugunTarih)
        .order("id")
        .range(bas, son),
    ),
    tumSatirlar<{ calisan_id: number }>((bas, son) =>
      supabase
        .from("v_izin_amir")
        .select("calisan_id")
        .lte("baslangic", bugunTarih)
        .gte("bitis", bugunTarih)
        .order("id")
        .range(bas, son),
    ),
  ]);

  // Bugün izinli olanlar çalışan sayısından düşülür. Kart ve açılan liste aynı ayrımı kullanır (ekibiAyir).
  const ekip = ekibiAyir(planlar, izinliler.map((i) => i.calisan_id));
  const vardiyaSayilari = new Map<string, { baslangic: string; sayi: number }>();
  for (const p of ekip.planli) {
    const s = vardiyaSayilari.get(p.vardiya!.kod) ?? { baslangic: p.vardiya!.baslangic, sayi: 0 };
    s.sayi += 1;
    vardiyaSayilari.set(p.vardiya!.kod, s);
  }
  const vardiyalar = [...vardiyaSayilari.entries()].sort((a, b) => a[1].baslangic.localeCompare(b[1].baslangic));
  const calisacak = ekip.planli.length;

  // Kart tıklanınca kartın altında bugünün ekip listesi açılır; tekrar tıklanınca kapanır
  const liste = istenenListe === "planli" || istenenListe === "izinli" ? istenenListe : null;
  const listeKarti = (k: "planli" | "izinli") => ({ href: liste === k ? "/" : `/?liste=${k}`, secili: liste === k, kaydirma: false });

  // İzinli listesi için adlar: izinli kişinin bugün planı yoksa adı ayrıca okunur (RLS: yalnızca amirin ekibi)
  const plani = new Map(planlar.map((p) => [p.calisan_id, p]));
  const izinliKisiler =
    liste === "izinli" && ekip.izinliIdler.length
      ? (((await supabase.from("calisan").select("id, ad, soyad, sicil_no").in("id", ekip.izinliIdler)).data ?? []) as EkipKisisi[])
      : [];
  const kisiAdi = (k: EkipKisisi | null | undefined) => (k ? `${k.ad} ${k.soyad}` : "—");
  const vardiyaHucresi = (p: BugunPlan | undefined) => (p?.vardiya ? <VardiyaEtiketi kod={p.vardiya.kod} /> : "—");

  return (
    <>
      <section aria-labelledby="bekleyen-baslik" className="flex flex-col gap-3">
        <h2 id="bekleyen-baslik" className="text-lg font-semibold">Bekleyen işlemler</h2>
        <OzetIzgarasi>
          <OzetKarti
            baslik="Cevap bekleyen soru"
            deger={bekleyenSoru}
            aciklama={bekleyenSoru ? "Süresinde cevaplanmayan sorular üst amire iletilir" : "Bekleyen soru bulunmuyor"}
            ton={bekleyenSoru ? "dikkat" : "notr"}
            href="/sorular"
          />
          <OzetKarti
            baslik="Fazla mesai talebi"
            deger={fmTalebi}
            aciklama={fmTalebi ? "İK kararı bekliyor" : "Bekleyen talep bulunmuyor"}
            href="/fazla-mesai?durum=talep"
          />
          <OzetKarti baslik="Açık itiraz" deger={acikItiraz} aciklama="Sorumlu olunan departmanlar" href="/itirazlar" />
        </OzetIzgarasi>
      </section>

      <section aria-labelledby="ekip-baslik" className="flex flex-col gap-3">
        <h2 id="ekip-baslik" className="text-lg font-semibold">Bugünkü ekip durumu</h2>
        <OzetIzgarasi>
          <OzetKarti
            baslik="Planlı çalışan"
            deger={calisacak}
            aciklama={
              vardiyalar.length ? (
                <span className="flex flex-wrap gap-1.5 pt-1">
                  {vardiyalar.map(([kod, s]) => (
                    <span key={kod} className="inline-flex items-center gap-1">
                      <VardiyaEtiketi kod={kod} /> <span className="tabular-nums">{s.sayi}</span>
                    </span>
                  ))}
                </span>
              ) : (
                "Bugün için vardiya planı bulunmuyor"
              )
            }
            {...listeKarti("planli")}
          />
          <OzetKarti baslik="İzinli" deger={ekip.izinliIdler.length} aciklama={tarih(bugunTarih)} {...listeKarti("izinli")} />
        </OzetIzgarasi>

        {liste === "planli" && (
          <KartListesi
            id="ekip-listesi"
            baslik="Planlı çalışan"
            aciklama={`${tarih(bugunTarih)} için vardiyası olan, izinli olmayan çalışanlar.`}
            kapatAdres="/"
            sutunlar={["Çalışan", "Vardiya", "Durum"]}
            satirlar={[...ekip.planli]
              .sort((a, b) => kisiAdi(a.calisan).localeCompare(kisiAdi(b.calisan), "tr"))
              .map((p) => ({
                anahtar: p.calisan_id,
                href: `/calisanlar/${p.calisan_id}`,
                hucreler: [kisiAdi(p.calisan), vardiyaHucresi(p), PLAN_DURUMU[p.ik_onay_durumu ?? ""] ?? "Planlı"],
              }))}
          />
        )}
        {liste === "izinli" && (
          <KartListesi
            id="ekip-listesi"
            baslik="İzinli"
            aciklama={`${tarih(bugunTarih)} günü izinli olan çalışanlar.`}
            kapatAdres="/"
            sutunlar={["Çalışan", "Vardiya", "Durum"]}
            satirlar={ekip.izinliIdler
              .map((id) => ({ id, kisi: izinliKisiler.find((k) => k.id === id) ?? plani.get(id)?.calisan }))
              .sort((a, b) => kisiAdi(a.kisi).localeCompare(kisiAdi(b.kisi), "tr"))
              .map(({ id, kisi }) => ({
                anahtar: id,
                href: `/calisanlar/${id}`,
                // İzin türü gösterilmez: amir türü göremez (sağlık verisi olabilir)
                hucreler: [kisiAdi(kisi), vardiyaHucresi(plani.get(id)), "İzinli"],
              }))}
          />
        )}
      </section>
    </>
  );
}

// ---------------------------------------------------------------------
// Güvenlik: geçici kartlar
// ---------------------------------------------------------------------
// Şimdiki zamana bakan hesap bileşenin dışında durur (bileşenler saf olmalı).
function gecikenIadeSayisi(zimmetler: { verilis_zamani: string }[], iadeSaati: number): number {
  const simdi = Date.now();
  return zimmetler.filter((z) => simdi - new Date(z.verilis_zamani).getTime() > iadeSaati * 3600_000).length;
}

async function GuvenlikOzeti({ supabase }: { supabase: Istemci }) {
  const [kartSonucu, zimmetSonucu, iadeSaati] = await Promise.all([
    supabase.from("gecici_kart").select("id, durum"),
    supabase.from("gecici_kart_zimmet").select("gecici_kart_id, verilis_zamani").is("iade_zamani", null),
    geciciKartIadeSaati(supabase),
  ]);
  if (kartSonucu.error) throw new Error(`Geçici kartlar okunamadı: ${kartSonucu.error.message}`);
  if (zimmetSonucu.error) throw new Error(`Zimmetler okunamadı: ${zimmetSonucu.error.message}`);

  const kartlar = kartSonucu.data ?? [];
  const zimmetler = zimmetSonucu.data ?? [];
  const zimmetliIdler = new Set(zimmetler.map((z) => z.gecici_kart_id));
  const bosta = kartlar.filter((k) => k.durum === "aktif" && !zimmetliIdler.has(k.id)).length;
  const geciken = gecikenIadeSayisi(zimmetler, iadeSaati);

  return (
    <section aria-labelledby="kart-baslik" className="flex flex-col gap-3">
      <h2 id="kart-baslik" className="text-lg font-semibold">Geçici kartlar</h2>
      <OzetIzgarasi>
        <OzetKarti baslik="Kullanılabilir kart" deger={bosta} aciklama={`${kartlar.length} karttan`} href="/gecici-kartlar?durum=bosta" ton={bosta ? "iyi" : "dikkat"} />
        <OzetKarti baslik="Zimmetli kart" deger={zimmetler.length} aciklama="İade bekleniyor" href="/gecici-kartlar?durum=zimmetli" />
        <OzetKarti
          baslik="Geciken iade"
          deger={geciken}
          aciklama={`${iadeSaati} saatten uzun süredir zimmetli`}
          href="/gecici-kartlar?durum=geciken"
          ton={geciken ? "dikkat" : "notr"}
        />
      </OzetIzgarasi>
    </section>
  );
}

// ---------------------------------------------------------------------
// İSG uzmanı: mavi yakanın belge durumu ve bölge uyarıları
// ---------------------------------------------------------------------
async function IsgOzeti({ supabase }: { supabase: Istemci }) {
  const durumSay = (durum: string) =>
    say(supabase.from("v_isg_durum").select("calisan_id", SAYIM).eq("yaka", "mavi").eq("durum", durum), "İSG belgeleri");
  const [yok, dolmus, doluyor, uyari] = await Promise.all([
    durumSay("yok"),
    durumSay("dolmus"),
    durumSay("doluyor"),
    // İSG uzmanı uyari tablosunda yalnızca İSG ve bölge uyarılarını görür (RLS)
    say(supabase.from("uyari").select("id", SAYIM).eq("goruldu", false), "Uyarılar"),
  ]);

  return (
    <section aria-labelledby="isg-baslik" className="flex flex-col gap-3">
      <h2 id="isg-baslik" className="text-lg font-semibold">İSG</h2>
      <OzetIzgarasi>
        <OzetKarti baslik="Belgesi olmayan" deger={yok} aciklama="Mavi yaka, belge türü bazında" href="/isg?goster=yok" ton={yok ? "dikkat" : "iyi"} />
        <OzetKarti baslik="Süresi dolmuş" deger={dolmus} href="/isg?goster=dolmus" ton={dolmus ? "dikkat" : "iyi"} />
        <OzetKarti baslik="Süresi doluyor" deger={doluyor} aciklama="Uyarı süresi içinde" href="/isg?goster=doluyor" ton={doluyor ? "dikkat" : "notr"} />
        <OzetKarti baslik="Yeni uyarı" deger={uyari} aciklama="İSG ve yetkisiz bölge" href="/uyarilar" ton={uyari ? "dikkat" : "notr"} />
      </OzetIzgarasi>
    </section>
  );
}

// ---------------------------------------------------------------------
// Sistem yöneticisi: kullanıcılar ve gece işinin durumu. Çalışan kayıtlarını görmez.
// ---------------------------------------------------------------------
async function AdminOzeti({ supabase }: { supabase: Istemci }) {
  const [aktif, hesapsiz, sonGeceIsi] = await Promise.all([
    say(supabase.from("kullanici").select("id", SAYIM).eq("aktif", true), "Kullanıcılar"),
    say(supabase.from("kullanici").select("id", SAYIM).eq("aktif", true).is("auth_kullanici_id", null), "Kullanıcılar"),
    supabase.from("gece_isi").select("islenen_gun, durum, hata_mesaji").order("baslangic", { ascending: false }).order("islenen_gun", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const gece = sonGeceIsi.data as { islenen_gun: string; durum: string; hata_mesaji: string | null } | null;
  const gecmis = await geceIsiGecmisi(supabase);

  return (
    <section aria-labelledby="admin-baslik" className="flex flex-col gap-3">
      <h2 id="admin-baslik" className="text-lg font-semibold">Sistem</h2>
      <OzetIzgarasi>
        <OzetKarti baslik="Aktif kullanıcı" deger={aktif} href="/kullanicilar?durum=aktif" />
        <OzetKarti baslik="Giriş hesabı bekleyen" deger={hesapsiz} aciklama="Giriş hesabı oluşturulmalıdır" href="/kullanicilar?durum=hesapsiz" ton={hesapsiz ? "dikkat" : "iyi"} />
        <OzetKarti
          baslik="Son gece işlemi"
          deger={gece ? (gece.durum === "basarili" ? "Başarılı" : gece.durum === "hatali" ? "Hatalı" : "Çalışıyor") : "—"}
          aciklama={gece ? `${tarih(gece.islenen_gun)} günü${gece.hata_mesaji ? ` · ${gece.hata_mesaji}` : ""}` : "Kayıt bulunmuyor"}
          ton={gece?.durum === "hatali" ? "dikkat" : gece ? "iyi" : "notr"}
        />
      </OzetIzgarasi>
      <GrafikKarti
        baslik="Gece işi, son 30 gün"
      >
        <GeceIsiGrafigi gunler={gecmis.gunler} />
      </GrafikKarti>
    </section>
  );
}

// Son 30 gün (dün dahil, bugün hariç: bugünün gece işi henüz çalışmadı) için gece işi sonuçları.
// Aynı gün birden çok kez çalıştırıldıysa en son çalıştırma sayılır, kaç kez çalıştığı da tutulur.
async function geceIsiGecmisi(supabase: Istemci) {
  const gunEkle = (g: string, n: number) => {
    const d = new Date(`${g}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const dun = gunEkle(bugun(), -1);
  const ilk = gunEkle(dun, -29);
  const { data } = await supabase
    .from("gece_isi")
    .select("islenen_gun, baslangic, bitis, durum, ozet, hata_mesaji")
    .gte("islenen_gun", ilk)
    .lte("islenen_gun", dun)
    .order("baslangic", { ascending: true });
  const satirlar = (data ?? []) as {
    islenen_gun: string;
    baslangic: string;
    bitis: string | null;
    durum: "basarili" | "hatali" | "calisiyor";
    ozet: Record<string, unknown> | null;
    hata_mesaji: string | null;
  }[];

  const sonGun = new Map<string, GeceIsiGunu>();
  for (const s of satirlar) {
    const onceki = sonGun.get(s.islenen_gun);
    // Özette yalnızca sayılar gösterilir
    const ozet = Object.fromEntries(Object.entries(s.ozet ?? {}).filter((e): e is [string, number] => typeof e[1] === "number"));
    sonGun.set(s.islenen_gun, {
      gun: s.islenen_gun,
      durum: s.durum,
      sureSn: s.bitis ? Math.max(0, (Date.parse(s.bitis) - Date.parse(s.baslangic)) / 1000) : null,
      ozet,
      hata: s.hata_mesaji,
      tekrar: (onceki?.tekrar ?? 0) + 1,
    });
  }

  const gunler: GeceIsiGunu[] = Array.from({ length: 30 }, (_, i) => {
    const g = gunEkle(ilk, i);
    return sonGun.get(g) ?? { gun: g, durum: null, sureSn: null, ozet: {}, hata: null, tekrar: 0 };
  });
  const sureler = gunler.map((g) => g.sureSn).filter((x): x is number => x != null);
  return {
    gunler,
    basarili: gunler.filter((g) => g.durum === "basarili").length,
    hatali: gunler.filter((g) => g.durum === "hatali").length,
    calismadi: gunler.filter((g) => g.durum === null).length,
    ortalamaSn: sureler.length ? sureler.reduce((t, x) => t + x, 0) / sureler.length : null,
  };
}
