// Yük testi ölçümleri (YALNIZCA YEREL). Canlıya ya da sunum projesine asla gitmez.
//
// Ölçer:
//   1. Gece işi: Ekim 2026, --http-gun'den önceki günler psql'den (pg_cron gibi, süre sınırı yok), gün gün süre.
//      --http-gun (varsayılan 31 Ekim) ekrandaki düğmeyle aynı yoldan: İK oturumuyla HTTP gece_isi_tetikle (8 sn sınırı).
//   2. Ekran sorguları: ekranların okuduğu tablo / görünümler, rol başına, bütün sayfalar
//      (PostgREST sayfa başına en çok 1000 satır verir; ekran da sayfa sayfa okur). 5 tekrar.
//   3. Eşzamanlı kullanıcı: N sanal kullanıcı (İK, amir, yönetici dönüşümlü) D saniye boyunca
//      art arda ekran sorgusu (ilk sayfa) gönderir; istek / sn, p50 / p95 / p99, hata.
//
// Önce: yerel veri yüklü, gece işi Ekim için çalışmamış olmalı;
//       node scripts/postman_yerel_hazirla.mjs (demo hesapları ve postman/ortam.yerel.json).
// Kullanım:
//   node scripts/yuk_testi.mjs --etiket gercek            # sonuç: veri/yuk_testi/gercek.json
//   node scripts/yuk_testi.mjs --etiket yuk --vu 25,100 --sure 30
// psql PATH'te değilse: PSQL=C:\...\psql.exe
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const arg = (ad, v) => { const i = process.argv.indexOf(`--${ad}`); return i > 0 ? process.argv[i + 1] : v; };
const ETIKET = arg('etiket', 'olcum');
const VU = arg('vu', '25,100').split(',').map(Number);
const SURE = Number(arg('sure', '30'));
const TEKRAR = 5;
// Düğmenin (HTTP) deneneceği gün; ondan önceki Ekim günleri psql'den işlenir (varsayılan: 31 Ekim)
const HTTP_GUN = arg('http-gun', '2026-10-31');
const atla = (ad) => process.argv.includes(`--${ad}-atla`);

// --- Yerel adres denetimi ------------------------------------------------------------------
function cliBul() {
  if (process.env.SUPABASE_CLI) return process.env.SUPABASE_CLI;
  const y = process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'supabase-cli', 'supabase.exe');
  return y && existsSync(y) ? y : 'supabase';
}
const durum = {};
for (const s of execFileSync(cliBul(), ['status', '-o', 'env'], { encoding: 'utf8' }).split(/\r?\n/)) {
  const m = s.match(/^([A-Z_]+)="?(.*?)"?$/); if (m) durum[m[1]] = m[2];
}
const yerelMi = (a) => { try { return ['127.0.0.1', 'localhost'].includes(new URL(a).hostname); } catch { return false; } };
const ortam = Object.fromEntries(JSON.parse(readFileSync('postman/ortam.yerel.json', 'utf8')).values.map((v) => [v.key, v.value]));
if (!yerelMi(durum.DB_URL) || !yerelMi(ortam.url)) { console.error('DUR: adres yerel değil. Hiçbir şey yapılmadı.'); process.exit(1); }
const PSQL = process.env.PSQL || 'psql';
const sql = (q) => execFileSync(PSQL, [durum.DB_URL, '-v', 'ON_ERROR_STOP=1', '-Atc', q], { encoding: 'utf8' }).trim();

