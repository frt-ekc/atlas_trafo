"use server";

import { revalidatePath } from "next/cache";
import type { IslemSonucu } from "@/lib/islem-sonucu";
import { kararAl, metinAl, rpcCagir, sayiAl } from "@/lib/supabase/rpc";
import { sunucuIstemcisi } from "@/lib/supabase/server";
import { gorunumYok } from "@/lib/supabase/gorunum-yok";

const ROLLER = ["amir", "ik", "guvenlik", "yonetici", "isg", "admin"];

// Hesap açılacak çalışanı sicilden bulur. Admin calisan tablosunu okuyamaz (T-80); v_calisan_admin yalnızca
// aktif çalışanları verir. Bulunamayan sicil için ayrılmış mı, hiç yok mu ayrımı yapılmaz (çıkış bilgisi İK'dadır).
async function hesapAcilacakCalisan(
  form: FormData,
): Promise<{ tamam: true; calisan: { id: number; adSoyad: string } } | { tamam: false; mesaj: string }> {
  const sicil = metinAl(form, "sicil")?.split(/\s+/)[0] ?? null;
  if (!sicil) return { tamam: false, mesaj: "Çalışanın sicil numarası girilmelidir." };
  const supabase = await sunucuIstemcisi();
  let { data, error } = await supabase.from("v_calisan_admin").select("id, ad, soyad").eq("sicil_no", sicil).maybeSingle();
  // Görünüm henüz kurulmadıysa (T-80) eski yoldan: calisan tablosunda aktif çalışan
  if (gorunumYok(error)) {
    ({ data, error } = await supabase.from("calisan").select("id, ad, soyad").eq("sicil_no", sicil).eq("aktif", true).maybeSingle());
  }
  if (error) return { tamam: false, mesaj: "Çalışan aranamadı. Lütfen tekrar deneyin." };
  if (!data) return { tamam: false, mesaj: `${sicil} sicil numaralı aktif bir çalışan bulunamadı.` };
  return { tamam: true, calisan: { id: data.id, adSoyad: `${data.ad} ${data.soyad}` } };
}

// Sistem yöneticisi sisteme girecek kişiyi tanımlar. Giriş hesabı Supabase Auth'ta aynı e-postayla
// açılır; hesap zaten varsa hemen bağlanır. Admin kendine hesap açamaz (görevler ayrılığı).
// Ad soyad yazılmaz: veritabanı onu çalışan kaydından alır (T-105).
export async function kullaniciEkle(_onceki: IslemSonucu, form: FormData): Promise<IslemSonucu> {
  const eposta = metinAl(form, "eposta");
  const rol = metinAl(form, "rol");
  if (!eposta) return { durum: "hata", mesaj: "E-posta adresi girilmelidir." };
  if (!rol || !ROLLER.includes(rol)) return { durum: "hata", mesaj: "Rol seçilmelidir." };

  const bulunan = await hesapAcilacakCalisan(form);
  if (!bulunan.tamam) return { durum: "hata", mesaj: bulunan.mesaj };

  const sonuc = await rpcCagir<number>("kullanici_ekle", {
    p_eposta: eposta,
    p_rol: rol,
    p_calisan_id: bulunan.calisan.id,
    p_ust_amir_id: sayiAl(form, "ust_amir_id"),
  });
  if (!sonuc.tamam) return { durum: "hata", mesaj: sonuc.mesaj };
  revalidatePath("/kullanicilar");
  if (rol === "ik" || rol === "admin") {
    return { durum: "tamam", mesaj: `${bulunan.calisan.adSoyad} için hesap pasif olarak tanımlandı ve İK onayına gönderildi. Giriş hesabı aynı e-posta adresiyle oluşturulmalıdır.` };
  }
  return { durum: "tamam", mesaj: `${bulunan.calisan.adSoyad} kullanıcı olarak tanımlandı. Giriş hesabı aynı e-posta adresiyle oluşturulmalıdır.` };
}

// İK / admin rolü verme ve bu roldeki pasif hesabı açma İK onayına gider; onaya kadar hesap eski hâlinde kalır (T-72).
// Rol, üst amir ya da aktiflik değişir; gönderilmeyen alan değişmez. Admin kendi hesabını değiştiremez.
export async function kullaniciGuncelle(_onceki: IslemSonucu, form: FormData): Promise<IslemSonucu> {
  const kullaniciId = sayiAl(form, "kullanici_id");
  const rol = metinAl(form, "rol");
  if (!kullaniciId) return { durum: "hata", mesaj: "Kullanıcı seçilmelidir." };
  if (rol && !ROLLER.includes(rol)) return { durum: "hata", mesaj: "Geçerli bir rol seçilmelidir." };

  const sonuc = await rpcCagir("kullanici_guncelle", {
    p_kullanici_id: kullaniciId,
    p_rol: rol,
    p_ust_amir_id: sayiAl(form, "ust_amir_id"),
    p_aktif: metinAl(form, "aktif") === "evet",
  });
  if (!sonuc.tamam) return { durum: "hata", mesaj: sonuc.mesaj };
  revalidatePath("/kullanicilar");

  const supabase = await sunucuIstemcisi();
  const { data: bekleyen } = await supabase
    .from("rol_onerisi")
    .select("id")
    .eq("kullanici_id", kullaniciId)
    .eq("durum", "bekliyor")
    .maybeSingle();
  if (bekleyen) return { durum: "tamam", mesaj: "Kullanıcı güncellendi. Rol değişikliği İK onayı bekliyor." };
  return { durum: "tamam", mesaj: "Kullanıcı güncellendi." };
}

// İK, sistem yöneticisinin önerdiği rol değişikliğine karar verir (öneren ve hesabın sahibi karar veremez).
export async function rolOnerisiKarari(_onceki: IslemSonucu, form: FormData): Promise<IslemSonucu> {
  const oneriId = sayiAl(form, "oneri_id");
  const onay = kararAl(form);
  const aciklama = metinAl(form, "aciklama");
  if (!oneriId) return { durum: "hata", mesaj: "Kayıt seçilmelidir." };
  if (onay === null) return { durum: "hata", mesaj: "Onay veya ret seçilmelidir." };
  if (!onay && (!aciklama || aciklama.length < 5)) return { durum: "hata", mesaj: "Ret gerekçesi girilmelidir." };

  const sonuc = await rpcCagir("rol_onerisi_karar", { p_oneri_id: oneriId, p_onay: onay, p_aciklama: aciklama });
  if (!sonuc.tamam) return { durum: "hata", mesaj: sonuc.mesaj };
  revalidatePath("/kullanicilar");
  return { durum: "tamam", mesaj: onay ? "Rol değişikliği onaylandı." : "Rol değişikliği reddedildi." };
}
