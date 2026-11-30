import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { GrafikKarti, ParcaliCubuk, type Dilim } from "@/components/panel/grafik";
import { OzetIzgarasi, OzetKarti } from "@/components/panel/ozet-karti";
import { gunAdi, sureMetni, tarih } from "@/lib/bicim";
import { gunSec, gunuOzetle, type DuzeltmeSatiri, type GunSatiri } from "@/lib/gunun-ozeti";
import { tumSatirlar } from "@/lib/supabase/sayfali";
import type { sunucuIstemcisi } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

type Istemci = Awaited<ReturnType<typeof sunucuIstemcisi>>;
type SayimYaniti = { count: number | null; error: { message: string } | null };
type GeceIsiSatiri = { islenen_gun: string; baslangic: string; bitis: string | null };

const SAYIM = { count: "exact", head: true } as const;

async function say(sorgu: PromiseLike<SayimYaniti>, ne: string): Promise<number> {
  const { count, error } = await sorgu;
  if (error) throw new Error(`${ne} sayılamadı: ${error.message}`);
  return count ?? 0;
}

// İK ve yönetici ana sayfası: gece işinin başarılı işlediği bir günün özeti.
// Varsayılan gün, başarılı işlenen son hafta içi gündür; oklarla yalnızca işlenmiş günlere geçilir.
// Seçilen gün adreste durur (?gun=2026-11-27). Sayfa yalnızca okur.
export async function GununOzeti({ supabase, istenenGun, bugunTarih }: { supabase: Istemci; istenenGun: string | undefined; bugunTarih: string }) {
  // Başarılı gece işleri: hangi günler seçilebilir, uyarılar hangi saatlerde oluştu
  const calismalar = await tumSatirlar<GeceIsiSatiri>((bas, son) =>
    supabase.from("gece_isi").select("islenen_gun, baslangic, bitis").eq("durum", "basarili").order("id").range(bas, son),
  );
  const islenenGunler = calismalar.map((c) => c.islenen_gun);
  const secim = gunSec(islenenGunler, istenenGun, bugunTarih);
  if (!secim) return null; // hiç işlenmiş gün yok: sayfadaki "Gece işlemi henüz çalıştırılmadı" uyarısı görünür
  const { gun } = secim;
  const gununCalismalari = calismalar.filter((c) => c.islenen_gun === gun && c.bitis);

  const [aktif, pasif, gunler, sorular, duzeltmeler, bekleyenFm, uyariSayilari] = await Promise.all([
    say(supabase.from("calisan").select("id", SAYIM).eq("aktif", true), "Çalışanlar"),
    say(supabase.from("calisan").select("id", SAYIM).eq("aktif", false), "Çalışanlar"),
    tumSatirlar<GunSatiri>((bas, son) =>
      supabase
        .from("gun_kaydi")
        .select("id, durum, vardiya_id, gec_kalma_dk, erken_cikis_dk, fazla_mesai_dk")
        .eq("is_gunu", gun)
        .order("id")
        .range(bas, son),
    ),
    // O gün için açılan bütün sorular (durumu ne olursa olsun); Sorular ekranı da güne göre süzer
    tumSatirlar<{ gun_kaydi_id: number }>((bas, son) =>
      supabase
        .from("amir_sorusu")
        .select("gun_kaydi_id, gun:gun_kaydi_id!inner(is_gunu)")
        .eq("gun.is_gunu", gun)
        .order("id")
        .range(bas, son),
    ),
    tumSatirlar<DuzeltmeSatiri>((bas, son) =>
      supabase.from("duzeltme").select("gun_kaydi_id, kaynak, kanit_kaydi_id").eq("is_gunu", gun).order("id").range(bas, son),
    ),
    // Onaysız fazla mesai havuzunda İK kararı bekleyen süre (onaylı süre gun_kaydi'nda)
    tumSatirlar<{ dakika: number }>((bas, son) =>
      supabase
        .from("fazla_mesai_inceleme")
        .select("dakika")
        .eq("is_gunu", gun)
        .eq("durum", "inceleme_bekliyor")
        .order("id")
        .range(bas, son),
    ),
    // uyari tablosunda gün sütunu yok: o günü işleyen gece işinin çalıştığı saatlerde oluşan uyarılar sayılır
    Promise.all(
      gununCalismalari.map((c) =>
        say(
          supabase.from("uyari").select("id", SAYIM).gte("olusturma_zamani", c.baslangic).lte("olusturma_zamani", c.bitis!),
          "Uyarılar",
        ),
      ),
    ),
  ]);

  const o = gunuOzetle(gunler, sorular.map((s) => s.gun_kaydi_id), duzeltmeler);
  const bekleyenFmDk = bekleyenFm.reduce((t, f) => t + f.dakika, 0);
  const uyari = uyariSayilari.reduce((t, x) => t + x, 0);
  const ay = gun.slice(0, 7);
  // Başlık yalnızca varsayılan günde "Son işlenen gün" der; oklarla geçilen günde "İşlenen gün"
  const varsayilanMi = gun === gunSec(islenenGunler, undefined, bugunTarih)?.gun;

  const dilimler: Dilim[] = [
    { etiket: "Kendiliğinden doğru", deger: o.gruplar.dogru, renk: "var(--iyi)" },
    { etiket: "Kanıtla düzeltildi", deger: o.gruplar.kanitla, renk: "var(--grafik-sistem)" },
    { etiket: "Amire soruldu", deger: o.gruplar.soruldu, renk: "var(--grafik-amir)", href: `/sorular?durum=tumu&bas=${gun}&bit=${gun}` },
    { etiket: "İzinli / raporlu", deger: o.gruplar.izinli, renk: "color-mix(in srgb, var(--muted-foreground) 45%, transparent)" },
  ];
  // Tatil, plansız gelinen gün gibi kayıtlar yalnızca varsa gösterilir; böylece dilimlerin toplamı gün kaydı sayısıdır
  if (o.gruplar.diger > 0) {
    dilimler.push({ etiket: "Diğer (tatil, plansız gün vb.)", deger: o.gruplar.diger, renk: "color-mix(in srgb, var(--muted-foreground) 20%, transparent)", desenli: true });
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

      <OzetIzgarasi>
        <OzetKarti baslik="Aktif çalışan" deger={aktif} aciklama={`${pasif} pasif · ${aktif + pasif} toplam`} href="/calisanlar" />
        <OzetKarti baslik="Kaydı doğru" deger={o.gruplar.dogru} aciklama="Düzeltme gerekmedi" href="/calisanlar" ton="iyi" />
        <OzetKarti baslik="Kanıtla düzeltildi" deger={o.gruplar.kanitla} aciklama="Kapı, yemekhane ya da servis kaydıyla" href="/calisanlar" />
        <OzetKarti
          baslik="Amire soruldu"
          deger={o.gruplar.soruldu}
          aciklama={o.gruplar.soruldu ? "Kanıt bulunamayan kayıtlar" : "Soru açılmadı"}
          href={`/sorular?durum=tumu&bas=${gun}&bit=${gun}`}
          ton={o.gruplar.soruldu ? "dikkat" : "notr"}
        />
        <OzetKarti
          baslik="Geç kalan"
          deger={o.gecKalanKisi}
          aciklama={o.gecKalanKisi ? `Toplam ${sureMetni(o.gecKalmaDk)}` : "Geç kalan yok"}
          href={`/departmanlar?ay=${ay}`}
        />
        <OzetKarti
          baslik="Fazla mesai"
          deger={sureMetni(o.fazlaMesaiDk + bekleyenFmDk)}
          aciklama={bekleyenFmDk ? `${sureMetni(bekleyenFmDk)} İK onayı bekliyor` : "Onaylı"}
          href="/fazla-mesai"
        />
        <OzetKarti
          baslik="Eksik çalışma"
          deger={sureMetni(o.gecKalmaDk + o.erkenCikisDk)}
          aciklama={`Geç giriş ${sureMetni(o.gecKalmaDk)} · erken çıkış ${sureMetni(o.erkenCikisDk)}`}
          href={`/departmanlar?ay=${ay}`}
        />
        <OzetKarti
          baslik="O gece oluşan uyarı"
          deger={uyari}
          aciklama="Başka günlere ait uyarılar da olabilir"
          href="/uyarilar"
          ton={uyari ? "dikkat" : "notr"}
        />
      </OzetIzgarasi>

      <GrafikKarti baslik="O günün kayıtları" aciklama={`${tarih(gun)} ${gunAdi(gun)} için oluşturulan gün kayıtları. Her kayıt tek bir grupta sayılır.`}>
        {o.toplamKayit === 0 ? (
          <p className="text-sm text-muted-foreground">Bu gün için gün kaydı bulunmuyor.</p>
        ) : (
          <ParcaliCubuk birim="gün kaydı" dilimler={dilimler} />
        )}
      </GrafikKarti>
    </section>
  );
}
