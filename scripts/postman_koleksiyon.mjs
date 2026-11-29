// Postman koleksiyonunu üretir: postman/atlas_trafo.postman_collection.json
// Koleksiyonu elle değil buradan değiştirin; sonra yeniden üretin:
//   node scripts/postman_koleksiyon.mjs
//
// Koleksiyon ekranı atlayıp Supabase'in ürettiği backend adreslerine (PostgREST, Auth) doğrudan istek atar
// ve kuralların veritabanında korunduğunu sınar. Adres, anahtar ve şifre ortam dosyasından gelir
// ({{url}}, {{anahtar}}, {{sifre}}); koleksiyonda gizli bilgi yoktur.
// Kullanılan demo hesapları: docs/ornek_veri.md. Yerel hazırlık: scripts/postman_yerel_hazirla.mjs
import { writeFileSync } from 'node:fs';

const E = (ad) => `${ad}@atlastrafo.example.com`;
const HESAPLAR = {
  ik: 'elif.sen', amir: 'hasan.yilmaz', guvenlik: 'recep.bayram',
  yonetici: 'nur.tekin', isg: 'tuba.erkoc', admin: 'alper.cinar',
};

// ---------------------------------------------------------------------------------------------
// Test parçaları (Postman'de her isteğin "Tests" sekmesinde çalışan JavaScript)
// ---------------------------------------------------------------------------------------------
const T = {
  basarili: `pm.test("HTTP 200 (işlem yapıldı)", () => pm.response.to.have.status(200));`,
  donusuz: `pm.test("HTTP 204 (işlem yapıldı; fonksiyon değer döndürmez)", () => pm.response.to.have.status(204));`,
  sayiDondu:`pm.test("kayıt numarası döndü", () => pm.expect(pm.response.json()).to.be.a("number"));`,
  reddedildi: (kalip) => `pm.test("reddedildi (HTTP 400)", () => pm.response.to.have.status(400));
pm.test(${JSON.stringify('mesaj: ' + kalip)}, () => pm.expect(pm.response.json().message).to.include(${JSON.stringify(kalip)}));`,
  girisYok: `pm.test("giriş yapılmadan reddedildi (HTTP 401)", () => pm.response.to.have.status(401));
pm.test("hata kodu 42501 (yetki yok)", () => pm.expect(pm.response.json().code).to.eql("42501"));`,
  bos: (neden) => `pm.test("HTTP 200", () => pm.response.to.have.status(200));
pm.test(${JSON.stringify('hiç satır görünmüyor: ' + neden)}, () => pm.expect(pm.response.json()).to.have.lengthOf(0));`,
  dolu: (neden) => `pm.test("HTTP 200", () => pm.response.to.have.status(200));
pm.test(${JSON.stringify('satır görünüyor: ' + neden)}, () => pm.expect(pm.response.json().length).to.be.above(0));`,
};

// ---------------------------------------------------------------------------------------------
// İstek kurucular
// ---------------------------------------------------------------------------------------------
const baslik = (rol, profil) => [
  { key: 'apikey', value: '{{anahtar}}' },
  ...(rol ? [{ key: 'Authorization', value: `Bearer {{token_${rol}}}` }] : []),
  ...(profil ? [{ key: profil, value: 'pdks' }] : []),
  { key: 'Content-Type', value: 'application/json' },
];
const testOlayi = (kod) => [{ listen: 'test', script: { type: 'text/javascript', exec: kod.split('\n') } }];
const yolParcala = (yol) => {
  const [p, q] = yol.split('?');
  return {
    raw: `{{url}}/${yol}`, host: ['{{url}}'], path: p.split('/'),
    ...(q ? { query: q.split('&').map((x) => { const i = x.indexOf('='); return { key: x.slice(0, i), value: x.slice(i + 1) }; }) } : {}),
  };
};

