// Yeni Supabase projesinde 25 Auth hesabını açar (e-posta onaylı). Ayrıntı: docs/canli_kurulum.md "Yeni proje ile kurulum".
// Kullanım (repo kökünden):
//   node scripts/auth_hesap_ac.mjs <project-ref> veri/kurulum/kullanicilar.csv
// Var olan hesabı atlar, şifresini değiştirmez; eski proje (atlas-pdks) ref'iyle çalışmaz.
// Gizli değerler yalnızca ortam değişkenlerinden okunur ve hiçbir yere yazdırılmaz:
//   SUNUM_SECRET_KEY : Project Settings → API Keys → secret (ya da service_role) anahtarı
//   SUNUM_SIFRE      : 25 hesabın ortak ilk şifresi
import { readFileSync } from 'node:fs';

const ESKI_REF = 'biudjrjgnktrfuungpyb';           // atlas-pdks: buna asla gidilmez
const [ref, csvYolu] = process.argv.slice(2);
const anahtar = process.env.SUNUM_SECRET_KEY;
const sifre = process.env.SUNUM_SIFRE;

if (!ref || !csvYolu) { console.error('Kullanım: node scripts/auth_hesap_ac.mjs <project-ref> <kullanicilar.csv>'); process.exit(1); }
if (ref === ESKI_REF) { console.error('DUR: bu eski proje (atlas-pdks). Hiçbir şey yapılmadı.'); process.exit(1); }
if (!anahtar) { console.error('SUNUM_SECRET_KEY tanımlı değil.'); process.exit(1); }
if (!sifre || sifre.length < 8) { console.error('SUNUM_SIFRE tanımlı değil ya da 8 karakterden kısa.'); process.exit(1); }

const satirlar = readFileSync(csvYolu, 'utf8').trim().split(/\r?\n/);
const baslik = satirlar.shift().split(';');
const ePostaSutunu = baslik.indexOf('eposta');
const epostalar = satirlar.map(s => s.split(';')[ePostaSutunu].trim()).filter(Boolean);

const url = `https://${ref}.supabase.co/auth/v1/admin/users`;
const basliklar = { apikey: anahtar, Authorization: `Bearer ${anahtar}`, 'Content-Type': 'application/json' };
console.log(`Hedef proje: ${ref} · ${epostalar.length} e-posta`);

let acilan = 0, zatenVar = 0, hata = 0;
for (const eposta of epostalar) {
  const yanit = await fetch(url, {
    method: 'POST', headers: basliklar,
    body: JSON.stringify({ email: eposta, password: sifre, email_confirm: true }),
  });
  if (yanit.ok) { acilan++; console.log(`açıldı     ${eposta}`); continue; }
  const govde = await yanit.json().catch(() => ({}));
  if (yanit.status === 422 && /exist|registered/i.test(`${govde.error_code ?? ''} ${govde.msg ?? ''}`)) {
    zatenVar++; console.log(`zaten var  ${eposta}`);
  } else {
    hata++; console.log(`HATA ${yanit.status} ${eposta}: ${govde.error_code ?? ''} ${govde.msg ?? govde.message ?? ''}`);
    if (yanit.status === 401 || yanit.status === 403) { console.log('Anahtar reddedildi; durduruldu.'); break; }
  }
}
console.log(`Sonuç: ${acilan} açıldı, ${zatenVar} zaten vardı, ${hata} hata.`);
process.exit(hata ? 1 : 0);
