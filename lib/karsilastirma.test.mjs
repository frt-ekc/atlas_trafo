// Çalıştırma: npm test   (Node'un kendi test aracı; veritabanı gerekmez)
// Ay karşılaştırmasının sayımı: planlı gün paydası, göstergeler, eğilim ve kişi farkları.
import { test } from "node:test";
import assert from "node:assert/strict";
import { egilim, grupla, kisiFarklari, oran, puanMetni, say, yuzdeMetni } from "./karsilastirma.ts";

const gun = (calisan_id, durum, ek = {}) => ({
  calisan_id,
  durum,
  gec_kalma_dk: 0,
  erken_cikis_dk: 0,
  fazla_mesai_dk: 0,
  giris_kaynagi: durum === "tamam" ? "pdks" : null,
  cikis_kaynagi: durum === "tamam" ? "pdks" : null,
  ...ek,
});

test("izinli, raporlu ve tatil günü paydaya girmez", () => {
  const s = say([gun(1, "tamam"), gun(1, "izinli"), gun(1, "raporlu"), gun(1, "tatil"), gun(1, "devamsiz")]);
  assert.equal(s.planli, 2);
  assert.equal(s.adet.devamsiz, 1);
  assert.equal(oran(s, "devamsiz"), 50);
});

test("göstergeler: geç kalma, erken çıkış, fazla mesai ve PDKS dışı saat", () => {
  const s = say([
    gun(1, "tamam", { gec_kalma_dk: 12 }),
    gun(1, "tamam", { erken_cikis_dk: 30, fazla_mesai_dk: 0 }),
    gun(1, "tamam", { giris_kaynagi: "kanit" }),
    gun(1, "tamam", { cikis_kaynagi: "amir", fazla_mesai_dk: 60 }),
  ]);
  assert.deepEqual(s.adet, { devamsiz: 0, gec: 1, erken: 1, mesai: 1, giris: 1, cikis: 1 });
  assert.equal(oran(s, "gec"), 25);
});

test("planlı gün yoksa oran yok", () => {
  assert.equal(oran(say([gun(1, "izinli")]), "gec"), null);
  assert.equal(yuzdeMetni(null), "—");
});

test("eğilim: azalması iyi olan gösterge, nötr gösterge, küçük fark", () => {
  assert.equal(egilim(2.81, 3.4, "dusuk"), "kotu");
  assert.equal(egilim(0.94, 0.67, "dusuk"), "iyi");
  assert.equal(egilim(1, 1.02, "dusuk"), "ayni");
  assert.equal(egilim(0.48, 0.76, "notr"), "notr");
  assert.equal(egilim(null, 1, "dusuk"), "ayni");
});

test("kişi farkı: kötüleşen, iyileşen, aynı kalan; tek ayda olan alınmaz", () => {
  const ekim = grupla(
    [gun(1, "tamam", { gec_kalma_dk: 5 }), gun(2, "tamam", { gec_kalma_dk: 5 }), gun(2, "tamam", { gec_kalma_dk: 5 }), gun(3, "tamam")],
    (g) => g.calisan_id,
  );
  const kasim = grupla(
    [gun(1, "tamam", { gec_kalma_dk: 5 }), gun(1, "tamam", { gec_kalma_dk: 5 }), gun(2, "tamam"), gun(3, "tamam"), gun(4, "tamam", { gec_kalma_dk: 9 })],
    (g) => g.calisan_id,
  );
  const f = kisiFarklari(ekim, kasim, "gec");
  assert.deepEqual(f.kotulesen, [{ calisanId: 1, onceki: 1, sonraki: 2, fark: 1 }]);
  assert.deepEqual(f.iyilesen, [{ calisanId: 2, onceki: 2, sonraki: 0, fark: -2 }]);
  assert.equal(f.ayni, 1); // 3 aynı; 4 yalnızca Kasım'da
});

test("puan farkı metni", () => {
  assert.equal(puanMetni(2.81, 3.4), "+0,59 puan");
  assert.equal(puanMetni(0.94, 0.67), "−0,27 puan");
  assert.equal(puanMetni(1, 1.001), "0,00 puan");
  assert.equal(yuzdeMetni(2.8125), "%2,81");
});
