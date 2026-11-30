// =====================================================================
// Kurulum sonrası karar betiği (repo kökünden):
//   node scripts/karar_betigi.mjs                      # SUNUM_DB_URL (sunum projesi)
//   node scripts/karar_betigi.mjs --kilitle-ekim       # sonunda Ekim'i normal yoldan kilitler
//   node scripts/karar_betigi.mjs --yerel atlas_prova  # yerel kümedeki prova veritabanı
//   node scripts/karar_betigi.mjs --kuru               # yalnızca planı yazar, hiçbir şey değiştirmez
//
// Neden: sentetik veride kimse soruya cevap vermediği için devam oranları %100 görünüyor ve Ekim'in açık
// işleri yüzünden Ekim kilitlenemiyor. Betik, kurulumdan sonra amirlerin ve İK'nın yapacağı işleri yapar:
//   - EKİM: kilidi engelleyen her şey kapanır: açık sorular (senaryo kişileri dahil), onaysız fazla mesai
//     havuzu, İK onayı bekleyen geriye dönük planlar, fazla mesai talepleri, açık itirazlar. Uyarılara dokunulmaz.
//   - KASIM 1–15: açık sorular cevaplanır; senaryo kişileri ve temiz 4 çalışan hariç.
//   - KASIM 16 ve sonrası: hiçbir şeye dokunulmaz (sunumda bekleyen iş olarak görünür).
//
// Her iş SİSTEM FONKSİYONUYLA, işi yapacak kullanıcının oturumuyla yapılır (ekranın yaptığının aynısı):
// amir sorusunu o amir (soru_cevapla), İK kararını İK (soru_ik_karari, fazla_mesai_inceleme_karar,
// fazla_mesai_karar, vardiya_plani_onayla, itiraz_karar, ay_kilitle). Tablolara doğrudan yazılmaz; betik
// yalnızca neyin açık olduğunu okur. Görevler ayrılığı: kimse kendi kaydında, kendi girdiği planda ya da
// kendi talebinde karar vermez (iki İK uzmanı sırayla).
//
// "Hiç okutma yok" sorularının çoğu "gelmedi" (İK: devamsız, gerekçeli), bir kısmı "geldi" ile kapanır.
// Bir kişide ardı ardına 2 günden fazla devamsız olmaz. Seçim tohumludur: aynı veriyle her seferinde aynı.
//
// Bağlantı ortam değişkenindedir (SUNUM_DB_URL) ya da --yerel ile `supabase status`'tan alınır.
// Adres, şifre ve anahtar ekrana yazılmaz. Eski proje (atlas-pdks) adresinde çalışmaz.
// =====================================================================
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const ESKI_REF = "biudjrjgnktrfuungpyb"; // atlas-pdks: buna asla gidilmez

const arg = (ad, varsayilan) => {
  const i = process.argv.indexOf(`--${ad}`);
  return i > 0 ? process.argv[i + 1] : varsayilan;
};
const KURU = process.argv.includes("--kuru");
const KILITLE = process.argv.includes("--kilitle-ekim");
const TOHUM = Number(arg("tohum", "20261206"));
const OZET = arg("ozet", "veri/kurulum/ozet.md"); // sunum senaryolarının kişileri (sentetik_veri.mjs --kurulum çıktısı)
const YEREL = arg("yerel", null);
const BUGUN = arg("bugun", null); // yalnızca --yerel: prova veritabanında "bugün" (pdks.test_bugun)

const dur = (mesaj) => {
  console.error(`DUR: ${mesaj}`);
  process.exit(1);
};

// ---------------------------------------------------------------------
// Bağlantı (adres yazdırılmaz)
// ---------------------------------------------------------------------
let url;
if (YEREL) {
  if (!/^[a-z_][a-z0-9_]{0,40}$/.test(YEREL)) dur("Veritabanı adı geçersiz.");
  const durum = execFileSync("supabase", ["status", "-o", "env"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const temel = /^DB_URL="?([^"\n]+)"?$/m.exec(durum)?.[1];
  if (!temel) dur("Yerel Supabase çalışmıyor (supabase start).");
  const u = new URL(temel);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(u.hostname)) dur("--yerel adresi yerel değil.");
  u.pathname = `/${YEREL}`;
  url = u.toString();
} else {
  url = process.env.SUNUM_DB_URL;
  if (!url) dur("SUNUM_DB_URL tanımlı değil (ya da yerel prova için --yerel <veritabanı>).");
  if (BUGUN) dur("--bugun yalnızca yerel provada kullanılır.");
}
if (url.includes(ESKI_REF)) dur("Bu adres eski proje (atlas-pdks). Hiçbir şey yapılmadı.");
if (BUGUN && !/^\d{4}-\d{2}-\d{2}$/.test(BUGUN)) dur("--bugun YYYY-AA-GG olmalı.");

