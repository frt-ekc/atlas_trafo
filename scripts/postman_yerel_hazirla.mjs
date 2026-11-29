// Postman / Newman testi için YEREL Supabase'i hazırlar. Canlıya ya da sunum projesine asla gitmez.
//
// Ne yapar:
//   1. `supabase status -o env` çıktısından yerel adresi ve anahtarları okur (ekrana yazmaz).
//      Adres 127.0.0.1 ya da localhost değilse hiçbir şey yapmadan durur.
//   2. 10 demo hesabını (docs/ornek_veri.md) yerel Auth'ta açar; varsa şifresini yeniler.
//      Şifre her çalıştırmada rastgele üretilir.
//   3. Hesapları e-postayla pdks.kullanici'ya bağlar (seed.sql'in 10. bölümündeki sorgu).
//   4. postman/ortam.yerel.json dosyasını yazar (adres, yayınlanabilir anahtar, şifre).
//      Bu dosya .gitignore'dadır; repoya yalnızca boş postman/ortam.ornek.json girer.
//
// Kullanım (repo kökünden, yerel Supabase çalışırken):
//   node scripts/postman_yerel_hazirla.mjs
// Supabase CLI PATH'te değilse yolu verilir: SUPABASE_CLI=C:\...\supabase.exe node scripts/postman_yerel_hazirla.mjs
// psql PATH'te değilse: PSQL=C:\...\psql.exe
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DEMO_HESAPLARI = [
  'elif.sen', 'ahmet.er', 'hasan.yilmaz', 'serkan.ozturk', 'zeynep.acar',
  'levent.sari', 'recep.bayram', 'nur.tekin', 'tuba.erkoc', 'alper.cinar',
].map((ad) => `${ad}@atlastrafo.example.com`);

function cliBul() {
  if (process.env.SUPABASE_CLI) return process.env.SUPABASE_CLI;
  const yerel = process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'supabase-cli', 'supabase.exe');
  return yerel && existsSync(yerel) ? yerel : 'supabase';
}

// 1) Yerel adres ve anahtarlar
const durum = {};
for (const satir of execFileSync(cliBul(), ['status', '-o', 'env'], { encoding: 'utf8' }).split(/\r?\n/)) {
  const m = satir.match(/^([A-Z_]+)="?(.*?)"?$/);
  if (m) durum[m[1]] = m[2];
}
const yerelMi = (adres) => { try { return ['127.0.0.1', 'localhost'].includes(new URL(adres).hostname); } catch { return false; } };
if (!yerelMi(durum.API_URL) || !yerelMi(durum.DB_URL)) {
  console.error('DUR: Supabase adresi yerel değil (127.0.0.1 / localhost). Hiçbir şey yapılmadı.');
  process.exit(1);
}
const gizli = durum.SECRET_KEY || durum.SERVICE_ROLE_KEY;
const yayinlanabilir = durum.PUBLISHABLE_KEY || durum.ANON_KEY;
if (!gizli || !yayinlanabilir) { console.error('Yerel anahtarlar okunamadı: supabase start çalışıyor mu?'); process.exit(1); }

// 2) Hesaplar
const sifre = 'Pm-' + randomBytes(12).toString('base64url');
const admin = { apikey: gizli, Authorization: `Bearer ${gizli}`, 'Content-Type': 'application/json' };
const listeYaniti = await fetch(`${durum.API_URL}/auth/v1/admin/users?per_page=1000`, { headers: admin });
if (!listeYaniti.ok) { console.error(`Auth kullanıcıları okunamadı (HTTP ${listeYaniti.status}).`); process.exit(1); }
const varOlan = new Map(((await listeYaniti.json()).users ?? []).map((u) => [u.email.toLowerCase(), u.id]));

let acilan = 0, yenilenen = 0;
for (const eposta of DEMO_HESAPLARI) {
  const id = varOlan.get(eposta);
  const yanit = id
    ? await fetch(`${durum.API_URL}/auth/v1/admin/users/${id}`, { method: 'PUT', headers: admin, body: JSON.stringify({ password: sifre }) })
    : await fetch(`${durum.API_URL}/auth/v1/admin/users`, { method: 'POST', headers: admin,
        body: JSON.stringify({ email: eposta, password: sifre, email_confirm: true }) });
  if (!yanit.ok) { console.error(`HATA ${yanit.status}: ${eposta}`); process.exit(1); }
  id ? yenilenen++ : acilan++;
}
console.log(`Auth: ${acilan} hesap açıldı, ${yenilenen} hesabın şifresi yenilendi.`);

// 3) Bağlama
const psql = process.env.PSQL || 'psql';
const bagli = execFileSync(psql, [durum.DB_URL, '-v', 'ON_ERROR_STOP=1', '-Atc', `
  update pdks.kullanici k set auth_kullanici_id = u.id
  from auth.users u where lower(u.email) = lower(k.eposta) and k.auth_kullanici_id is null;
  select count(*) from pdks.kullanici where auth_kullanici_id is not null;`], { encoding: 'utf8' }).trim().split(/\r?\n/).pop();
console.log(`pdks.kullanici: ${bagli} kullanıcı bir Auth hesabına bağlı.`);

// 4) Ortam dosyası
const ortam = {
  name: 'Atlas Trafo · yerel',
  values: [
    { key: 'url', value: durum.API_URL, type: 'default', enabled: true },
    { key: 'anahtar', value: yayinlanabilir, type: 'secret', enabled: true },
    { key: 'sifre', value: sifre, type: 'secret', enabled: true },
  ],
  _postman_variable_scope: 'environment',
};
writeFileSync('postman/ortam.yerel.json', JSON.stringify(ortam, null, 2) + '\n');
console.log('postman/ortam.yerel.json yazıldı (git\'e girmez). Şimdi:');
console.log('  npx newman@6.2.3 run postman/atlas_trafo.postman_collection.json -e postman/ortam.yerel.json');