// --- Yardımcılar ----------------------------------------------------------------------------
const E = (a) => `${a}@atlastrafo.example.com`;
const HESAP = { ik: 'elif.sen', amir: 'hasan.yilmaz', yonetici: 'nur.tekin' };
const token = {};
for (const [rol, ad] of Object.entries(HESAP)) {
  const r = await fetch(`${ortam.url}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: { apikey: ortam.anahtar, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: E(ad), password: ortam.sifre }),
  });
  if (!r.ok) { console.error(`Giriş başarısız: ${rol}. Önce node scripts/postman_yerel_hazirla.mjs`); process.exit(1); }
  token[rol] = (await r.json()).access_token;
}
const yuzdelik = (d, p) => { if (!d.length) return null; const s = [...d].sort((a, b) => a - b); return +s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)].toFixed(1); };
const ortanca = (d) => yuzdelik(d, 50);

async function oku(rol, yol, sayfa = 0) {
  const t0 = performance.now();
  const r = await fetch(`${ortam.url}/rest/v1/${yol}`, {
    headers: { apikey: ortam.anahtar, Authorization: `Bearer ${token[rol]}`, 'Accept-Profile': 'pdks',
      Range: `${sayfa * 1000}-${sayfa * 1000 + 999}`, 'Range-Unit': 'items' },
  });
  const govde = await r.text();
  const ms = performance.now() - t0;
  let satir = 0; try { satir = JSON.parse(govde).length ?? 0; } catch { /* hata gövdesi */ }
  return { ok: r.ok, durum: r.status, ms, satir, hata: r.ok ? null : govde.slice(0, 160) };
}
async function tumSayfalar(rol, yol) {           // ekranın sayfalı okuması gibi
  let toplam = 0, satir = 0, sayfa = 0;
  for (;;) {
    const s = await oku(rol, yol, sayfa);
    toplam += s.ms;
    if (!s.ok) return { ok: false, ms: toplam, satir, sayfa: sayfa + 1, hata: s.hata };
    satir += s.satir; sayfa++;
    if (s.satir < 1000) return { ok: true, ms: toplam, satir, sayfa };
  }
}

// Ekran sorguları: app/ altındaki sayfaların okuduğu tablo ve görünümler (Ekim 2026)
const EKRAN = [
  ['amir', 'Departmanlar: departman özeti', 'v_departman_ozet?select=*&yil=eq.2026&ay=eq.10&order=departman'],
  ['amir', 'Departmanlar: esnek mesai', 'v_esnek_mesai?select=*&yil=eq.2026&ay=eq.10'],
  ['amir', 'Çalışanlar listesi', 'calisan?select=id,sicil_no,ad,soyad,departman_id,aktif&order=sicil_no'],
  ['amir', 'Ekibin Ekim gün kayıtları', 'gun_kaydi?select=id,calisan_id,is_gunu,durum,giris_zamani,cikis_zamani,calisma_dk&is_gunu=gte.2026-10-01&is_gunu=lte.2026-10-31&order=id'],
  ['amir', 'Sorularım (açık)', 'amir_sorusu?select=*&durum=eq.acik&order=id'],
  ['ik', 'Departmanlar: departman özeti', 'v_departman_ozet?select=*&yil=eq.2026&ay=eq.10&order=departman'],
  ['ik', 'Puantaj: canlı puantaj (Ekim)', 'v_puantaj_canli?select=*&yil=eq.2026&ay=eq.10&order=calisan_id'],
  ['ik', 'Uyarılar (görülmemiş)', 'uyari?select=id,tur,calisan_id,mesaj,olusturma_zamani&goruldu=eq.false&order=id.desc'],
  ['ik', 'Sorular (bütün açıklar)', 'amir_sorusu?select=*&durum=in.(acik,eskale,ik_karari_bekliyor)&order=id'],
  ['ik', 'Bir günün bütün gün kayıtları', 'gun_kaydi?select=*&is_gunu=eq.2026-10-15&order=id'],
  ['ik', 'Düzeltmeler (Ekim)', 'duzeltme?select=id,gun_kaydi_id,alan,eski_deger,yeni_deger,kaynak,yapilma_zamani&order=id'],
  ['yonetici', 'Departmanlar: departman özeti', 'v_departman_ozet?select=*&yil=eq.2026&ay=eq.10&order=departman'],
  ['yonetici', 'Çalışanlar listesi', 'calisan?select=id,sicil_no,ad,soyad,departman_id,aktif&order=sicil_no'],
];

const sonuc = { etiket: ETIKET, tarih: new Date().toISOString(), veri: {}, gece_isi: {}, ekran: [], eszamanli: [] };
sonuc.veri = JSON.parse(sql(`select json_build_object(
  'calisan', (select count(*) from pdks.calisan), 'aktif_calisan', (select count(*) from pdks.calisan where aktif),
  'vardiya_plani', (select count(*) from pdks.vardiya_plani), 'ham_okutma', (select count(*) from pdks.ham_okutma),
  'kanit_kaydi', (select count(*) from pdks.kanit_kaydi))`));
console.log(`[${ETIKET}] veri:`, sonuc.veri);

// --- 1) Gece işi ----------------------------------------------------------------------------
if (!atla('gece')) {
  const gunler = Array.from({ length: 31 }, (_, i) => `2026-10-${String(i + 1).padStart(2, '0')}`).filter((g) => g < HTTP_GUN);
  // --gece-psql-atla: günler daha önce işlendiyse yalnızca süreleri okunur
  if (!atla('gece-psql')) {
    const betik = gunler.map((g) => `select pdks.gece_isi_calistir('${g}');`).join('\n');
    const p = spawnSync(PSQL, [durum.DB_URL, '-v', 'ON_ERROR_STOP=1', '-At', '-f', '-'], { input: betik, encoding: 'utf8', maxBuffer: 1 << 26 });
    if (p.status !== 0) { console.error(p.stderr); process.exit(1); }
  }
  // Gün süreleri gece_isi tablosundan (başlangıç–bitiş): psql çıktısı ayrıştırılmaz
  const gunSure = JSON.parse(sql(`select coalesce(json_agg(json_build_object('gun', islenen_gun, 'durum', durum,
      'ms', round(extract(epoch from bitis - baslangic) * 1000)) order by islenen_gun), '[]')
    from pdks.gece_isi where islenen_gun between '2026-10-01' and '${gunler.at(-1)}'`));
  if (gunSure.length !== gunler.length) { console.error(`İşlenen gün sayısı tutmadı: ${gunSure.length} / ${gunler.length}`); process.exit(1); }
  // 31 Ekim: ekrandaki düğmenin yolu. Uzun süre boşta kalan bağlantı yeniden kullanılmasın diye yeni oturum
  // ve "Connection: close"; ağ hatasında bir kez daha denenir.
  const giris = () => fetch(`${ortam.url}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: { apikey: ortam.anahtar, 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ email: E(HESAP.ik), password: ortam.sifre }),
  });
  const ikGiris = await giris().catch(() => giris());
  token.ik = (await ikGiris.json()).access_token;
  const tetikle = () => fetch(`${ortam.url}/rest/v1/rpc/gece_isi_tetikle`, {
    method: 'POST',
    headers: { apikey: ortam.anahtar, Authorization: `Bearer ${token.ik}`, 'Content-Profile': 'pdks',
      'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ p_baslangic: HTTP_GUN }),
  });
  const t0 = performance.now();
  const r = await tetikle().catch(() => tetikle());
  const govde = await r.text();
  const httpMs = Math.round(performance.now() - t0);
  const isGunleri = gunSure.filter((x) => ![0, 6].includes(new Date(x.gun + 'T12:00:00Z').getUTCDay()) && x.gun !== '2026-10-29');
  sonuc.gece_isi = {
    psql: { gun: gunSure.length, toplam_sn: +(gunSure.reduce((t, x) => t + x.ms, 0) / 1000).toFixed(1),
      is_gunu_ortanca_ms: ortanca(isGunleri.map((x) => x.ms)), en_uzun_ms: Math.max(...gunSure.map((x) => x.ms)), gunler: gunSure },
    http: { gun: HTTP_GUN, durum: r.status, ms: httpMs, cevap: govde.slice(0, 300) },
    durumlar: sql(`select string_agg(durum || ' ' || n, ', ') from (select durum, count(*) n from pdks.gece_isi group by durum) x`),
    uretilen: JSON.parse(sql(`select json_build_object('gun_kaydi', (select count(*) from pdks.gun_kaydi where is_gunu between '2026-10-01' and '2026-10-31'),
      'duzeltme', (select count(*) from pdks.duzeltme), 'amir_sorusu', (select count(*) from pdks.amir_sorusu), 'uyari', (select count(*) from pdks.uyari))`)),
  };
  sql('analyze');
  console.log(`[${ETIKET}] gece işi: ${sonuc.gece_isi.psql.toplam_sn} sn / 30 gün, iş günü ortanca ${sonuc.gece_isi.psql.is_gunu_ortanca_ms} ms, en uzun ${sonuc.gece_isi.psql.en_uzun_ms} ms; HTTP ${HTTP_GUN}: ${r.status} ${httpMs} ms`);
}

