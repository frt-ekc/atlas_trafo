"use client";

import { useState } from "react";
import { GunSaatAlanlari } from "@/components/panel/gun-saat-alanlari";
import { TarihSecici } from "@/components/panel/tarih-secici";
import { Textarea } from "@/components/ui/textarea";
import { zorunluSaatler, type GunBilgisi, type GundekiSaatler } from "./zorunlu-saatler";

// Amirin "gelmedi / bilmiyorum" dediği soruda İK kararı: devamsız say ya da saat yaz.
// Devamsızlık çalışan aleyhine karardır (KVKK m.11); gerekçe her zaman zorunludur.
export function IkKararAlanlari({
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
  const [karar, setKarar] = useState<"" | "devamsiz" | "geldi">("");
  // Günde kayıtlı olmayan saat zorunludur (T-41)
  const zorunlu = zorunluSaatler(soruTuru, gunde);

  return (
    <>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Karar</legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" name="karar" value="geldi" required checked={karar === "geldi"} onChange={() => setKarar("geldi")} />
          Çalıştı (saat girilir)
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" name="karar" value="devamsiz" required checked={karar === "devamsiz"} onChange={() => setKarar("devamsiz")} />
          Devamsız
        </label>
      </fieldset>

      {karar === "geldi" && (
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
        </div>
      )}
      {karar === "devamsiz" && (
        <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
          Gün &quot;Devamsız&quot; olarak ve çalışan aleyhine kaydedilir. Karar geri alınamaz; çalışan itiraz edebilir.
        </p>
      )}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="gerekce" className="text-sm font-medium">Gerekçe</label>
        <Textarea id="gerekce" name="gerekce" rows={2} required minLength={5} maxLength={1000} placeholder="ör. Mazeret belgesi sunulmadı" />
      </div>
    </>
  );
}