function giris(rol, eposta = E(HESAPLAR[rol])) {
  return {
    name: `${rol}: giriş (${eposta.split('@')[0]})`,
    event: testOlayi(`pm.test("HTTP 200 (giriş başarılı)", () => pm.response.to.have.status(200));
const j = pm.response.json();
pm.test("erişim anahtarı (JWT) döndü", () => pm.expect(j.access_token).to.be.a("string"));
pm.collectionVariables.set("token_${rol}", j.access_token);`),
    request: {
      method: 'POST', header: baslik(null, null), url: yolParcala('auth/v1/token?grant_type=password'),
      body: { mode: 'raw', raw: JSON.stringify({ email: eposta, password: '{{sifre}}' }, null, 2) },
    },
  };
}

function oku(ad, rol, yol, test, aciklama) {
  return {
    name: ad, event: testOlayi(test),
    request: { method: 'GET', header: baslik(rol, 'Accept-Profile'), url: yolParcala(`rest/v1/${yol}`), ...(aciklama ? { description: aciklama } : {}) },
  };
}

// govde: JSON metni; {{değişken}}ler tırnaksız sayı olarak yazılabilir
function rpc(ad, rol, fonksiyon, govde, test, aciklama) {
  return {
    name: ad, event: testOlayi(test),
    request: {
      method: 'POST', header: baslik(rol, 'Content-Profile'), url: yolParcala(`rest/v1/rpc/${fonksiyon}`),
      body: { mode: 'raw', raw: govde }, ...(aciklama ? { description: aciklama } : {}),
    },
  };
}

const klasor = (name, description, item) => ({ name, description, item });