// psql: hata olursa yalnızca veritabanının mesajı döner (adres yazılmaz). Değerler -v ile verilir.
function psql(sql, degiskenler = {}) {
  const onEk = BUGUN ? `set pdks.test_bugun = '${BUGUN}';\n` : "";
  try {
    const cikti = execFileSync("psql", [url, "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1",
      ...Object.entries(degiskenler).flatMap(([k, v]) => ["-v", `${k}=${v ?? ""}`]), "-f", "-"],
    { input: onEk + sql, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] });
    return { tamam: true, cikti: cikti.trim() };
  } catch (e) {
    const mesaj = String(e.stderr ?? "").split("\n").map((s) => s.replace(/^psql:[^:]*:\d+:\s*/, "")).filter((s) => /ERROR|HATA/.test(s))
      .map((s) => s.replace(/^(ERROR|HATA):\s*/, "")).join(" ") || "psql çalışmadı";
    return { tamam: false, mesaj };
  }
}
// Yalnızca okuyan sorgu: tek satır JSON döner
function oku(sql, degiskenler) {
  const s = psql(`select coalesce(json_agg(x), '[]') from (${sql}) x;`, degiskenler);
  if (!s.tamam) dur(`okunamadı: ${s.mesaj}`);
  return JSON.parse(s.cikti);
}

// Kullanıcı oturumuyla tek bir sistem fonksiyonu çağrısı. Ekrandan gelen istekle aynı rol ve kimlik:
// authenticated rolü ve JWT'deki "sub" (auth.uid()). Fonksiyon yetkiyi ve görevler ayrılığını kendisi denetler.
function cagir(kullanici, fonksiyon, sql, degiskenler = {}) {
  if (KURU) return { tamam: true };
  const claims = JSON.stringify({ sub: kullanici.auth, role: "authenticated" });
  return psql(`set role authenticated;
select set_config('request.jwt.claims', :'claims', false) is not null;
select set_config('request.jwt.claim.sub', :'sub', false) is not null;
select ${fonksiyon}(${sql});`, { ...degiskenler, claims, sub: kullanici.auth });
}