// --- 2) Ekran sorguları ---------------------------------------------------------------------
if (!atla('ekran')) {
  for (const [rol, ad, yol] of EKRAN) {
    const olcum = [];
    for (let i = 0; i < TEKRAR; i++) olcum.push(await tumSayfalar(rol, yol));
    const s = { rol, ekran: ad, satir: olcum[0].satir, sayfa: olcum[0].sayfa, ortanca_ms: ortanca(olcum.map((x) => x.ms)),
      en_uzun_ms: +Math.max(...olcum.map((x) => x.ms)).toFixed(1), hata: olcum.find((x) => !x.ok)?.hata ?? null };
    sonuc.ekran.push(s);
    console.log(`[${ETIKET}] ${rol.padEnd(8)} ${ad.padEnd(34)} ${String(s.satir).padStart(6)} satır ${String(s.sayfa).padStart(2)} sayfa  ortanca ${s.ortanca_ms} ms  en uzun ${s.en_uzun_ms} ms${s.hata ? '  HATA ' + s.hata : ''}`);
  }
}

// --- 3) Eşzamanlı kullanıcı -----------------------------------------------------------------
if (!atla('eszamanli')) {
  const roller = ['ik', 'amir', 'yonetici'];
  for (const n of VU) {
    const sureler = []; const hatalar = {}; const ornekHata = {}; let istek = 0;
    const bitis = performance.now() + SURE * 1000;
    const kullanici = async (i) => {
      const rol = roller[i % roller.length];
      const liste = EKRAN.filter((x) => x[0] === rol);
      while (performance.now() < bitis) {
        const [, , yol] = liste[Math.floor(Math.random() * liste.length)];
        const s = await oku(rol, yol).catch((e) => ({ ok: false, durum: 'ag', ms: 0, hata: `${e?.message} ${e?.cause?.code ?? e?.cause?.message ?? ''}` }));
        istek++;
        if (s.ok) sureler.push(s.ms);
        else { hatalar[s.durum] = (hatalar[s.durum] ?? 0) + 1; ornekHata[s.durum] ??= s.hata; }
      }
    };
    const t0 = performance.now();
    await Promise.all(Array.from({ length: n }, (_, i) => kullanici(i)));
    const gecen = (performance.now() - t0) / 1000;
    const s = { sanal_kullanici: n, sure_sn: +gecen.toFixed(1), istek, istek_sn: +(istek / gecen).toFixed(1),
      p50_ms: yuzdelik(sureler, 50), p95_ms: yuzdelik(sureler, 95), p99_ms: yuzdelik(sureler, 99),
      en_uzun_ms: sureler.length ? +Math.max(...sureler).toFixed(1) : null, hata: hatalar, ornek_hata: ornekHata };
    sonuc.eszamanli.push(s);
    console.log(`[${ETIKET}] ${n} eşzamanlı kullanıcı, ${s.sure_sn} sn: ${istek} istek (${s.istek_sn}/sn), p50 ${s.p50_ms} ms, p95 ${s.p95_ms} ms, p99 ${s.p99_ms} ms, hata ${JSON.stringify(hatalar)} ${JSON.stringify(ornekHata)}`);
  }
}

mkdirSync('veri/yuk_testi', { recursive: true });
writeFileSync(`veri/yuk_testi/${ETIKET}.json`, JSON.stringify(sonuc, null, 2) + '\n');
console.log(`Sonuç: veri/yuk_testi/${ETIKET}.json`);
