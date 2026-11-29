// =====================================================================
// 7 Aralık demosunun yerel provası (tek komut, repo kökünden):
//   node scripts/demo_prova.mjs
//
// Yerel Supabase kümesinde AYRI bir veritabanı (atlas_prova) kurar; seed'li 'postgres' veritabanına
// dokunmaz. Canlıya hiçbir şey göndermez: bağlantı `supabase status` çıktısındaki YEREL adresten alınır
// ve adres 127.0.0.1 / localhost değilse betik durur. Adres ekrana yazılmaz.
//
// Adımlar: migration'lar → supabase/canli/kurulum.sql → 6 Aralık kurulum verisi (--bit 2026-12-05,
// veri/prova/) → gece işi 1 Ekim–5 Aralık → 25 giriş hesabının taklidi → demo/ dosyaları İK oturumuyla
// pdks.dosya_yukle ile (Veri Aktarımı ekranının çağırdığı fonksiyon) → 7 Aralık gece işi → özet.
// "Bugün" deneme veritabanında pdks.test_bugun ile 6 / 7 Aralık sayılır (yalnızca postgres oturumu;
// canlıda bu yol yoktur).
//
// Seçenek: --veritabani <ad> (varsayılan atlas_prova). Süre ~4–5 dk.
// =====================================================================
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const arg = (ad, varsayilan) => {
  const i = process.argv.indexOf(`--${ad}`);
  return i > 0 ? process.argv[i + 1] : varsayilan;
};
const AD = arg("veritabani", "atlas_prova");
if (!/^[a-z_][a-z0-9_]{0,40}$/.test(AD) || AD === "postgres") throw new Error("Veritabanı adı geçersiz.");

// Yerel bağlantı (supabase status). Adres yazdırılmaz.
const durum = execFileSync("supabase", ["status", "-o", "env"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const temel = /^DB_URL="?([^"\n]+)"?$/m.exec(durum)?.[1];
if (!temel) throw new Error("Yerel Supabase çalışmıyor (supabase start).");
const url = new URL(temel);
if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) throw new Error("Bağlantı yerel değil; prova yalnızca yerelde çalışır.");
const adres = (db) => { const u = new URL(temel); u.pathname = `/${db}`; return u.toString(); };

// Hata olursa yalnızca veritabanının mesajı gösterilir (komut satırındaki adres ve değişkenler yazılmaz)
const psql = (db, girdi, degiskenler = {}) => {
  try {
    return execFileSync("psql", [adres(db), "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1",
      ...Object.entries(degiskenler).flatMap(([k, v]) => ["-v", `${k}=${v}`]), "-f", "-"],
      { input: girdi, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] }).trim();
  } catch (e) {
    console.error(`\nHATA (${db}): ${String(e.stderr ?? "").trim() || "psql çalışmadı"}`);
    process.exit(1);
  }
};
const adim = (metin) => console.log(`\n▸ ${metin}`);
const sure = Date.now();

adim(`Deneme veritabanı: ${AD}`);
psql("postgres", `drop database if exists ${AD};\ncreate database ${AD};`);
// Migration'lar küme genelinde bir rol açıp kapatır; yarım kalmış bir provadan kalmışsa temizlenir
psql("postgres", "drop role if exists pdks_uygulama;");
psql(AD, `
create schema if not exists extensions;
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
-- pg_cron yalnızca 'postgres' veritabanında kurulabilir: provada taklidi
create schema cron;
create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text, active boolean default true);
create function cron.schedule(p_ad text, p_zaman text, p_komut text) returns bigint language sql as $$
  insert into cron.job (jobname, schedule, command) values (p_ad, p_zaman, p_komut)
  on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
`);

const migrationlar = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort();
adim(`${migrationlar.length} migration`);
for (const f of migrationlar) {
  const sql = readFileSync(join("supabase/migrations", f), "utf8").replace(/^create extension if not exists pg_cron;$/m, "-- (prova: pg_cron taklidi)");
  psql(AD, sql);
}
psql(AD, readFileSync("supabase/canli/kurulum.sql", "utf8"));

