// Çalıştırma: npm test   (Node'un kendi test aracı; veritabanı gerekmez)
// Uyarı mesajının ekranda parçalara ayrılması: metin kaybolmaz, yalnızca bölünür.
import { test } from "node:test";
import assert from "node:assert/strict";
import { uyariParcala } from "./uyari-mesaji.ts";

test("iki cümle: olay ve öneri ayrı; parantezli kodlar sadeleşir", () => {
  const p = uyariParcala(
    "Çalışanın geçici kartı (GK-02) zimmetliyken asıl kartı (K1010) 19.11.2026 07:21 saatinde okutuldu. Kartı başkası kullanıyor olabilir; İK incelemeli.",
  );
  assert.equal(p.gun, null);
  assert.equal(p.olay, "Çalışanın geçici kartı GK-02 zimmetliyken asıl kartı K1010 19.11.2026 07:21 saatinde okutuldu.");
  assert.deepEqual(p.ek, ["Kartı başkası kullanıyor olabilir; İK incelemeli."]);
});

test("noktalı virgül: sonrası ayrı satır, büyük harfle", () => {
  const p = uyariParcala("PDKS-2 okuyucusu 19.11.2026 06:10 civarında okutma almamış olabilir; İK onayı bekliyor.");
  assert.equal(p.olay, "PDKS-2 okuyucusu 19.11.2026 06:10 civarında okutma almamış olabilir.");
  assert.deepEqual(p.ek, ["İK onayı bekliyor."]);
});

test("baştaki gün ön eki ayrılır", () => {
  const p = uyariParcala("24.11.2026: vardiya sonrası 100 dk kaldı; yazılı fazla mesai onayı yok. Karar İK'da.");
  assert.equal(p.gun, "24.11.2026");
  assert.equal(p.olay, "Vardiya sonrası 100 dk kaldı.");
  assert.deepEqual(p.ek, ["Yazılı fazla mesai onayı yok.", "Karar İK'da."]);
});

test("tek cümle; ay biçimindeki tarih bölünmez", () => {
  const p = uyariParcala("Çalışan 11.2026 ayında 3 kez geçici kart aldı (eşik 3). Bilgi amaçlıdır.");
  assert.equal(p.olay, "Çalışan 11.2026 ayında 3 kez geçici kart aldı (eşik 3).");
  assert.deepEqual(p.ek, ["Bilgi amaçlıdır."]);
  assert.deepEqual(uyariParcala("27.11.2026 günü için servis dosyası yüklenmedi.").ek, []);
});
