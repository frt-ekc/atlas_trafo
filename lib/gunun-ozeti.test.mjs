// Çalıştırma: npm test   (Node'un kendi test aracı; veritabanı gerekmez)
import { test } from "node:test";
import assert from "node:assert/strict";
import { ekibiAyir, gunSec, gunuOzetle, haftaIciMi } from "./gunun-ozeti.ts";

// Sorular artık satır olarak verilir: [3, 4] → [{ gun_kaydi_id: 3 }, { gun_kaydi_id: 4 }]
const s = (...idler) => idler.map((id) => ({ gun_kaydi_id: id, soru_turu: "giris_yok", durum: "acik" }));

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
    gun(1, "tamam"), // sorunsuz kayıt
    gun(2, "tamam"), // otomatik düzeltildi
    gun(3, "tamam"), // hem otomatik düzeltildi hem soru açıldı (soru cevaplandı) → amir teyidiyle sonuçlandı
    gun(4, "soru_bekliyor"), // sorusu açık → teyit bekliyor
    gun(5, "izinli"),
    gun(6, "raporlu", { vardiya_id: 1 }), // raporlu da izinli grubunda
    gun(7, "izinli"), // izinli günde soru olsa bile izinli grubunda kalır
    gun(8, "tamam"), // izne dayanan otomatik düzeltme kanıt sayılmaz, düzeltme var → doğru da sayılmaz
  ];
  const sorular = [
    { gun_kaydi_id: 3, soru_turu: "cikis_yok", durum: "cevaplandi" },
    ...s(4, 7),
  ];
  const duzeltmeler = [
    { gun_kaydi_id: 2, kaynak: "gece_isi", kanit_kaydi_id: 10 },
    { gun_kaydi_id: 2, kaynak: "gece_isi", kanit_kaydi_id: 11 }, // aynı güne ikinci düzeltme: gün bir kez sayılır
    { gun_kaydi_id: 3, kaynak: "gece_isi", kanit_kaydi_id: 12 },
    { gun_kaydi_id: 8, kaynak: "gece_isi", kanit_kaydi_id: null },
  ];
  const o = gunuOzetle(gunler, sorular, duzeltmeler);

  assert.deepEqual(o.gruplar, { izinli: 3, teyitBekliyor: 1, teyitSonuclandi: 1, kanitla: 1, dogru: 1, diger: 1 });
  const toplam = Object.values(o.gruplar).reduce((t, x) => t + x, 0);
  assert.equal(toplam, o.toplamKayit);
  assert.equal(toplam, gunler.length);
});

test("olağan günde dört grup (doğru + kanıt + soru + izinli) gün kaydı sayısına eşittir", () => {
  const gunler = [gun(1, "tamam"), gun(2, "tamam"), gun(3, "eksik"), gun(4, "izinli"), gun(5, "tamam")];
  const o = gunuOzetle(gunler, s(3), [{ gun_kaydi_id: 2, kaynak: "gece_isi", kanit_kaydi_id: 1 }]);
  const { izinli, teyitBekliyor, teyitSonuclandi, kanitla, dogru, diger } = o.gruplar;
  assert.equal(diger, 0);
  assert.equal(izinli + teyitBekliyor + teyitSonuclandi + kanitla + dogru, gunler.length);
  assert.deepEqual(o.gruplar, { izinli: 1, teyitBekliyor: 1, teyitSonuclandi: 0, kanitla: 1, dogru: 2, diger: 0 });
});

test("diğer grubu: tatil, plansız gün, sorusuz amir/İK düzeltmesi", () => {
  const gunler = [gun(1, "tatil"), gun(2, "vardiya_yok", { vardiya_id: null }), gun(3, "tamam"), gun(4, "tamam", { vardiya_id: null })];
  const o = gunuOzetle(gunler, s(), [{ gun_kaydi_id: 3, kaynak: "ik", kanit_kaydi_id: null }]);
  assert.deepEqual(o.gruplar, { izinli: 0, teyitBekliyor: 0, teyitSonuclandi: 0, kanitla: 0, dogru: 0, diger: 4 });
});

test("geç kalma, erken çıkış ve fazla mesai toplamları (boş değer 0 sayılır)", () => {
  const gunler = [
    gun(1, "tamam", { gec_kalma_dk: 15, erken_cikis_dk: 10, fazla_mesai_dk: 60 }),
    gun(2, "tamam", { gec_kalma_dk: 120, erken_cikis_dk: null, fazla_mesai_dk: 30 }),
    gun(3, "izinli", { gec_kalma_dk: null, erken_cikis_dk: null, fazla_mesai_dk: null }),
    gun(4, "tamam", { erken_cikis_dk: 5 }),
  ];
  const o = gunuOzetle(gunler, s(), []);
  assert.equal(o.gecKalanKisi, 2);
  assert.equal(o.gecKalmaDk, 135);
  assert.equal(o.erkenCikisDk, 15);
  assert.equal(o.onayliFmDk, 90);
});

// ---------------------------------------------------------------------
// Kart değeri = kartın açtığı liste
// ---------------------------------------------------------------------

const toplam = (satirlar, f) => satirlar.reduce((t, x) => t + f(x), 0);