adim("6 Aralık kurulum verisi (--bit 2026-12-05) ve yükleme");
execFileSync("node", ["scripts/sentetik_veri.mjs", "--kurulum", "--bas", "2026-10-01", "--bit", "2026-12-05", "--cikti", "veri/prova"], { stdio: "ignore" });
// Zimmet zaman kuralı now()'a bakar; 6 Aralık'tan önce yapılan provada yalnızca bu veritabanında yükleme süresince kapatılır
const erken = new Date().toISOString().slice(0, 10) < "2026-12-06";
if (erken) psql(AD, "alter table pdks.gecici_kart_zimmet disable trigger gecici_kart_zimmet_a_zaman;");
let yukle;
try {
  yukle = execFileSync("psql", [adres(AD), "-X", "-v", "ON_ERROR_STOP=1", "-f", "veri/prova/yukle.sql"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
} catch (e) {
  console.error(`\nHATA (yukle.sql): ${String(e.stderr ?? "").trim()}`);
  process.exit(1);
}
if (erken) psql(AD, "alter table pdks.gecici_kart_zimmet enable trigger gecici_kart_zimmet_a_zaman;");
psql(AD, "analyze pdks.ham_okutma; analyze pdks.kanit_kaydi; analyze pdks.vardiya_plani; analyze pdks.calisan; analyze pdks.kart;");
console.log(yukle.split("\n").filter((x) => x.includes("COMMIT")).length ? "  yukle.sql tamam (kontrol bloğu geçti)" : yukle);

adim("Gece işi 1 Ekim–5 Aralık");
console.log("  " + psql(AD, `set pdks.test_bugun = '2026-12-06';
select format('select pdks.gece_isi_calistir(%L)', g::date) from generate_series(date '2026-10-01', date '2026-12-05', interval '1 day') g \\gexec
select string_agg(durum || ' ' || n, ', ') from (select durum, count(*) n from pdks.gece_isi group by durum) x;`).split("\n").pop());

adim("Giriş hesaplarının taklidi (auth.users) ve bağlama");
console.log("  bağlı hesap: " + psql(AD, `insert into auth.users (email) select eposta from pdks.kullanici;
update pdks.kullanici k set auth_kullanici_id = u.id from auth.users u where lower(u.email) = lower(k.eposta);
select count(*) from pdks.kullanici where auth_kullanici_id is not null;`));

// Demo dosyaları: ekranla aynı biçimde (zaman +03:00, satir_no, dosya özeti = dosyanın SHA-256'sı)
// Demoda dosyaları İK uzmanı yükler (docs/demo_akisi.md)
const ik = psql(AD, `select k.auth_kullanici_id from pdks.kullanici k where k.eposta like 'elif.sen@%' and k.rol = 'ik' and k.aktif;`);
if (!ik) throw new Error("İK uzmanı (Elif Şen) bulunamadı.");
const once = psql(AD, "select coalesce(max(id), 0) || ' ' || (select coalesce(max(id), 0) from pdks.amir_sorusu) from pdks.uyari;").split(" ");
const sira = ["pdks_20261206.csv", "kapi_20261206.csv", "servis_20261206.csv",
  "pdks_20261207.csv", "kapi_20261207.csv", "yemekhane_20261207.csv", "servis_20261207.csv"];
adim("Demo dosyaları (İK oturumu, pdks.dosya_yukle)");
for (const ad of sira) {
  const icerik = readFileSync(join("demo", ad));
  const [, ...satirlar] = icerik.toString("utf8").trim().split("\n");
  const json = satirlar.map((s, i) => {
    const [okuyucu, kart_no, zaman, yon] = s.split(";");
    return { okuyucu, kart_no, zaman: `${zaman.replace(" ", "T")}+03:00`, yon: yon || null, satir_no: i + 2 };
  });
  const [kaynak, tarih] = ad.replace(".csv", "").split("_");
  const sonuc = psql(AD, `set pdks.test_bugun = '2026-12-07';
select set_config('request.jwt.claim.sub', :'ik', false) is not null;
select pdks.dosya_yukle(:'kaynak', :'ad', :'gun'::date, :'satirlar'::jsonb, :'ozet') as aktarim_id \\gset
select satir_sayisi from pdks.aktarim where id = :aktarim_id;`,
  { ik, kaynak, ad, gun: `${tarih.slice(0, 4)}-${tarih.slice(4, 6)}-${tarih.slice(6)}`, satirlar: JSON.stringify(json),
    ozet: createHash("sha256").update(icerik).digest("hex") }).split("\n").pop();
  console.log(`  ${ad}: ${sonuc} satır`);
}

adim("7 Aralık gece işi");
console.log(psql(AD, `set pdks.test_bugun = '2026-12-07';
select pdks.gece_isi_calistir('2026-12-07') is not null;
select '  durum: ' || durum || E'\\n  özet: ' || ozet::text from pdks.gece_isi where islenen_gun = '2026-12-07';
select '  7 Aralık gün kaydı: ' || count(*) || ' (' || string_agg(distinct durum, ', ') || ')' from pdks.gun_kaydi where is_gunu = '2026-12-07';
select '  yeni soru: ' || coalesce(string_agg(soru_turu || ' ' || n, ', '), 'yok') from (select soru_turu, count(*) n from pdks.amir_sorusu where id > ${Number(once[1])} group by 1 order by 1) x;
select '  yeni uyarı: ' || coalesce(string_agg(tur || ' ' || n, ', '), 'yok') from (select tur, count(*) n from pdks.uyari where id > ${Number(once[0])} group by 1 order by 1) x;`).split("\n").filter((x) => !/^[tf]$/.test(x)).join("\n"));
console.log(`\nProva hazır (${Math.round((Date.now() - sure) / 1000)} sn). Veritabanı: ${AD}. Silmek için: dropdb ile ya da bu betik yeniden çalışınca kendiliğinden.`);
