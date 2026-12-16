// Membuat pesanan dengan nominal unik. Dipakai halaman toko tes (/api/order) dan pusat pembayaran (/api/hub/charge).
import { run, setOrderCmd, parseSettings } from "./store.js";
import { fromEnv, withAmount } from "./qris.js";

export function newId() {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 6; i++) s += abc[Math.floor(Math.random() * abc.length)];
  return s;
}

/**
 * @param base  harga (rupiah)
 * @param extra data tambahan disimpan di pesanan, mis. { site, ref, callbackUrl, returnUrl, description }
 * @returns pesanan, atau null kalau kode unik untuk harga ini sudah habis terpakai
 */
export async function createOrder(base, extra = {}) {
  // Batas waktu bayar & jumlah kode unik diatur dari app (tab Atur), default 30 menit & 1–499.
  const [setRaw] = await run([["GET", "settings"]]);
  const st = parseSettings(setRaw);
  const ttl = Math.round(st.orderMinutes * 60);

  const id = newId();
  // Kode unik ditambahkan ke harga, supaya setiap pesanan yang menunggu punya total berbeda.
  for (let i = 0; i < 40; i++) {
    const code = 1 + Math.floor(Math.random() * st.codeMax);
    const total = base + code;
    const [ok] = await run([["SET", `amt:${total}`, id, "EX", ttl, "NX"]]);
    if (ok !== "OK") continue;

    const now = Date.now();
    const order = { id, base, code, total, status: "pending", createdAt: now, expiresAt: now + ttl * 1000, ...extra };
    const q = fromEnv();
    if (q?.raw) {
      order.qris = withAmount(q.raw, total); // QRIS milikmu dengan nominal pesanan ini
      order.merchant = q.merchant;
    }
    // Ringkasan untuk HP kasir (daftar pesanan menunggu).
    const brief = JSON.stringify({ id, total, createdAt: now, expiresAt: order.expiresAt, site: extra.site || "", desc: extra.description || "" });
    await run([setOrderCmd(order), ["HSET", "pending", id, brief], ["SET", "pending:latest", brief, "EX", ttl]]);
    return order;
  }
  return null;
}