test("kart sayısı = listedeki satır sayısı; süre kartı = listedeki sürelerin toplamı", () => {
  const gunler = [
    gun(1, "tamam", { gec_kalma_dk: 20, fazla_mesai_dk: 30 }),
    gun(2, "tamam", { erken_cikis_dk: 15 }),
    gun(3, "tamam", { gec_kalma_dk: 5, erken_cikis_dk: 5 }),
    gun(4, "soru_bekliyor"),
    gun(5, "izinli"),
    gun(6, "tamam", { fazla_mesai_dk: 60 }),
    gun(7, "tatil"),
  ];
  // 4. güne iki soru açılmış (giriş ve çıkış): listede yine TEK satır, iki sorusuyla
  const sorular = [
    { gun_kaydi_id: 4, soru_turu: "giris_yok", durum: "acik" },
    { gun_kaydi_id: 4, soru_turu: "cikis_yok", durum: "eskale" },
  ];
  const duzeltmeler = [
    { gun_kaydi_id: 2, kaynak: "gece_isi", kanit_kaydi_id: 1, alan: "giris_zamani", kanit: { kaynak: "kapi", okutma_zamani: "2026-11-27T05:01:00Z" } },
    { gun_kaydi_id: 2, kaynak: "gece_isi", kanit_kaydi_id: 2, alan: "cikis_zamani", kanit: { kaynak: "servis", okutma_zamani: "2026-11-27T13:40:00Z" } },
  ];
  // 6. günün onaylı 60 dk'sına ek 45 dk, 3. günde 30 dk İK onayı bekliyor
  const bekleyen = [{ gun_kaydi_id: 6, dakika: 45 }, { gun_kaydi_id: 3, dakika: 30 }];
  const o = gunuOzetle(gunler, sorular, duzeltmeler, bekleyen);
  const l = o.listeler;

  // Sayı kartları
  assert.equal(l.dogru.length, o.gruplar.dogru);
  assert.equal(l.kanitla.length, o.gruplar.kanitla);
  // "Amir teyidi" kartı = iki grubun toplamı = listedeki satır sayısı
  assert.equal(l.soruldu.length, o.gruplar.teyitBekliyor + o.gruplar.teyitSonuclandi);
  assert.equal(l.gec.length, o.gecKalanKisi);
  assert.deepEqual(l.dogru.map((g) => g.id), [1, 3, 6]);
  assert.deepEqual(l.kanitla.map((k) => [k.gun.id, k.kanitlar.length]), [[2, 2]]);
  assert.deepEqual(l.soruldu.map((k) => [k.gun.id, k.sorular.length]), [[4, 2]]);
  assert.deepEqual(l.gec.map((g) => g.id), [1, 3]);

  // Süre kartları: kartta yazan süre = listedeki satırların toplamı
  assert.equal(toplam(l.gec, (g) => g.gec_kalma_dk), o.gecKalmaDk);
  assert.equal(o.gecKalmaDk, 25);
  assert.deepEqual(l.eksik.map((g) => g.id), [1, 2, 3]);
  assert.equal(toplam(l.eksik, (g) => g.gec_kalma_dk + g.erken_cikis_dk), o.gecKalmaDk + o.erkenCikisDk);
  assert.equal(o.erkenCikisDk, 20);
  assert.deepEqual(l.fm.map((f) => [f.gun.id, f.onayliDk, f.bekleyenDk]), [[1, 30, 0], [3, 0, 30], [6, 60, 45]]);
  assert.equal(toplam(l.fm, (f) => f.onayliDk + f.bekleyenDk), o.onayliFmDk + o.bekleyenFmDk);
  assert.equal(o.onayliFmDk + o.bekleyenFmDk, 165);
});

test("amir panosu: planlı çalışan ve izinli listeleri kartın sayısıyla aynı", () => {
  const v = (kod) => ({ kod, baslangic: kod === "V1" ? "08:00" : "16:00" });
  const planlar = [
    { calisan_id: 1, vardiya: v("V1") },
    { calisan_id: 2, vardiya: v("V2") },
    { calisan_id: 3, vardiya: v("V1") }, // izinli: planlıdan düşer
    { calisan_id: 4, vardiya: null }, // vardiyasız plan sayılmaz
  ];
  const { planli, izinliIdler } = ekibiAyir(planlar, [3, 3, 9]); // aynı kişinin iki izni tek sayılır
  assert.deepEqual(planli.map((p) => p.calisan_id), [1, 2]);
  assert.deepEqual(izinliIdler, [3, 9]);
});

test("amir teyidi: sorulardan biri açıksa teyit bekliyor, hepsi kapandıysa sonuçlandı", () => {
  const gunler = [gun(1, "tamam"), gun(2, "tamam"), gun(3, "devamsiz"), gun(4, "tamam"), gun(5, "eksik")];
  const sorular = [
    { gun_kaydi_id: 1, soru_turu: "giris_yok", durum: "cevaplandi" },
    { gun_kaydi_id: 1, soru_turu: "cikis_yok", durum: "acik" }, // biri açık → bekliyor
    { gun_kaydi_id: 2, soru_turu: "giris_yok", durum: "cevaplandi" },
    { gun_kaydi_id: 3, soru_turu: "hic_kayit_yok", durum: "kapandi" }, // "gelmedi" → İK kararıyla kapandı
    { gun_kaydi_id: 4, soru_turu: "giris_yok", durum: "eskale" },
    { gun_kaydi_id: 5, soru_turu: "hic_kayit_yok", durum: "ik_karari_bekliyor" },
  ];
  const o = gunuOzetle(gunler, sorular, []);
  assert.equal(o.gruplar.teyitBekliyor, 3);
  assert.equal(o.gruplar.teyitSonuclandi, 2);
  assert.deepEqual(o.listeler.soruldu.map((r) => [r.gun.id, r.bekliyor]), [[1, true], [2, false], [3, false], [4, true], [5, true]]);
  assert.equal(o.listeler.soruldu.length, o.gruplar.teyitBekliyor + o.gruplar.teyitSonuclandi);
  assert.equal(Object.values(o.gruplar).reduce((t, x) => t + x, 0), gunler.length);
});
