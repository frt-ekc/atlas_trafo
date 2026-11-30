// Çalıştırma: npm test   (Node'un kendi test aracı; veritabanı gerekmez)
import { test } from "node:test";
import assert from "node:assert/strict";
import { gunSec, gunuOzetle, haftaIciMi } from "./gunun-ozeti.ts";

const gun = (id, durum, ek = {}) => ({
  id,
  durum,
  vardiya_id: 1,
  gec_kalma_dk: 0,
  erken_cikis_dk: 0,
  fazla_mesai_dk: 0,
  ...ek,
});

test("hafta içi / hafta sonu", () => {
  assert.equal(haftaIciMi("2026-11-27"), true); // cuma
  assert.equal(haftaIciMi("2026-11-28"), false); // cumartesi
  assert.equal(haftaIciMi("2026-11-29"), false); // pazar
});

test("varsayılan gün: başarılı işlenen son hafta içi gün", () => {
  const islenen = ["2026-11-29", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-27"];
  assert.deepEqual(gunSec(islenen, undefined, "2026-11-30"), {
    gun: "2026-11-27",
    onceki: "2026-11-26",
    sonraki: "2026-11-28", // oklarla hafta sonuna geçilebilir
  });
});

test("istenen gün işlenmişse seçilir; hafta sonu da olabilir", () => {
  const s = gunSec(["2026-11-27", "2026-11-28", "2026-11-29"], "2026-11-29", "2026-11-30");
  assert.deepEqual(s, { gun: "2026-11-29", onceki: "2026-11-28", sonraki: null });
});

test("işlenmemiş, gelecek ya da bozuk gün istenirse varsayılana dönülür", () => {
  const islenen = ["2026-11-25", "2026-11-27"];
  for (const istenen of ["2026-11-26", "2026-12-05", "bozuk", ""]) {
    assert.equal(gunSec(islenen, istenen, "2026-11-30").gun, "2026-11-27");
  }
});

test("bugün ve sonrası seçilemez", () => {
  const s = gunSec(["2026-11-27", "2026-11-30"], "2026-11-30", "2026-11-30");
  assert.deepEqual(s, { gun: "2026-11-27", onceki: null, sonraki: null });
});

test("hiç işlenmiş gün yoksa null", () => {
  assert.equal(gunSec([], undefined, "2026-11-30"), null);
});

test("her gün kaydı tek gruba girer; gruplar toplamı gün kaydı sayısına eşittir", () => {
  const gunler = [
    gun(1, "tamam"), // kendiliğinden doğru
    gun(2, "tamam"), // kanıtla düzeltildi
    gun(3, "tamam"), // hem kanıtla düzeltildi hem soru açıldı → amire soruldu
    gun(4, "soru_bekliyor"), // amire soruldu
    gun(5, "izinli"),
    gun(6, "raporlu", { vardiya_id: 1 }), // raporlu da izinli grubunda
    gun(7, "izinli"), // izinli günde soru olsa bile izinli grubunda kalır
    gun(8, "tamam"), // izne dayanan otomatik düzeltme kanıt sayılmaz, düzeltme var → doğru da sayılmaz
  ];
  const sorular = [3, 4, 7];
  const duzeltmeler = [
    { gun_kaydi_id: 2, kaynak: "gece_isi", kanit_kaydi_id: 10 },
    { gun_kaydi_id: 2, kaynak: "gece_isi", kanit_kaydi_id: 11 }, // aynı güne ikinci düzeltme: gün bir kez sayılır
    { gun_kaydi_id: 3, kaynak: "gece_isi", kanit_kaydi_id: 12 },
    { gun_kaydi_id: 8, kaynak: "gece_isi", kanit_kaydi_id: null },
  ];
  const o = gunuOzetle(gunler, sorular, duzeltmeler);

  assert.deepEqual(o.gruplar, { izinli: 3, soruldu: 2, kanitla: 1, dogru: 1, diger: 1 });
  const toplam = Object.values(o.gruplar).reduce((t, x) => t + x, 0);
  assert.equal(toplam, o.toplamKayit);
  assert.equal(toplam, gunler.length);
});

test("olağan günde dört grup (doğru + kanıt + soru + izinli) gün kaydı sayısına eşittir", () => {
  const gunler = [gun(1, "tamam"), gun(2, "tamam"), gun(3, "eksik"), gun(4, "izinli"), gun(5, "tamam")];
  const o = gunuOzetle(gunler, [3], [{ gun_kaydi_id: 2, kaynak: "gece_isi", kanit_kaydi_id: 1 }]);
  const { izinli, soruldu, kanitla, dogru, diger } = o.gruplar;
  assert.equal(diger, 0);
  assert.equal(izinli + soruldu + kanitla + dogru, gunler.length);
  assert.deepEqual(o.gruplar, { izinli: 1, soruldu: 1, kanitla: 1, dogru: 2, diger: 0 });
});

test("diğer grubu: tatil, plansız gün, sorusuz amir/İK düzeltmesi", () => {
  const gunler = [gun(1, "tatil"), gun(2, "vardiya_yok", { vardiya_id: null }), gun(3, "tamam"), gun(4, "tamam", { vardiya_id: null })];
  const o = gunuOzetle(gunler, [], [{ gun_kaydi_id: 3, kaynak: "ik", kanit_kaydi_id: null }]);
  assert.deepEqual(o.gruplar, { izinli: 0, soruldu: 0, kanitla: 0, dogru: 0, diger: 4 });
});

test("geç kalma, erken çıkış ve fazla mesai toplamları (boş değer 0 sayılır)", () => {
  const gunler = [
    gun(1, "tamam", { gec_kalma_dk: 15, erken_cikis_dk: 10, fazla_mesai_dk: 60 }),
    gun(2, "tamam", { gec_kalma_dk: 120, erken_cikis_dk: null, fazla_mesai_dk: 30 }),
    gun(3, "izinli", { gec_kalma_dk: null, erken_cikis_dk: null, fazla_mesai_dk: null }),
    gun(4, "tamam", { erken_cikis_dk: 5 }),
  ];
  const o = gunuOzetle(gunler, [], []);
  assert.equal(o.gecKalanKisi, 2);
  assert.equal(o.gecKalmaDk, 135);
  assert.equal(o.erkenCikisDk, 15);
  assert.equal(o.fazlaMesaiDk, 90);
});
