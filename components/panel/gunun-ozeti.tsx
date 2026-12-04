import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { GrafikKarti, ParcaliCubuk, type Dilim } from "@/components/panel/grafik";
import { KartListesi, type KartListesiSatiri } from "@/components/panel/kart-listesi";
import { OzetIzgarasi, OzetKarti } from "@/components/panel/ozet-karti";
import { gunAdi, saat, sureMetni, tarih, yerelGun } from "@/lib/bicim";
import { SORU_DURUMU, SORU_TURU, uyariTuruAdi } from "@/lib/etiketler";
import {
  gunSec,
  gunuOzetle,
  listeKoduMu,
  type BekleyenFmSatiri,
  type DuzeltmeSatiri,
  type GunSatiri,
  type Kisi,
  type ListeKodu,
  type SoruSatiri,
} from "@/lib/gunun-ozeti";
import { tumSatirlar } from "@/lib/supabase/sayfali";
import type { sunucuIstemcisi } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

type Istemci = Awaited<ReturnType<typeof sunucuIstemcisi>>;
type SayimYaniti = { count: number | null; error: { message: string } | null };
type GeceIsiSatiri = { islenen_gun: string; baslangic: string; bitis: string | null };
type UyariSatiri = {
  id: number;
  tur: string;
  mesaj: string;
  goruldu: boolean;
  olusturma_zamani: string;
  calisan: { id: number; ad: string; soyad: string; sicil_no: string } | null;
};

const SAYIM = { count: "exact", head: true } as const;
const KANIT_KAYNAGI: Record<string, string> = { kapi: "Kapı", yemekhane: "Yemekhane", servis: "Servis" };
const DUZELTILEN_ALAN: Record<string, string> = { giris_zamani: "giriş", cikis_zamani: "çıkış" };

async function say(sorgu: PromiseLike<SayimYaniti>, ne: string): Promise<number> {
  const { count, error } = await sorgu;
  if (error) throw new Error(`${ne} sayılamadı: ${error.message}`);
  return count ?? 0;
}

const adSoyad = (k: Kisi) => (k ? `${k.ad} ${k.soyad}` : "—");
// Listeler çalışan adına göre sıralanır
const adaGore = (a: GunSatiri, b: GunSatiri) => adSoyad(a.calisan ?? null).localeCompare(adSoyad(b.calisan ?? null), "tr");