// Tohumlu rastgele sayı (mulberry32): aynı veri + aynı tohum → aynı kararlar
function uretec(tohum) {
  let a = tohum >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const r = uretec(TOHUM);
const karistir = (dizi) => {
  for (let i = dizi.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [dizi[i], dizi[j]] = [dizi[j], dizi[i]];
  }
  return dizi;
};

// ---------------------------------------------------------------------
// Senaryo kişileri (Kasım 1–15'te dokunulmaz): sunum senaryoları + demo senaryoları + temiz 4 çalışan
// ---------------------------------------------------------------------
const siciller = (yol) => (existsSync(yol) ? [...readFileSync(yol, "utf8").matchAll(/\| (\d{8}) \|/g)].map((m) => m[1]) : null);
const sunumSicil = (() => {
  if (!existsSync(OZET)) return null;
  const md = readFileSync(OZET, "utf8");
  const i = md.indexOf("## Sunum senaryoları");
  return i < 0 ? null : [...md.slice(i).matchAll(/\| (\d{8}) \|/g)].map((m) => m[1]);
})();
const demoSicil = siciller("demo/ozet.md");
if (!sunumSicil) dur(`${OZET} okunamadı (sunum senaryoları). Önce: node scripts/sentetik_veri.mjs --kurulum …`);
if (!demoSicil) dur("demo/ozet.md okunamadı.");
const SENARYO = new Set([...sunumSicil, ...demoSicil]);

// ---------------------------------------------------------------------
// Kimler karar verir
// ---------------------------------------------------------------------
const kullanicilar = oku(`select k.id, k.rol, k.ad_soyad, k.calisan_id, k.auth_kullanici_id::text as auth
  from pdks.kullanici k where k.aktif and k.auth_kullanici_id is not null order by k.id`);
const IKLER = kullanicilar.filter((k) => k.rol === "ik");
if (IKLER.length < 2) dur("En az iki aktif ve giriş hesabı bağlı İK kullanıcısı olmalı (görevler ayrılığı).");
const kullaniciById = new Map(kullanicilar.map((k) => [k.id, k]));
let ikSira = 0;
// Kaydın sahibi, planı giren ya da talebi açan olmayan İK; sırayla
const ikSec = (...haric) => {
  for (let i = 0; i < IKLER.length; i++) {
    const k = IKLER[(ikSira + i) % IKLER.length];
    if (!haric.includes(k.calisan_id) && !haric.includes(`k${k.id}`)) {
      ikSira = (ikSira + i + 1) % IKLER.length;
      return k;
    }
  }
  return null;
};

const sayac = { amirCevabi: 0, ikGeldi: 0, ikDevamsiz: 0, havuzOnay: 0, havuzRet: 0, planOnay: 0, fmTalep: 0, itiraz: 0 };
const hatalar = [];
const hata = (ne, mesaj) => hatalar.push(`${ne}: ${mesaj}`);

console.log(`Hedef: ${YEREL ? `yerel prova veritabanı (${YEREL})` : "SUNUM_DB_URL"}${BUGUN ? ` · bugün ${BUGUN}` : ""}${KURU ? " · KURU (yazmaz)" : ""}`);
console.log(`İK: ${IKLER.map((k) => k.ad_soyad).join(", ")} · senaryo kişisi: ${SENARYO.size}`);

// ---------------------------------------------------------------------
// 1. Sorular: Ekim (hepsi) ve Kasım 1–15 (senaryo kişileri hariç)
// ---------------------------------------------------------------------
const DONEMLER = [
  { ad: "Ekim", bas: "2026-10-01", bit: "2026-10-31", senaryoDahil: true },
  { ad: "Kasım 1–15", bas: "2026-11-01", bit: "2026-11-15", senaryoDahil: false },
];
const SORU_SQL = `select q.id, q.soru_turu, q.durum, q.cevap, q.atanan_id, q.eskale_edilen_id,
    g.id as gun_id, g.is_gunu, g.calisan_id, c.sicil_no, d.ad as departman,
    g.giris_zamani, g.cikis_zamani, g.planli_baslangic, g.planli_bitis, q.onerilen_zaman, q.onerilen_cikis
  from pdks.amir_sorusu q
  join pdks.gun_kaydi g on g.id = q.gun_kaydi_id
  join pdks.calisan c on c.id = g.calisan_id
  join pdks.departman d on d.id = c.departman_id
  where q.durum in ('acik', 'eskale', 'ik_karari_bekliyor') and g.is_gunu between :'bas' and :'bit'
  order by g.is_gunu, q.id`;
const sorulariOku = (dn) => oku(SORU_SQL, { bas: dn.bas, bit: dn.bit })
  .filter((s) => dn.senaryoDahil || !SENARYO.has(s.sicil_no));

// Ardı ardına devamsız: kişinin gün kayıtları sırasıyla; devamsız günler (veritabanındaki + bu çalıştırmada verilen)
const gunler = oku(`select calisan_id, is_gunu, durum from pdks.gun_kaydi
  where is_gunu between '2026-09-25' and '2026-12-07' order by calisan_id, is_gunu`);
const kisiGunleri = new Map();
const devamsizGun = new Set();
gunler.forEach((g) => {
  kisiGunleri.set(g.calisan_id, [...(kisiGunleri.get(g.calisan_id) ?? []), g.is_gunu]);
  if (g.durum === "devamsiz") devamsizGun.add(`${g.calisan_id}|${g.is_gunu}`);
});
const ardArda = (calisanId, gun) => {
  const l = kisiGunleri.get(calisanId) ?? [];
  const i = l.indexOf(gun);
  let n = 1;
  for (let j = i - 1; j >= 0 && devamsizGun.has(`${calisanId}|${l[j]}`); j--) n++;
  for (let j = i + 1; j < l.length && devamsizGun.has(`${calisanId}|${l[j]}`); j++) n++;
  return n;
};

// "Hiç okutma yok" sorularının kararı önceden planlanır: departman ve dönem içinde karıştırılır, ~%85'i devamsız,
// her departmanda en az biri devamsız; ardı ardına 2 günü aşacak olan "geldi" olur.
const DEVAMSIZ_PAYI = 0.85;
function devamsizPlani(sorular) {
  const plan = new Map(); // soru id -> true (devamsız) / false (geldi)
  const gruplar = new Map();
  sorular.filter((s) => s.soru_turu === "hic_kayit_yok").forEach((s) => {
    gruplar.set(s.departman, [...(gruplar.get(s.departman) ?? []), s]);
  });
  [...gruplar.keys()].sort().forEach((dep) => {
    const l = karistir([...gruplar.get(dep)]);
    const hedef = Math.max(1, Math.round(l.length * DEVAMSIZ_PAYI));
    l.forEach((s, i) => plan.set(s.id, i < hedef));
  });
  return plan;
}

// "Geldi" kararında yazılacak saatler: günde olmayan saat; kanıt saati varsa o, yoksa vardiya planı
function geldiSaatleri(s) {
  if (s.soru_turu === "vardiya_uyusmazligi") return { giris: s.onerilen_zaman ?? s.giris_zamani, cikis: s.onerilen_cikis ?? s.cikis_zamani };
  const girisTuru = ["giris_yok", "kanit_vardiya_sonrasi", "ariza_kaniti_yok", "hic_kayit_yok"].includes(s.soru_turu);
  return {
    giris: s.giris_zamani ? null : (girisTuru ? s.onerilen_zaman : null) ?? s.planli_baslangic,
    cikis: s.cikis_zamani ? null : (s.soru_turu === "cikis_yok" ? s.onerilen_zaman : null) ?? s.planli_bitis,
  };
}

function ikKarari(s, devamsiz, amirDedi) {
  const ik = ikSec(s.calisan_id);
  if (!ik) return hata(`soru ${s.id}`, "kararı verecek İK bulunamadı");
  if (devamsiz && ardArda(s.calisan_id, s.is_gunu) <= 2) {
    const gerekce = amirDedi ? "Amir \"gelmedi\" dedi; mazeret ya da belge sunulmadı." : "Haber verilmeden gelinmedi; mazeret ya da belge sunulmadı.";
    const c = cagir(ik, "pdks.soru_ik_karari", ":soru, true, :'gerekce'", { soru: s.id, gerekce });
    if (c.tamam) {
      devamsizGun.add(`${s.calisan_id}|${s.is_gunu}`);
      sayac.ikDevamsiz++;
      return;
    }
    hata(`soru ${s.id} (devamsız)`, c.mesaj); // devamsız olamıyorsa (ör. izin) "geldi" denenir
  }
  const { giris, cikis } = geldiSaatleri(s);
  const gerekce = amirDedi ? "Amir teyidi sonrası çalıştığı doğrulandı; eksik saat vardiya planından yazıldı."
    : "Çalıştığı doğrulandı; eksik saat kanıt kaydından ya da vardiya planından yazıldı.";
  const c = cagir(ik, "pdks.soru_ik_karari", ":soru, false, :'gerekce', nullif(:'giris', '')::timestamptz, nullif(:'cikis', '')::timestamptz",
    { soru: s.id, gerekce, giris: giris ?? "", cikis: cikis ?? "" });
  if (c.tamam) sayac.ikGeldi++;
  else hata(`soru ${s.id} (geldi)`, c.mesaj);
}

for (const dn of DONEMLER) {
  // a) Amirde bekleyen sorular: sorumlu amir (iletildiyse üst amir) cevaplar
  const sorular = sorulariOku(dn);
  const plan = devamsizPlani(sorular);
  for (const s of sorular.filter((x) => x.durum !== "ik_karari_bekliyor")) {
    const sorumlu = kullaniciById.get(s.durum === "eskale" && s.eskale_edilen_id ? s.eskale_edilen_id : s.atanan_id);
    // Sorumlu amir değilse (İK'ya atanmış / iletilmiş) ya da kendi günü ise karar İK'nındır (b'de)
    if (!sorumlu || sorumlu.rol !== "amir" || sorumlu.calisan_id === s.calisan_id) continue;
    const gelmedi = plan.get(s.id) === true;
    const c = cagir(sorumlu, "pdks.soru_cevapla", ":soru, :'cevap'", { soru: s.id, cevap: gelmedi ? "gelmedi" : "geldi_saat_dogru" });
    if (c.tamam) sayac.amirCevabi++;
    else hata(`soru ${s.id} (amir)`, c.mesaj);
  }
  // b) İK'da bekleyenler (amirin "gelmedi" dedikleri dahil) ve İK'ya atanmış / iletilmiş sorular
  for (const s of KURU ? sorular : sorulariOku(dn)) {
    const amirDedi = s.cevap === "gelmedi" || s.cevap === "bilmiyorum";
    ikKarari(s, plan.get(s.id) === true, amirDedi);
  }
}

// ---------------------------------------------------------------------
// 2. Ekim: onaysız fazla mesai havuzu, fazla mesai talepleri, geriye dönük planlar, itirazlar
// ---------------------------------------------------------------------
const havuz = oku(`select h.id, h.calisan_id, h.tur, h.dakika from pdks.fazla_mesai_inceleme h
  where h.durum = 'inceleme_bekliyor' and h.is_gunu between '2026-10-01' and '2026-10-31' order by h.is_gunu, h.id`);
// Yaklaşık %15'i gerekçeli ret: kayıtlar tohumla karıştırılır, ilk "ret sayısı" kadarı reddedilir
const RET_PAYI = 0.15;
const reddedilecek = new Set(karistir([...havuz]).slice(0, havuz.length >= 3 ? Math.max(1, Math.round(havuz.length * RET_PAYI)) : 0).map((h) => h.id));
for (const h of havuz) {
  const ik = ikSec(h.calisan_id);
  if (!ik) { hata(`havuz ${h.id}`, "İK bulunamadı"); continue; }
  const ret = (gerekce) => {
    const c = cagir(ik, "pdks.fazla_mesai_inceleme_karar", ":id, false, :'gerekce'", { id: h.id, gerekce });
    if (c.tamam) sayac.havuzRet++;
    else hata(`havuz ${h.id} (ret)`, c.mesaj);
  };
  if (reddedilecek.has(h.id)) { ret("Önceden alınmış fazla mesai onayı ve iş gereği bulunmadı."); continue; }
  const c = cagir(ik, "pdks.fazla_mesai_inceleme_karar", ":id, true", { id: h.id });
  if (c.tamam) sayac.havuzOnay++;
  // Onay kurala takılırsa (ör. yazılı onay yok, yıllık sınır) gerekçeli ret
  else ret(`Onaylanamadı: ${c.mesaj}`.slice(0, 900));
}

const talepler = oku(`select p.id, p.calisan_id, p.talep_eden_id from pdks.fazla_mesai_plani p
  where p.durum = 'talep' and p.is_gunu between '2026-10-01' and '2026-10-31' order by p.is_gunu, p.id`);
for (const t of talepler) {
  const ik = ikSec(t.calisan_id, `k${t.talep_eden_id}`);
  const c = ik ? cagir(ik, "pdks.fazla_mesai_karar", ":id, true", { id: t.id }) : { tamam: false, mesaj: "İK bulunamadı" };
  if (c.tamam) sayac.fmTalep++;
  else hata(`fazla mesai talebi ${t.id}`, c.mesaj);
}

const planlar = oku(`select p.id, p.calisan_id, p.giren_id from pdks.vardiya_plani p
  where p.ik_onay_durumu = 'bekliyor' and p.tarih between '2026-10-01' and '2026-10-31' order by p.tarih, p.id`);
for (const p of planlar) {
  const ik = ikSec(p.calisan_id, `k${p.giren_id}`);
  const c = ik ? cagir(ik, "pdks.vardiya_plani_onayla", ":id, true", { id: p.id }) : { tamam: false, mesaj: "İK bulunamadı" };
  if (c.tamam) sayac.planOnay++;
  else hata(`plan ${p.id}`, c.mesaj);
}

const itirazlar = oku(`select i.id, i.calisan_id from pdks.itiraz i
  join pdks.gun_kaydi g on g.id = i.gun_kaydi_id
  where i.durum in ('acik', 'inceleniyor') and g.is_gunu between '2026-10-01' and '2026-10-31' order by i.id`);
for (const i of itirazlar) {
  const ik = ikSec(i.calisan_id);
  const c = ik ? cagir(ik, "pdks.itiraz_karar", ":id, false, :'aciklama'",
    { id: i.id, aciklama: "Kayıtlar incelendi; düzeltme gerektiren bir durum bulunmadı." }) : { tamam: false, mesaj: "İK bulunamadı" };
  if (c.tamam) sayac.itiraz++;
  else hata(`itiraz ${i.id}`, c.mesaj);
}

// ---------------------------------------------------------------------
// 3. Özet
// ---------------------------------------------------------------------
console.log(`
Sorular: ${sayac.amirCevabi} amir cevabı · İK kararı ${sayac.ikGeldi} "geldi", ${sayac.ikDevamsiz} "devamsız"
Ekim fazla mesai havuzu: ${sayac.havuzOnay} onay, ${sayac.havuzRet} gerekçeli ret · fazla mesai talebi: ${sayac.fmTalep} · geriye dönük plan: ${sayac.planOnay} · itiraz: ${sayac.itiraz}`);

const acik = oku(`select to_char(g.is_gunu, 'YYYY-MM') as ay, (g.is_gunu >= '2026-11-16') as ikinci_yari, count(*) as n
  from pdks.amir_sorusu q join pdks.gun_kaydi g on g.id = q.gun_kaydi_id
  where q.durum in ('acik', 'eskale', 'ik_karari_bekliyor') group by 1, 2 order by 1, 2`);
console.log(`Açık kalan soru: ${acik.map((a) => `${a.ay}${a.ay === "2026-11" ? (a.ikinci_yari ? " (16+)" : " (1–15)") : ""} ${a.n}`).join(", ") || "yok"}`);

const oranlar = oku(`select departman, ay, calisilan_gun, devamsiz_gun from pdks.v_departman_ozet
  where yil = 2026 and ay in (10, 11) order by departman, ay`);
const tablo = new Map();
oranlar.forEach((o) => {
  const t = tablo.get(o.departman) ?? {};
  const toplam = Number(o.calisilan_gun) + Number(o.devamsiz_gun);
  t[o.ay] = toplam ? `%${((Number(o.calisilan_gun) / toplam) * 100).toFixed(1).replace(".", ",")} (${o.devamsiz_gun})` : "—";
  tablo.set(o.departman, t);
});
console.log("\nDevam oranı (devamsız gün)     Ekim            Kasım");
[...tablo.entries()].forEach(([d, t]) => console.log(`  ${d.padEnd(40)} ${(t[10] ?? "—").padEnd(15)} ${t[11] ?? "—"}`));

if (hatalar.length) {
  console.log(`\nUyarı: ${hatalar.length} işlem yapılamadı:`);
  hatalar.forEach((h) => console.log(`  - ${h}`));
}

// ---------------------------------------------------------------------
// 4. --kilitle-ekim: normal yoldan (zorla DEĞİL) kilit; reddedilirse kalan engeller listelenir
// ---------------------------------------------------------------------
if (KILITLE && !KURU) {
  const ik = IKLER[0];
  const c = cagir(ik, "pdks.ay_kilitle", "2026::smallint, 10::smallint, false, null");
  if (c.tamam) {
    console.log("\nEkim 2026 kilitlendi (normal yoldan).");
  } else {
    console.log(`\nEkim kilitlenemedi: ${c.mesaj}`);
    const k = cagir(ik, "pdks.ay_kilit_on_kontrol", "2026::smallint, 10::smallint");
    const engeller = k.tamam ? JSON.parse(k.cikti.split("\n").pop()).engeller ?? [] : [];
    engeller.forEach((e) => console.log(`  - ${e.kod}: ${e.mesaj}`));
    process.exit(1);
  }
}
