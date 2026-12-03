import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { HizliIslem } from "@/components/panel/hizli-islem";
import { BosDurum } from "@/components/liste/bos-durum";
import { DurumRozeti } from "@/components/liste/durum-rozeti";
import { ListeKarti } from "@/components/liste/liste-karti";
import { UyariMesaji } from "@/components/liste/uyari-mesaji";
import { Sekmeler } from "@/components/liste/sekmeler";
import { SecimKutusu, TopluSecim } from "@/components/liste/toplu-secim";
import { Zaman } from "@/components/liste/zaman";
import { aramaTemizle, tekDeger } from "@/lib/arama";
import { tarih } from "@/lib/bicim";
import { UYARI_KONULARI, uyariTuruAdi, uyariTuruBilinir } from "@/lib/etiketler";
import { rolGerekli } from "@/lib/oturum";
import { uyariBaglantilari } from "@/lib/uyari-baglantilari";
import { tumSatirlar } from "@/lib/supabase/sayfali";
import { sunucuIstemcisi } from "@/lib/supabase/server";
import { uyariGoruldu, uyarilarGoruldu } from "./actions";
import { TOPLU_SINIR } from "./toplu-sinir";

export const metadata = { title: "Uyarılar" };

type Uyari = {
  id: number;
  tur: string;
  mesaj: string;
  olusturma_zamani: string;
  goruldu: boolean;
  gorulme_zamani: string | null;
  // Sistem kapattıysa nedeni (ör. "Ay kilitlendi"); elle görüldü yapılanda boş
  kapanis_nedeni: string | null;
  calisan: { id: number; sicil_no: string; ad: string; soyad: string } | null;
  okuyucu: { kod: string } | null;
  goren: { ad_soyad: string } | null;
};

// İK'nın incelemesi gereken şüpheler üstte, belirgin gösterilir; kalanı bilgi amaçlıdır.
// Gruplama yalnızca ekrandadır (uyarı türüne göre); veritabanında böyle bir alan yoktur.
const KARAR_GEREKLI = new Set(["ariza_suphesi", "gecici_kart_cakisma"]);
const incelemeBekliyor = (u: { tur: string }) => KARAR_GEREKLI.has(u.tur);

const TARIH = /^\d{4}-\d{2}-\d{2}$/;

