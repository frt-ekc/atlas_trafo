"use client";

import { useState, type ReactNode } from "react";
import { SaatSecici } from "@/components/panel/saat-secici";
import { gunAdi, tarih } from "@/lib/bicim";
import { cikisZamani, girisZamani, gunFarki, saatKismi } from "@/lib/saat-girisi";

// Gün kaydına ait giriş / çıkış saati alanları. Gün sorunun ya da kaydın gününden gelir ve
// değiştirilemez; kullanıcı yalnızca saati yazar. Gizli alana tam zaman yazılır ("2026-11-14T07:10"),
// sunucu önceki gibi +03:00 ekler (zamanAl). Gece vardiyasında çıkış kendiliğinden ertesi güne geçer.

export type SaatAlani = {
  tur: "giris" | "cikis";
  ad: string; // formdaki alan adı (ör. "giris", "yeni_deger")
  id: string;
  etiket: ReactNode;
  varsayilan: string; // "2026-11-14T08:00" ya da ""
  zorunlu?: boolean;
};

// "2026-11-15T07:00" → "15.11"
const kisaTarih = (zaman: string) => `${zaman.slice(8, 10)}.${zaman.slice(5, 7)}`;

export function GunSaatAlanlari({
  gun,
  planliBaslangic,
  planliBitis,
  kayitliGiris,
  alanlar,
}: {
  gun: string; // "2026-11-14": gün kaydının günü
  planliBaslangic: string; // "2026-11-14T23:00" ya da "" (vardiya planı yoksa)
  planliBitis: string;
  kayitliGiris: string; // kayıttaki giriş; yalnızca çıkış girilince çıkışın gününü belirler
  alanlar: SaatAlani[];
}) {
  const [saatler, setSaatler] = useState<Record<string, string>>(() =>
    Object.fromEntries(alanlar.map((a) => [a.tur, saatKismi(a.varsayilan)])),
  );

  // Giriş önce hesaplanır; çıkış, girilen (yoksa kayıtlı) girişten sonraki ilk zamandır
  const girisAlani = alanlar.some((a) => a.tur === "giris");
  const giris = girisAlani ? girisZamani(gun, saatler.giris ?? "", planliBaslangic || null) : null;
  const cikis = cikisZamani(gun, saatler.cikis ?? "", giris ?? (kayitliGiris || null), planliBitis || null);
  const zaman = { giris, cikis };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">
        <span className="font-medium">Gün:</span> {tarih(gun)} {gunAdi(gun)}
        <span className="text-muted-foreground"> · yalnızca saat girilir</span>
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {alanlar.map((a) => {
          const z = zaman[a.tur];
          const fark = gunFarki(gun, z);
          return (
            <div key={a.tur} className="flex flex-col gap-1.5">
              <label htmlFor={a.id} className="text-sm font-medium">{a.etiket}</label>
              <div className="flex items-center gap-2">
                <SaatSecici
                  id={a.id}
                  value={saatler[a.tur] ?? ""}
                  onChange={(v) => setSaatler((s) => ({ ...s, [a.tur]: v }))}
                  required={a.zorunlu}
                  className="w-32"
                />
                {fark && z && (
                  <span className="text-xs text-muted-foreground">
                    {fark === "ertesi" ? "ertesi gün" : "önceki gün"} ({kisaTarih(z)})
                  </span>
                )}
              </div>
              {/* Sunucuya giden değer: gün + saat. Saat boşsa alan boş gider (o saat değişmez). */}
              <input type="hidden" name={a.ad} value={z ?? ""} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