// İK ve yönetici ana sayfası: gece işinin başarılı işlediği bir günün özeti.
// Varsayılan gün, başarılı işlenen son hafta içi gündür; oklarla yalnızca işlenmiş günlere geçilir.
// Seçilen gün adreste durur (?gun=2026-11-27). Kart tıklanınca kartların altında o güne ait liste
// açılır (?liste=gec); tekrar tıklanınca kapanır. Sayfa yalnızca okur.
export async function GununOzeti({
  supabase,
  istenenGun,
  istenenListe,
  bugunTarih,
}: {
  supabase: Istemci;
  istenenGun: string | undefined;
  istenenListe: string | undefined;
  bugunTarih: string;
}) {
  // Başarılı gece işleri: hangi günler seçilebilir, uyarılar hangi saatlerde oluştu
  const calismalar = await tumSatirlar<GeceIsiSatiri>((bas, son) =>
    supabase.from("gece_isi").select("islenen_gun, baslangic, bitis").eq("durum", "basarili").order("id").range(bas, son),
  );
  const islenenGunler = calismalar.map((c) => c.islenen_gun);
  const secim = gunSec(islenenGunler, istenenGun, bugunTarih);
  if (!secim) return null; // hiç işlenmiş gün yok: sayfadaki "Gece işlemi henüz çalıştırılmadı" uyarısı görünür
  const { gun } = secim;
  const liste: ListeKodu | null = istenenListe && listeKoduMu(istenenListe) ? istenenListe : null;
  const gununCalismalari = calismalar.filter((c) => c.islenen_gun === gun && c.bitis);

  const [aktif, pasif, gunler, sorular, duzeltmeler, bekleyenFm, uyariParcalari] = await Promise.all([
    say(supabase.from("calisan").select("id", SAYIM).eq("aktif", true), "Çalışanlar"),
    say(supabase.from("calisan").select("id", SAYIM).eq("aktif", false), "Çalışanlar"),
    tumSatirlar<GunSatiri>((bas, son) =>
      supabase
        .from("gun_kaydi")
        .select(
          "id, durum, vardiya_id, giris_zamani, cikis_zamani, gec_kalma_dk, erken_cikis_dk, fazla_mesai_dk, " +
            "calisan:calisan_id(id, ad, soyad, sicil_no, departman:departman_id(ad))",
        )
        .eq("is_gunu", gun)
        .order("id")
        .range(bas, son),
    ),
    // O gün için açılan bütün sorular (durumu ne olursa olsun); Sorular ekranı da güne göre süzer
    tumSatirlar<SoruSatiri>((bas, son) =>
      supabase
        .from("amir_sorusu")
        .select("gun_kaydi_id, soru_turu, durum, gun:gun_kaydi_id!inner(is_gunu)")
        .eq("gun.is_gunu", gun)
        .order("id")
        .range(bas, son),
    ),
    tumSatirlar<DuzeltmeSatiri>((bas, son) =>
      supabase
        .from("duzeltme")
        .select("gun_kaydi_id, kaynak, kanit_kaydi_id, alan, kanit:kanit_kaydi_id(kaynak, okutma_zamani)")
        .eq("is_gunu", gun)
        .order("id")
        .range(bas, son),
    ),
    // Onaysız fazla mesai havuzunda İK kararı bekleyen süre (onaylı süre gun_kaydi'nda)
    tumSatirlar<BekleyenFmSatiri>((bas, son) =>
      supabase
        .from("fazla_mesai_inceleme")
        .select("gun_kaydi_id, dakika")
        .eq("is_gunu", gun)
        .eq("durum", "inceleme_bekliyor")
        .order("id")
        .range(bas, son),
    ),
    // uyari tablosunda gün sütunu yok: o günü işleyen gece işinin çalıştığı saatlerde oluşan uyarılar
    Promise.all(
      gununCalismalari.map((c) =>
        tumSatirlar<UyariSatiri>((bas, son) =>
          supabase
            .from("uyari")
            .select("id, tur, mesaj, goruldu, olusturma_zamani, calisan:calisan_id(id, ad, soyad, sicil_no)")
            .gte("olusturma_zamani", c.baslangic)
            .lte("olusturma_zamani", c.bitis!)
            .order("id")
            .range(bas, son),
        ),
      ),
    ),
  ]);

  const o = gunuOzetle([...gunler].sort(adaGore), sorular, duzeltmeler, bekleyenFm);
  // Aynı gün birden çok kez işlendiyse aynı uyarı iki pencereye düşmesin
  const uyarilar = [...new Map(uyariParcalari.flat().map((u) => [u.id, u])).values()];
  const ay = gun.slice(0, 7);
  // "Amir teyidi" kartı: teyit bekleyen + amir teyidiyle sonuçlanan gün kayıtları (açılan listenin satır sayısı)
  const amirTeyidi = o.gruplar.teyitBekliyor + o.gruplar.teyitSonuclandi;
  // Başlık yalnızca varsayılan günde "Son işlenen gün" der; oklarla geçilen günde "İşlenen gün"
  const varsayilanMi = gun === gunSec(islenenGunler, undefined, bugunTarih)?.gun;

  // Kart tıklanınca liste açılır; açıksa kapanır
  const gunAdresi = `/?gun=${gun}`;
  const listeAdresi = (k: ListeKodu) => (liste === k ? gunAdresi : `${gunAdresi}&liste=${k}`);
  const listeKarti = (k: ListeKodu) => ({ href: listeAdresi(k), secili: liste === k, kaydirma: false });

  const dilimler: Dilim[] = [
    { etiket: "Sorunsuz kayıt", deger: o.gruplar.dogru, renk: "var(--iyi)", href: listeAdresi("dogru"), kaydirma: false },
    { etiket: "Otomatik düzeltildi", deger: o.gruplar.kanitla, renk: "var(--grafik-sistem)", href: listeAdresi("kanitla"), kaydirma: false },
    // Bekleyen dilim, sayfadaki diğer "bekliyor" dilimleri gibi çizgili çizilir
    {
      etiket: "Teyit bekliyor",
      deger: o.gruplar.teyitBekliyor,
      renk: "color-mix(in srgb, var(--grafik-bekliyor) 25%, transparent)",
      desenli: true,
      href: listeAdresi("soruldu"),
      kaydirma: false,
    },
    { etiket: "Amir teyidiyle sonuçlandı", deger: o.gruplar.teyitSonuclandi, renk: "var(--grafik-amir)", href: listeAdresi("soruldu"), kaydirma: false },
    { etiket: "İzinli / raporlu", deger: o.gruplar.izinli, renk: "color-mix(in srgb, var(--muted-foreground) 45%, transparent)" },
  ];
  // Tatil ve plansız gelinen gün kayıtları yalnızca varsa gösterilir; böylece dilimlerin toplamı gün kaydı sayısıdır
  if (o.gruplar.diger > 0) {
    dilimler.push({ etiket: "Tatil ve plansız gün", deger: o.gruplar.diger, renk: "color-mix(in srgb, var(--muted-foreground) 20%, transparent)", desenli: true });
  }

  const ok = (hedef: string | null, metin: string, etiket: string) =>
    hedef ? (
      <Link href={`/?gun=${hedef}`} scroll={false} aria-label={`${etiket}: ${tarih(hedef)}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
        {metin}
      </Link>
    ) : (
      <span aria-disabled="true" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "pointer-events-none opacity-50")}>
        {metin}
      </span>
    );

  return (
    <section aria-labelledby="gun-ozeti-baslik" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="gun-ozeti-baslik" className="text-lg font-semibold">
            {varsayilanMi ? "Son işlenen gün" : "İşlenen gün"}: {tarih(gun)} {gunAdi(gun)}
          </h2>
          <Badge variant="outline" className="bg-iyi-zemin text-iyi">Gece işi başarılı</Badge>
        </div>
        <nav aria-label="İşlenen günler" className="flex flex-wrap items-center gap-2">
          {ok(secim.onceki, "← önceki gün", "Önceki gün")}
          {!varsayilanMi && (
            <Link href="/" scroll={false} className={buttonVariants({ variant: "ghost", size: "sm" })}>Son işlenen gün</Link>
          )}
          {ok(secim.sonraki, "sonraki gün →", "Sonraki gün")}
        </nav>
      </div>

      <OzetIzgarasi ikiSutun>
        <OzetKarti sabitDuzen baslik="Aktif çalışan" deger={aktif} aciklama={`${pasif} pasif · ${aktif + pasif} toplam`} href="/calisanlar" />
        <OzetKarti sabitDuzen baslik="Sorunsuz kayıt" deger={o.gruplar.dogru} aciklama="Düzeltme gerekmedi" ton="iyi" {...listeKarti("dogru")} />
        <OzetKarti sabitDuzen baslik="Otomatik düzeltildi" deger={o.gruplar.kanitla} aciklama="Kapı, yemekhane ya da servis kaydıyla" {...listeKarti("kanitla")} />
        <OzetKarti
          sabitDuzen
          baslik="Amir teyidi"
          deger={amirTeyidi}
          aciklama={amirTeyidi ? `${o.gruplar.teyitBekliyor} bekliyor · ${o.gruplar.teyitSonuclandi} sonuçlandı` : "Soru açılmadı"}
          ton={o.gruplar.teyitBekliyor ? "dikkat" : "notr"}
          {...listeKarti("soruldu")}
        />
        <OzetKarti
          sabitDuzen
          baslik="Geç kalan"
          deger={o.gecKalanKisi}
          aciklama={o.gecKalanKisi ? `Toplam ${sureMetni(o.gecKalmaDk)}` : "Geç kalan yok"}
          {...listeKarti("gec")}
        />
        <OzetKarti
          sabitDuzen
          baslik="Fazla mesai"
          deger={sureMetni(o.onayliFmDk + o.bekleyenFmDk)}
          aciklama={o.bekleyenFmDk ? `${sureMetni(o.bekleyenFmDk)} İK onayı bekliyor` : "Onaylı"}
          {...listeKarti("fm")}
        />
        <OzetKarti
          sabitDuzen
          baslik="Eksik çalışma"
          deger={sureMetni(o.gecKalmaDk + o.erkenCikisDk)}
          aciklama={`Geç giriş ${sureMetni(o.gecKalmaDk)} · erken çıkış ${sureMetni(o.erkenCikisDk)}`}
          {...listeKarti("eksik")}
        />
        <OzetKarti
          sabitDuzen
          baslik="Yeni uyarı"
          deger={uyarilar.length}
          aciklama="O gece oluşan; başka günlere ait olabilir"
          ton={uyarilar.length ? "dikkat" : "notr"}
          {...listeKarti("uyari")}
        />
      </OzetIzgarasi>

      {liste && <GunListesi liste={liste} gun={gun} ay={ay} o={o} uyarilar={uyarilar} kapatAdres={gunAdresi} />}

      {/* Tarih yalnızca bölümün üst başlığında yazılır; burada tekrar edilmez */}
      <GrafikKarti
        baslik="Kayıtların durumu"
        aciklama={`${o.toplamKayit.toLocaleString("tr-TR")} gün kaydı · her kayıt tek bir grupta sayılır`}
      >
        {o.toplamKayit === 0 ? (
          <p className="text-sm text-muted-foreground">Bu gün için gün kaydı bulunmuyor.</p>
        ) : (
          <ParcaliCubuk dilimler={dilimler} />
        )}
      </GrafikKarti>
    </section>
  );
}

// ---------------------------------------------------------------------
// Kartın altında açılan liste. Satır sayısı kartın sayısıyla aynıdır (lib/gunun-ozeti.ts).
// ---------------------------------------------------------------------
function GunListesi({
  liste,
  gun,
  ay,
  o,
  uyarilar,
  kapatAdres,
}: {
  liste: ListeKodu;
  gun: string;
  ay: string;
  o: ReturnType<typeof gunuOzetle>;
  uyarilar: UyariSatiri[];
  kapatAdres: string;
}) {
  const ortak = { id: "gun-listesi", kapatAdres };
  const kisiHucreleri = (k: Kisi) => [adSoyad(k), <span key="s" className="font-mono text-xs">{k?.sicil_no ?? "—"}</span>, k?.departman?.ad ?? "—"];
  const calisanAdresi = (k: Kisi) => (k ? `/calisanlar/${k.id}?ay=${ay}` : "/calisanlar");
  const KISI = ["Çalışan", "Sicil", "Departman"];
  const gunSatiri = (g: GunSatiri, ek: ReactNode[]): KartListesiSatiri => ({
    anahtar: g.id,
    href: calisanAdresi(g.calisan ?? null),
    hucreler: [...kisiHucreleri(g.calisan ?? null), ...ek],
  });

  switch (liste) {
    case "dogru":
      return (
        <KartListesi
          {...ortak}
          baslik="Sorunsuz kayıt"
          aciklama="Planlı, giriş ve çıkışı tam; düzeltme gerekmedi."
          sutunlar={[...KISI, "Giriş", "Çıkış"]}
          satirlar={o.listeler.dogru.map((g) => gunSatiri(g, [saat(g.giris_zamani), saat(g.cikis_zamani)]))}
        />
      );
    case "kanitla":
      return (
        <KartListesi
          {...ortak}
          baslik="Otomatik düzeltildi"
          aciklama="Gece işi eksik okutmayı kapı, yemekhane ya da servis kaydıyla tamamladı."
          sutunlar={[...KISI, "Kanıt"]}
          satirlar={o.listeler.kanitla.map(({ gun: g, kanitlar }) =>
            gunSatiri(g, [
              <span key="k" className="flex flex-col">
                {kanitlar.map((d, i) => (
                  <span key={i}>
                    {d.kanit ? `${KANIT_KAYNAGI[d.kanit.kaynak] ?? d.kanit.kaynak} kaydı, ${saat(d.kanit.okutma_zamani)}` : "Kanıt kaydı"}
                    {d.alan && DUZELTILEN_ALAN[d.alan] && <span className="text-muted-foreground"> ({DUZELTILEN_ALAN[d.alan]})</span>}
                  </span>
                ))}
              </span>,
            ]),
          )}
        />
      );
    case "soruldu":
      return (
        <KartListesi
          {...ortak}
          baslik="Amir teyidi"
          aciklama="Her satır bir gün kaydıdır; bir güne birden çok soru açılmış olabilir. Teyit bekleyenler üstte."
          sutunlar={[...KISI, "Durum", "Sorular"]}
          satirlar={[...o.listeler.soruldu].sort((a, b) => Number(b.bekliyor) - Number(a.bekliyor)).map(({ gun: g, sorular, bekliyor }) => ({
            ...gunSatiri(g, [
              bekliyor ? <span key="d" className="text-dikkat">Teyit bekliyor</span> : "Amir teyidiyle sonuçlandı",
              <span key="s" className="flex flex-col">
                {sorular.map((s, i) => (
                  <span key={i}>
                    {SORU_TURU[s.soru_turu ?? ""] ?? s.soru_turu}
                    <span className="text-muted-foreground"> · {SORU_DURUMU[s.durum ?? ""]?.ad ?? s.durum}</span>
                  </span>
                ))}
              </span>,
            ]),
            href: `/sorular?durum=tumu&ara=${encodeURIComponent(g.calisan?.sicil_no ?? "")}&bas=${gun}&bit=${gun}`,
          }))}
        />
      );
    case "gec":
      return (
        <KartListesi
          {...ortak}
          baslik="Geç kalan"
          sutunlar={[...KISI, "Giriş", "Geç kalma"]}
          satirlar={o.listeler.gec.map((g) => gunSatiri(g, [saat(g.giris_zamani), sureMetni(g.gec_kalma_dk ?? 0)]))}
          alt={<p className="text-sm text-muted-foreground">Toplam {sureMetni(o.gecKalmaDk)}</p>}
        />
      );
    case "eksik":
      return (
        <KartListesi
          {...ortak}
          baslik="Eksik çalışma"
          sutunlar={[...KISI, "Geç giriş", "Erken çıkış", "Toplam"]}
          satirlar={o.listeler.eksik.map((g) =>
            gunSatiri(g, [
              sureMetni(g.gec_kalma_dk ?? 0),
              sureMetni(g.erken_cikis_dk ?? 0),
              sureMetni((g.gec_kalma_dk ?? 0) + (g.erken_cikis_dk ?? 0)),
            ]),
          )}
          alt={<p className="text-sm text-muted-foreground">Toplam {sureMetni(o.gecKalmaDk + o.erkenCikisDk)}</p>}
        />
      );
    case "fm":
      return (
        <KartListesi
          {...ortak}
          baslik="Fazla mesai"
          aciklama="Satır, çalışanın onaysız fazla mesai kayıtlarını açar."
          sutunlar={[...KISI, "Onaylı", "İK onayı bekleyen"]}
          satirlar={o.listeler.fm.map(({ gun: g, onayliDk, bekleyenDk }) => ({
            ...gunSatiri(g, [onayliDk ? sureMetni(onayliDk) : "—", bekleyenDk ? sureMetni(bekleyenDk) : "—"]),
            href: `/fazla-mesai?sekme=havuz&ara=${encodeURIComponent(g.calisan?.sicil_no ?? "")}`,
          }))}
          alt={
            <p className="text-sm text-muted-foreground">
              Toplam {sureMetni(o.onayliFmDk + o.bekleyenFmDk)} (onaylı {sureMetni(o.onayliFmDk)} · İK onayı bekleyen {sureMetni(o.bekleyenFmDk)})
            </p>
          }
        />
      );
    case "uyari":
      return (
        <KartListesi
          {...ortak}
          baslik="Yeni uyarı"
          aciklama="O gece oluşan uyarılar (gece işinin bu günü işlediği sırada); başka günlere ait olabilir. Satır, uyarıyı Uyarılar ekranında açar."
          sutunlar={["Tür", "Kişi", "Mesaj"]}
          satirlar={uyarilar.map((u) => {
            const p = new URLSearchParams();
            if (u.goruldu) p.set("goster", "goruldu");
            p.set("tur", u.tur);
            if (u.calisan) p.set("ara", u.calisan.sicil_no);
            const g = yerelGun(u.olusturma_zamani);
            p.set("bas", g);
            p.set("bit", g);
            return {
              anahtar: u.id,
              href: `/uyarilar?${p}`,
              hucreler: [
                uyariTuruAdi(u.tur),
                u.calisan ? `${u.calisan.ad} ${u.calisan.soyad}` : "—",
                <span key="m" className="line-clamp-2 max-w-xl whitespace-normal">{u.mesaj}</span>,
              ],
            };
          })}
        />
      );
  }
}
