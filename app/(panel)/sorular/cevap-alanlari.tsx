"use client";

import { useState } from "react";
import { GunSaatAlanlari } from "@/components/panel/gun-saat-alanlari";
import { TarihSecici } from "@/components/panel/tarih-secici";
import { Textarea } from "@/components/ui/textarea";
import { SORU_CEVABI } from "@/lib/etiketler";
import { zorunluSaatler, type GunBilgisi, type GundekiSaatler } from "./zorunlu-saatler";

// Soru cevaplama penceresinin alanları. Saat alanları yalnızca "saat farklı" seçilince görünür;
// bu yüzden tarayıcıda çalışan küçük bir bileşen.
export function CevapAlanlari({
  soruTuru,
  gunde,
  girisVarsayilan,
  cikisVarsayilan,
  kayitliGiris,
  kayitliCikis,
  gunBilgisi,
}: {
  soruTuru: string;
  gunde: GundekiSaatler; // gün kaydında hangi saatler var; gün görünmüyorsa null
  girisVarsayilan: string;
  cikisVarsayilan: string;
  kayitliGiris: string | null; // "07:45": kayıtta zaten olan saat
  kayitliCikis: string | null;
  gunBilgisi: GunBilgisi | null; // sorunun günü ve planı; gün görünmüyorsa null
}) {
  const [cevap, setCevap] = useState("");
  // Günde kayıtlı olmayan saat zorunludur (T-41)
  const zorunlu = zorunluSaatler(soruTuru, gunde);

  return (
    <>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Cevap</legend>
        {Object.entries(SORU_CEVABI).map(([deger, ad]) => (
          <label key={deger} className="flex items-center gap-2 text-sm">
            <input type="radio" name="cevap" value={deger} required checked={cevap === deger} onChange={() => setCevap(deger)} />
            {ad}
          </label>
        ))}
      </fieldset>

      {cevap === "geldi_saat_farkli" && (
        <div className="flex flex-col gap-2">
          {gunBilgisi ? (
            <GunSaatAlanlari
              gun={gunBilgisi.gun}
              planliBaslangic={gunBilgisi.planliBaslangic}
              planliBitis={gunBilgisi.planliBitis}
              kayitliGiris={gunBilgisi.kayitliGiris}
              alanlar={[
                {
                  tur: "giris",
                  ad: "giris",
                  id: "giris",
                  varsayilan: girisVarsayilan,
                  zorunlu: zorunlu.giris,
                  etiket: <>Giriş{zorunlu.giris && <span className="text-destructive"> (zorunlu)</span>}{kayitliGiris && <span className="font-normal text-muted-foreground"> (kayıtlı {kayitliGiris})</span>}</>,
                },
                {
                  tur: "cikis",
                  ad: "cikis",
                  id: "cikis",
                  varsayilan: cikisVarsayilan,
                  zorunlu: zorunlu.cikis,
                  etiket: <>Çıkış{zorunlu.cikis && <span className="text-destructive"> (zorunlu)</span>}{kayitliCikis && <span className="font-normal text-muted-foreground"> (kayıtlı {kayitliCikis})</span>}</>,
                },
              ]}
            />
          ) : (
            // Gün görünmüyorsa (RLS) günü bilinmez: tarih ve saat birlikte sorulur
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="giris" className="text-sm font-medium">Giriş{zorunlu.giris && <span className="text-destructive"> (zorunlu)</span>}</label>
                <TarihSecici saatli id="giris" name="giris" defaultValue={girisVarsayilan} required={zorunlu.giris} />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="cikis" className="text-sm font-medium">Çıkış{zorunlu.cikis && <span className="text-destructive"> (zorunlu)</span>}</label>
                <TarihSecici saatli id="cikis" name="cikis" defaultValue={cikisVarsayilan} required={zorunlu.cikis} />
              </div>
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            {zorunlu.giris && zorunlu.cikis
              ? "Giriş ve çıkış saati girilmelidir."
              : zorunlu.giris
                ? "Giriş saati girilmelidir. Boş bırakılan çıkış saati değişmez."
                : zorunlu.cikis
                  ? "Çıkış saati girilmelidir. Boş bırakılan giriş saati değişmez."
                  : "Düzeltilecek saat girilmelidir. Boş bırakılan saat değişmez."}{" "}
            Çıkış saati girişten önceyse ertesi güne yazılır (gece vardiyası).
          </p>
        </div>
      )}

      {(cevap === "gelmedi" || cevap === "bilmiyorum") && (
        <p className="rounded-lg bg-muted p-3 text-sm">
          Cevap İK kararına gönderilir. Devamsızlık kararı yalnızca İK tarafından verilir.
        </p>
      )}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="aciklama" className="text-sm font-medium">Açıklama (isteğe bağlı)</label>
        <Textarea id="aciklama" name="aciklama" rows={2} maxLength={500} placeholder="ör. Servis geç geldi" />
      </div>
    </>
  );
}