// ---------------------------------------------------------------------------------------------
// Koleksiyon
// ---------------------------------------------------------------------------------------------
const koleksiyon = {
  info: {
    name: 'Atlas Trafo PDKS · backend testi',
    description: [
      'Ekranı atlayıp Supabase backend\'ine (PostgREST RPC ve tablo okumaları, Auth) doğrudan istek atar.',
      'Amaç: iş kuralları, yetki, görevler ayrılığı ve RLS\'nin ekrandan bağımsız olarak veritabanında korunduğunu göstermek.',
      'Ortam değişkenleri: url, anahtar (yayınlanabilir anahtar), sifre (demo hesaplarının şifresi).',
      'Sıra önemlidir: önce "0. Hazırlık" çalışır (giriş anahtarları ve kayıt numaraları değişkenlere yazılır).',
      'Kaynak: scripts/postman_koleksiyon.mjs. Ayrıntı: docs/postman_testi.md',
    ].join('\n'),
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  variable: [
    ...Object.keys(HESAPLAR).map((r) => ({ key: `token_${r}`, value: '' })),
    ...['c_1002', 'c_4001', 'c_5302', 'c_6602', 'okuyucu_pdks1', 'k_hasan', 'k_levent', 'k_recep', 'k_alper', 'izin_id'].map((key) => ({ key, value: '' })),
  ],
  item: [
    klasor('0. Hazırlık', 'Altı rol için giriş; testlerde kullanılacak kayıt numaraları değişkenlere yazılır.', [
      ...Object.keys(HESAPLAR).map((r) => giris(r)),
      {
        name: 'yanlış şifreyle giriş reddedilir',
        event: testOlayi(`pm.test("HTTP 400", () => pm.response.to.have.status(400));
pm.test("erişim anahtarı dönmedi", () => pm.expect(pm.response.json().access_token).to.be.undefined);`),
        request: {
          method: 'POST', header: baslik(null, null), url: yolParcala('auth/v1/token?grant_type=password'),
          body: { mode: 'raw', raw: JSON.stringify({ email: E('elif.sen'), password: 'yanlis-sifre-123' }, null, 2) },
        },
      },
      oku('İK: test çalışanlarının numaraları', 'ik', 'calisan?select=id,sicil_no&sicil_no=in.(1002,4001,5302,6602)',
        `${T.basarili}
const j = pm.response.json();
pm.test("dört çalışan bulundu", () => pm.expect(j).to.have.lengthOf(4));
j.forEach((c) => pm.collectionVariables.set("c_" + c.sicil_no, c.id));`),
      oku('İK: PDKS-1 okuyucusunun numarası', 'ik', 'okuyucu?select=id,kod&kod=eq.PDKS-1',
        `${T.basarili}
pm.collectionVariables.set("okuyucu_pdks1", pm.response.json()[0].id);`),
      oku('admin: test kullanıcılarının numaraları', 'admin',
        `kullanici?select=id,eposta&eposta=in.(${['hasan.yilmaz', 'levent.sari', 'recep.bayram', 'alper.cinar'].map(E).join(',')})`,
        `${T.basarili}
const j = pm.response.json();
pm.test("dört kullanıcı bulundu", () => pm.expect(j).to.have.lengthOf(4));
j.forEach((k) => pm.collectionVariables.set("k_" + k.eposta.split(".")[0], k.id));`),
    ]),

    klasor('1. Giriş yapmamış istek', 'Yalnızca yayınlanabilir anahtarla (oturum yok) hiçbir tablo okunamaz, hiçbir fonksiyon çalışmaz.', [
      oku('anon: çalışan listesi okunamaz', null, 'calisan?select=id&limit=1', T.girisYok),
      oku('anon: gün kayıtları okunamaz', null, 'gun_kaydi?select=id&limit=1', T.girisYok),
      rpc('anon: izin girilemez', null, 'izin_gir',
        '{"p_calisan_id": {{c_1002}}, "p_tur": "yillik", "p_baslangic": "2026-12-21", "p_bitis": "2026-12-22"}', T.girisYok),
      rpc('anon: ayar değiştirilemez', null, 'ayar_guncelle',
        '{"p_anahtar": "gec_kalma_tolerans_dk", "p_deger": "60"}', T.girisYok),
    ]),

    klasor('2. Yetkili işlemler', 'Her rol kendi işini yapabilir. İzin girilip hemen iptal edilir; diğer kayıtlar yerelde kalır (tekrar çalıştırmaya engel değildir).', [
      rpc('İK: çalışana yıllık izin girer', 'ik', 'izin_gir',
        '{"p_calisan_id": {{c_1002}}, "p_tur": "yillik", "p_baslangic": "2026-12-21", "p_bitis": "2026-12-22", "p_aciklama": "Postman testi"}',
        `${T.basarili}
${T.sayiDondu}
pm.collectionVariables.set("izin_id", pm.response.json());`),
      rpc('İK: aynı izni iptal eder (silmez, iz bırakır)', 'ik', 'izin_iptal',
        '{"p_izin_id": {{izin_id}}, "p_neden": "Postman testi: geri alındı"}', T.donusuz),
      oku('İK: iptal edilen izin silinmedi; kim ve neden kayıtlı', 'ik', 'izin?select=id,iptal_zamani,iptal_eden_id,iptal_nedeni&id=eq.{{izin_id}}',
        `${T.basarili}
const j = pm.response.json();
pm.test("izin satırı duruyor (silinmedi)", () => pm.expect(j).to.have.lengthOf(1));
pm.test("iptal zamanı, iptal eden ve neden dolu", () => {
  pm.expect(j[0].iptal_zamani).to.be.a("string");
  pm.expect(j[0].iptal_eden_id).to.be.a("number");
  pm.expect(j[0].iptal_nedeni).to.include("Postman");
});`),
      rpc('İK: geçmişteki okuyucu arızasını girer', 'ik', 'ariza_gir',
        '{"p_okuyucu_id": {{okuyucu_pdks1}}, "p_baslangic": "2026-11-20T08:00:00+03:00", "p_bitis": "2026-11-20T09:00:00+03:00", "p_aciklama": "Postman testi"}',
        `${T.basarili}\n${T.sayiDondu}`),
      rpc('İSG: çalışanın sağlık muayenesini girer', 'isg', 'isg_belge_gir',
        '{"p_calisan_id": {{c_5302}}, "p_tur": "saglik_muayenesi", "p_gecerlilik_bitis": "2027-12-15", "p_belge_no": "PM-TEST"}',
        `${T.basarili}\n${T.sayiDondu}`),
      rpc('admin: ayarı değiştirir (aynı değer: 10 dk)', 'admin', 'ayar_guncelle',
        '{"p_anahtar": "gec_kalma_tolerans_dk", "p_deger": "10"}', T.donusuz),
    ]),

    klasor('3. Yetkisiz rol', 'Rolü izin vermeyen işlem veritabanında reddedilir; ekranda düğmenin gizlenmesine güvenilmez.', [
      rpc('amir: izin giremez (İK işi)', 'amir', 'izin_gir',
        '{"p_calisan_id": {{c_1002}}, "p_tur": "yillik", "p_baslangic": "2026-12-21", "p_bitis": "2026-12-22"}', T.reddedildi('yetkiniz yok')),
      rpc('güvenlik: izin giremez', 'guvenlik', 'izin_gir',
        '{"p_calisan_id": {{c_1002}}, "p_tur": "yillik", "p_baslangic": "2026-12-21", "p_bitis": "2026-12-22"}', T.reddedildi('yetkiniz yok')),
      rpc('admin: izin giremez (çalışan kaydına karışmaz)', 'admin', 'izin_gir',
        '{"p_calisan_id": {{c_1002}}, "p_tur": "yillik", "p_baslangic": "2026-12-21", "p_bitis": "2026-12-22"}', T.reddedildi('yetkiniz yok')),
      rpc('yönetici: arıza giremez (yalnızca okur)', 'yonetici', 'ariza_gir',
        '{"p_okuyucu_id": {{okuyucu_pdks1}}, "p_baslangic": "2026-11-20T08:00:00+03:00"}', T.reddedildi('yetkiniz yok')),
      rpc('İSG: ayar değiştiremez', 'isg', 'ayar_guncelle',
        '{"p_anahtar": "gec_kalma_tolerans_dk", "p_deger": "60"}', T.reddedildi('yetkiniz yok')),
      rpc('İK: geçici kart veremez (güvenlik işi)', 'ik', 'gecici_kart_ver',
        '{"p_gecici_kart_id": 1, "p_calisan_id": {{c_1002}}, "p_aciklama": "Postman testi"}', T.reddedildi('yetkiniz yok')),
      rpc('amir: ayı kilitleyemez (İK işi)', 'amir', 'ay_kilitle',
        '{"p_yil": 2026, "p_ay": 11}', T.reddedildi('yetkiniz yok')),
    ]),

    klasor('4. Görevler ayrılığı', 'Kimse kendi kaydında işlem yapamaz; rolü yetkili olsa da.', [
      rpc('İK: kendi iznini giremez', 'ik', 'izin_gir',
        '{"p_calisan_id": {{c_4001}}, "p_tur": "yillik", "p_baslangic": "2026-12-21", "p_bitis": "2026-12-22"}', T.reddedildi('Görevler ayrılığı')),
      rpc('İSG: kendi belgesini giremez', 'isg', 'isg_belge_gir',
        '{"p_calisan_id": {{c_6602}}, "p_tur": "isg_egitimi", "p_gecerlilik_bitis": "2027-12-01"}', T.reddedildi('Görevler ayrılığı')),
      rpc('admin: kendi hesabını değiştiremez', 'admin', 'kullanici_guncelle',
        '{"p_kullanici_id": {{k_alper}}, "p_aktif": true}', T.reddedildi('kendi hesabınızı değiştiremezsiniz')),
    ]),

    klasor('5. Satır bazlı yetki (RLS)', 'Herkes yalnızca rolünün izin verdiği satırları görür. Süzmeyi veritabanı yapar; istek ne kadar geniş olursa olsun.', [
      oku('amir: kendi departmanındaki çalışanı görür (1002, Montaj)', 'amir', 'calisan?select=id&sicil_no=eq.1002', T.dolu('Montaj amirin departmanı')),
      oku('amir: başka departmandaki çalışanı göremez (3002, Kalite)', 'amir', 'calisan?select=id&sicil_no=eq.3002', T.bos('Kalite amirin departmanı değil')),
      oku('amir: izin tablosunu göremez (izin türü sağlık bilgisidir)', 'amir', 'izin?select=id,tur', T.bos('izin tablosu amire kapalı')),
      oku('amir: izin görünümünde tür yalnızca "izinli" (rapor gizli)', 'amir', 'v_izin_amir?select=tur',
        `pm.test("HTTP 200", () => pm.response.to.have.status(200));
const j = pm.response.json();
pm.test("ekibin izinleri görünüyor", () => pm.expect(j.length).to.be.above(0));
pm.test("hiçbir satırda rapor / yıllık gibi gerçek tür yok", () => j.forEach((x) => pm.expect(x.tur).to.eql("izinli")));`),
      oku('güvenlik: gün kayıtlarını göremez', 'guvenlik', 'gun_kaydi?select=id&limit=5', T.bos('güvenlik yalnızca çalışan listesi ve geçici kartları görür')),
      oku('admin: çalışan tablosunu göremez (T-80)', 'admin', 'calisan?select=id&limit=5', T.bos('admin çalışan kaydına erişmez')),
      oku('admin: yalnızca aktif çalışan görünümünü görür', 'admin', 'v_calisan_admin?select=sicil_no,ad,soyad&limit=5', T.dolu('hesap açmak için sicil, ad, soyad')),
      oku('admin: gün kayıtlarını göremez', 'admin', 'gun_kaydi?select=id&limit=5', T.bos('admin puantaj verisini görmez')),
      oku('yönetici: çalışanları görür (yalnızca okur)', 'yonetici', 'calisan?select=id&limit=5', T.dolu('yönetici her şeyi okur')),
    ]),

    klasor('6. Yeni kurallar (T-55, T-73)', 'Bu PR\'dan önceki kuralların HTTP üzerinden de çalıştığını gösterir.', [
      rpc('T-55 · İK: ileri tarihli arıza giremez', 'ik', 'ariza_gir',
        '{"p_okuyucu_id": {{okuyucu_pdks1}}, "p_baslangic": "2027-06-01T08:00:00+03:00"}', T.reddedildi('bugünden ileri')),
      rpc('T-55 · İK: bitişi başlangıçtan önce arıza giremez (Türkçe mesaj)', 'ik', 'ariza_gir',
        '{"p_okuyucu_id": {{okuyucu_pdks1}}, "p_baslangic": "2026-11-20T10:00:00+03:00", "p_bitis": "2026-11-20T09:00:00+03:00"}',
        T.reddedildi('başlangıcından sonra olmalıdır')),
      rpc('T-73 · admin: güvenlik görevlisini üst amir yapamaz', 'admin', 'kullanici_guncelle',
        '{"p_kullanici_id": {{k_hasan}}, "p_ust_amir_id": {{k_recep}}}', T.reddedildi('yalnızca amir ya da yönetici')),
      rpc('T-73 · admin: üst amir zincirinde döngü kuramaz', 'admin', 'kullanici_guncelle',
        '{"p_kullanici_id": {{k_levent}}, "p_ust_amir_id": {{k_hasan}}}', T.reddedildi('döngü')),
    ]),
  ],
};

writeFileSync('postman/atlas_trafo.postman_collection.json', JSON.stringify(koleksiyon, null, 2) + '\n');
const sayi = koleksiyon.item.reduce((t, k) => t + k.item.length, 0);
console.log(`postman/atlas_trafo.postman_collection.json yazıldı: ${koleksiyon.item.length} klasör, ${sayi} istek.`);