// Sistem en fazla uyarı ya da şüphe üretir; çalışan aleyhine kararı İK verir.
export default async function UyarilarSayfasi({ searchParams }: PageProps<"/uyarilar">) {
  const kullanici = await rolGerekli(["ik", "yonetici", "isg", "amir"]);
  const ik = kullanici.rol === "ik";
  // Amir bu sayfada yalnızca ekibinin plansız çalışmalarını görür (RLS); İK incelemesi ve tür dağılımı ona gösterilmez
  const amir = kullanici.rol === "amir";
  // Çalışan ayrıntısı sayfasını İSG uzmanı açamaz; ona ad bağlantı olarak verilmez
  const calisanSayfasi = kullanici.rol !== "isg";

  const parametre = await searchParams;
  const gorulenler = tekDeger(parametre.goster) === "goruldu";
  const tur = tekDeger(parametre.tur);
  const gecerliTur = uyariTuruBilinir(tur) ? tur : "";
  const bas = TARIH.test(tekDeger(parametre.bas)) ? tekDeger(parametre.bas) : "";
  const bit = TARIH.test(tekDeger(parametre.bit)) ? tekDeger(parametre.bit) : "";
  const araMetni = tekDeger(parametre.ara).slice(0, 100);
  const kelimeler = aramaTemizle(araMetni).map((k) => k.toLocaleLowerCase("tr"));
  const suzgecVar = Boolean(gecerliTur || bas || bit || kelimeler.length);

  const supabase = await sunucuIstemcisi();
  const [tumUyarilar, yeniSayisi, gorulenSayisi] = await Promise.all([
    tumSatirlar<Uyari>((ilk, son) => {
      let q = supabase
        .from("uyari")
        .select(
          "id, tur, mesaj, olusturma_zamani, goruldu, gorulme_zamani, kapanis_nedeni, " +
            "calisan:calisan_id(id, sicil_no, ad, soyad), okuyucu:okuyucu_id(kod), goren:kullanici!goren_id(ad_soyad)",
        )
        .eq("goruldu", gorulenler)
        .order(gorulenler ? "gorulme_zamani" : "olusturma_zamani", { ascending: false })
        .order("id")
        .range(ilk, son);
      if (gecerliTur) q = q.eq("tur", gecerliTur);
      // Tarih süzgeci uyarının kayıt zamanına uygulanır (Türkiye saatiyle gün başı / sonu)
      if (bas) q = q.gte("olusturma_zamani", `${bas}T00:00:00+03:00`);
      if (bit) q = q.lt("olusturma_zamani", new Date(Date.parse(`${bit}T00:00:00+03:00`) + 86_400_000).toISOString());
      return q;
    }),
    supabase.from("uyari").select("id", { count: "exact", head: true }).eq("goruldu", false),
    supabase.from("uyari").select("id", { count: "exact", head: true }).eq("goruldu", true),
  ]);

  // Ad / sicil araması ekranda yapılır: ilgili kişinin adı, sicili, okuyucu kodu ve mesaj metni.
  const uyarilar = kelimeler.length
    ? tumUyarilar.filter((u) => {
        const metin = [u.calisan?.ad, u.calisan?.soyad, u.calisan?.sicil_no, u.okuyucu?.kod, u.mesaj]
          .filter(Boolean)
          .join(" ")
          .toLocaleLowerCase("tr");
        return kelimeler.every((k) => metin.includes(k));
      })
    : tumUyarilar;

  const kararGerekli = uyarilar.filter(incelemeBekliyor);
  const bilgi = uyarilar.filter((u) => !incelemeBekliyor(u));

  // Sekme ve süzgeç bağlantıları için adres
  const adres = (degisen: Record<string, string>) => {
    const p = new URLSearchParams();
    const tum = { goster: gorulenler ? "goruldu" : "", tur: gecerliTur, bas, bit, ara: araMetni, ...degisen };
    for (const [ad, deger] of Object.entries(tum)) if (deger) p.set(ad, deger);
    const sorgu = p.toString();
    return sorgu ? `/uyarilar?${sorgu}` : "/uyarilar";
  };

  // Türlere göre dağılım (açılır özet): konu başına, yalnızca uyarısı olan türler
  const turSayisi = new Map<string, number>();
  for (const u of uyarilar) turSayisi.set(u.tur, (turSayisi.get(u.tur) ?? 0) + 1);
  const konusuOlanlar = new Set(UYARI_KONULARI.flatMap((k) => k.turler));
  const ozet = [...UYARI_KONULARI, { ad: "Diğer", turler: [...turSayisi.keys()].filter((t) => !konusuOlanlar.has(t)) }]
    .map((k) => ({
      ad: k.ad,
      turler: k.turler
        .map((t) => ({ tur: t, sayi: turSayisi.get(t) ?? 0 }))
        .filter((t) => t.sayi > 0)
        .sort((a, b) => b.sayi - a.sayi),
    }))
    .filter((k) => k.turler.length > 0);

  const secilebilir = ik && !gorulenler;

  // Ekranda süzgeç alanı yoktur; süzgeç yalnızca adresten gelir (ana sayfa kartları, gün özeti listesi,
  // türlere göre dağılım). Adreste süzgeç varsa ne gösterildiği tek satırla yazılır.
  const tarihMetni =
    bas && bit ? (bas === bit ? `${tarih(bas)} günü kaydedilenler` : `${tarih(bas)} – ${tarih(bit)} arasında kaydedilenler`)
      : bas ? `${tarih(bas)} ve sonrasında kaydedilenler`
        : bit ? `${tarih(bit)} ve öncesinde kaydedilenler` : "";
  const suzgecMetni = [
    gecerliTur ? uyariTuruAdi(gecerliTur) : "",
    tarihMetni,
    kelimeler.length ? `“${araMetni.trim()}” aramasına uyanlar` : "",
  ].filter(Boolean).join(", ");

  const kart = (u: Uyari) => {
    const karar = incelemeBekliyor(u);
    const turAdi = uyariTuruAdi(u.tur);
    const kisiAdi = u.calisan ? `${u.calisan.ad} ${u.calisan.soyad}` : u.okuyucu ? `Okuyucu ${u.okuyucu.kod}` : "";
    return (
      <ListeKarti
        key={u.id}
        vurgu={karar ? "karar" : "bilgi"}
        yeni={!u.goruldu}
        soluk={u.goruldu}
        baslik={turAdi}
        zaman={<Zaman deger={u.olusturma_zamani} etiket="Kayıt" />}
        secim={secilebilir ? <SecimKutusu id={u.id} etiket={`Seç: ${turAdi}${kisiAdi ? `, ${kisiAdi}` : ""}`} /> : undefined}
        kisi={
          u.calisan ? (
            calisanSayfasi ? (
              <Link href={`/calisanlar/${u.calisan.id}`} className="font-medium underline-offset-4 hover:underline">
                {u.calisan.ad} {u.calisan.soyad}
                <span className="ml-1.5 font-mono text-xs text-muted-foreground">{u.calisan.sicil_no}</span>
              </Link>
            ) : (
              <span className="font-medium">
                {u.calisan.ad} {u.calisan.soyad}
                <span className="ml-1.5 font-mono text-xs text-muted-foreground">{u.calisan.sicil_no}</span>
              </span>
            )
          ) : u.okuyucu ? (
            <span>
              Okuyucu <span className="font-mono font-medium">{u.okuyucu.kod}</span>
            </span>
          ) : undefined
        }
        alt={
          u.goruldu ? (
            <span className="flex flex-wrap items-center gap-2">
              <DurumRozeti ton="notr">Görüldü</DurumRozeti>
              {/* Ay kilidinde sistem kapattıysa neden yazılır; gören, ayı kilitleyen İK'dır */}
              {u.kapanis_nedeni && <DurumRozeti ton="notr">{u.kapanis_nedeni}</DurumRozeti>}
              {u.kapanis_nedeni ? `Kilitleyen: ${u.goren?.ad_soyad ?? "—"}` : (u.goren?.ad_soyad ?? "—")} ·{" "}
              <Zaman deger={u.gorulme_zamani} />
            </span>
          ) : undefined
        }
        eylemler={
          <>
            {/* İlgili kayda giden düğmeler: yalnızca var olan sayfalar ve onları açabilen roller */}
            {uyariBaglantilari(u, kullanici.rol).map((b) => (
              <Link key={b.adres} href={b.adres} className={buttonVariants({ variant: "ghost", size: "sm" })}>
                {b.etiket}
              </Link>
            ))}
            {ik && !u.goruldu && <HizliIslem dugme="Görüldü olarak işaretle" islem={uyariGoruldu} gizli={{ uyari_id: u.id }} />}
          </>
        }
      >
        <UyariMesaji mesaj={u.mesaj} />
      </ListeKarti>
    );
  };

  const liste = amir ? (
    // Amirin listesi tek türdür: bölüm başlıkları olmadan doğrudan kartlar
    <div className="flex flex-col gap-3">{uyarilar.map(kart)}</div>
  ) : (
    <div className="flex flex-col gap-6">
      {kararGerekli.length > 0 && (
        <section aria-labelledby="karar-baslik" className="flex flex-col gap-3">
          <div className="flex flex-col gap-0.5">
            <h2 id="karar-baslik" className="flex items-center gap-2 text-lg font-semibold">
              İK incelemesi bekleyenler
              <DurumRozeti ton="dikkat">{kararGerekli.length}</DurumRozeti>
            </h2>
            <p className="text-sm text-muted-foreground">
              Okuyucu arızası ve geçici kart çakışması kayıtları.
            </p>
          </div>
          {kararGerekli.map(kart)}
        </section>
      )}
      {bilgi.length > 0 && (
        <section aria-labelledby="bilgi-baslik" className="flex flex-col gap-3">
          <h2 id="bilgi-baslik" className="flex items-center gap-2 text-lg font-semibold">
            Bilgilendirme
            <DurumRozeti ton="notr">{bilgi.length}</DurumRozeti>
          </h2>
          {bilgi.map(kart)}
        </section>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        {/* Amir bu sayfada yalnızca ekibinin plansız çalışmalarını görür; başlık ve açıklama ona göre */}
        <h1 className="text-2xl font-semibold">{amir ? "Plansız çalışmalar" : "Uyarılar"}</h1>
        <p className="text-sm text-muted-foreground">
          {amir
            ? "Ekibinizden planı olmayan bir günde çalışanlar. Çalışma sizin bilginizle olduysa geriye dönük plan veya fazla mesai talebi girin."
            : "Sistem tarafından oluşturulan uyarılar. Çalışan aleyhine kararlar yalnızca İK tarafından verilir."}
        </p>
        {suzgecVar && (
          <p className="text-sm">
            {suzgecMetni} gösteriliyor ·{" "}
            <Link href={adres({ tur: "", bas: "", bit: "", ara: "" })} scroll={false} className="font-medium underline-offset-4 hover:underline">
              Tümünü göster
            </Link>
          </p>
        )}
      </div>

      <Sekmeler
        etiket="Uyarı listesi"
        sekmeler={[
          { ad: "Yeni", adres: adres({ goster: "" }), sayi: yeniSayisi.count ?? undefined, aktif: !gorulenler },
          { ad: "Görülenler", adres: adres({ goster: "goruldu" }), sayi: gorulenSayisi.count ?? undefined, aktif: gorulenler },
        ]}
      />


      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {amir
            ? `${uyarilar.length} plansız çalışma`
            : `${uyarilar.length} uyarı · ${kararGerekli.length} İK incelemesi bekliyor · ${bilgi.length} bilgilendirme`}
        </p>
        {!amir && ozet.length > 1 && (
          <details className="group w-full rounded-xl border bg-card/60 open:p-3 sm:w-auto sm:open:w-full">
            <summary className="cursor-pointer list-none rounded-xl px-3 py-1.5 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring group-open:mb-2 group-open:px-0 group-open:py-0">
              Türlere göre dağılım
            </summary>
            <dl className="flex flex-col gap-2">
              {ozet.map((k) => (
                <div key={k.ad} className="flex flex-col gap-1.5 sm:flex-row sm:items-baseline sm:gap-3">
                  <dt className="w-36 shrink-0 text-sm font-medium">{k.ad}</dt>
                  <dd className="flex flex-wrap gap-1.5">
                    {k.turler.map((t) =>
                      // Tanınmayan türe göre süzülemez: bağlantı değil, yalnızca sayı
                      uyariTuruBilinir(t.tur) ? (
                        <Link
                          key={t.tur}
                          href={adres({ tur: t.tur })}
                          scroll={false}
                          className="inline-flex items-center gap-2 rounded-lg border bg-secondary/60 px-2.5 py-1 text-[0.8125rem] outline-none transition-colors hover:border-ring/50 hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {uyariTuruAdi(t.tur)}
                          <span className="font-semibold tabular-nums text-vurgu">{t.sayi}</span>
                        </Link>
                      ) : (
                        <span key={t.tur} className="inline-flex items-center gap-2 rounded-lg border bg-secondary/60 px-2.5 py-1 text-[0.8125rem]">
                          {uyariTuruAdi(t.tur)}
                          <span className="font-semibold tabular-nums text-vurgu">{t.sayi}</span>
                        </span>
                      ),
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </details>
        )}
      </div>

      {uyarilar.length === 0 ? (
        <BosDurum
          aciklama={
            suzgecVar
              ? "Bu süzgece uygun kayıt bulunmuyor."
              : gorulenler
                ? "Kayıt bulunmuyor."
                : "Kayıt bulunmuyor."
          }
        />
      ) : secilebilir ? (
        // "Tümünü seç" yalnızca bilgi uyarılarını seçer: karar gerekli uyarı yanlışlıkla topluca kapatılmasın,
        // İK isterse onu tek tek seçer. Sunucu bir seferde en fazla TOPLU_SINIR uyarı işler.
        <TopluSecim
          idler={uyarilar.map((u) => u.id)}
          hepsiIdler={bilgi.slice(0, TOPLU_SINIR).map((u) => u.id)}
          hepsiEtiketi={bilgi.length > TOPLU_SINIR ? `İlk ${TOPLU_SINIR} bilgi uyarısını seç` : "Bilgi uyarılarının tümünü seç"}
          alanAdi="uyari_id"
          dugme="Seçilenleri görüldü olarak işaretle"
          islem={uyarilarGoruldu}
        >
          {liste}
        </TopluSecim>
      ) : (
        liste
      )}
    </div>
  );
}
