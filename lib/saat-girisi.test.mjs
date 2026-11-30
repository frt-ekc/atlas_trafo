// Çalıştırma: npm test   (Node'un kendi test aracı; veritabanı gerekmez)
// Kullanıcı yalnızca saat girer; sunucuya giden değer gün + saattir. Sunucu buna +03:00 ekler (zamanAl).
import { test } from "node:test";
import assert from "node:assert/strict";
import { cikisZamani, girisZamani, gunFarki, gunKaydir, saatKismi } from "./saat-girisi.ts";

// Sunucuya giden son değer (lib/supabase/rpc.ts → zamanAl ile aynı ek)
const damga = (z) => (z ? `${z}:00+03:00` : null);

test("gündüz vardiyası 08:00–17:00: giriş ve çıkış aynı gün", () => {
  const giris = girisZamani("2026-11-14", "08:00", "2026-11-14T08:00");
  const cikis = cikisZamani("2026-11-14", "17:00", giris, "2026-11-14T17:00");
  assert.equal(damga(giris), "2026-11-14T08:00:00+03:00");
  assert.equal(damga(cikis), "2026-11-14T17:00:00+03:00");
  assert.equal(gunFarki("2026-11-14", cikis), null);
});

test("gece vardiyası 23:00–07:00: çıkış ertesi gün", () => {
  const giris = girisZamani("2026-11-14", "23:00", "2026-11-14T23:00");
  const cikis = cikisZamani("2026-11-14", "07:00", giris, "2026-11-15T07:00");
  assert.equal(damga(giris), "2026-11-14T23:00:00+03:00");
  assert.equal(damga(cikis), "2026-11-15T07:00:00+03:00");
  assert.equal(gunFarki("2026-11-14", cikis), "ertesi");
});

test("ay ve yıl sonunda ertesi gün doğru hesaplanır", () => {
  assert.equal(cikisZamani("2026-11-30", "06:30", "2026-11-30T22:00", null), "2026-12-01T06:30");
  assert.equal(cikisZamani("2026-12-31", "07:00", "2026-12-31T23:00", null), "2027-01-01T07:00");
  assert.equal(gunKaydir("2028-02-28", 1), "2028-02-29");
});

test("yalnızca çıkış girilir: kayıtlı girişe göre karar verilir", () => {
  // Gündüz: kayıtlı giriş 07:52 → çıkış aynı gün
  assert.equal(damga(cikisZamani("2026-11-14", "17:05", "2026-11-14T07:52", "2026-11-14T17:00")), "2026-11-14T17:05:00+03:00");
  // Gece: kayıtlı giriş 22:58 → 07:10 ertesi gün
  assert.equal(damga(cikisZamani("2026-11-14", "07:10", "2026-11-14T22:58", "2026-11-15T07:00")), "2026-11-15T07:10:00+03:00");
});

test("yalnızca çıkış girilir, giriş hiç yok: plandaki bitişe göre karar verilir", () => {
  // Gece vardiyası planı (bitiş ertesi gün 07:00) → 07:10 ertesi gün
  assert.equal(damga(cikisZamani("2026-11-14", "07:10", null, "2026-11-15T07:00")), "2026-11-15T07:10:00+03:00");
  // Gündüz planı → aynı gün
  assert.equal(damga(cikisZamani("2026-11-14", "16:45", null, "2026-11-14T17:00")), "2026-11-14T16:45:00+03:00");
  // Plan da yok → günün kendisi
  assert.equal(damga(cikisZamani("2026-11-14", "16:45", null, null)), "2026-11-14T16:45:00+03:00");
});

test("yalnızca giriş girilir: giriş günün kendisi, çıkış gönderilmez", () => {
  const giris = girisZamani("2026-11-14", "08:12", "2026-11-14T08:00");
  assert.equal(damga(giris), "2026-11-14T08:12:00+03:00");
  assert.equal(cikisZamani("2026-11-14", "", giris, "2026-11-14T17:00"), null);
  assert.equal(damga(cikisZamani("2026-11-14", "", giris, null)), null);
});

test("gece yarısı başlayan vardiya (00:00–08:00): 23:50 giriş önceki güne, 08:05 çıkış aynı güne", () => {
  const giris = girisZamani("2026-11-14", "23:50", "2026-11-14T00:00");
  assert.equal(giris, "2026-11-13T23:50");
  assert.equal(gunFarki("2026-11-14", giris), "onceki");
  assert.equal(cikisZamani("2026-11-14", "08:05", giris, "2026-11-14T08:00"), "2026-11-14T08:05");
  // Aynı vardiyada 00:10 giriş günün kendisi
  assert.equal(girisZamani("2026-11-14", "00:10", "2026-11-14T00:00"), "2026-11-14T00:10");
});

test("bozuk saat zaman üretmez; varsayılan zamandan saat ayrılır", () => {
  assert.equal(girisZamani("2026-11-14", "8", null), null);
  assert.equal(cikisZamani("2026-11-14", "25:00", null, null), null);
  assert.equal(saatKismi("2026-11-15T07:00"), "07:00");
  assert.equal(saatKismi(""), "");
});
