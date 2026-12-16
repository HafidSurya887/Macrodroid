// GET /api/pending                 -> semua pesanan yang masih menunggu pembayaran (orders) + yang terbaru (order).
// GET /api/pending?ids=A,B,C       -> juga status tiap pesanan: { statuses: { A: { status, paidAt } } }.
// GET /api/pending?id=A            -> (versi lama) status satu pesanan di "status".
//
// Dibaca HP kasir: untuk tahu ada pesanan baru (lalu layar dinyalakan) dan kapan tiap pesanan lunas.
// Pesanan yang sudah lewat batas waktu dibuang dari daftar di sini.
import { run, parseOrder, hashToObject } from "../lib/store.js";
import { retryCallbacks } from "../lib/hub.js";

export async function GET(request) {
  const params = new URL(request.url).searchParams;
  const ids = (params.get("ids") || params.get("id") || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 50);

  const now = Date.now();
  const res = await run([["HGETALL", "pending"], ["HGETALL", "cbretry"], ...ids.map((x) => ["GET", `order:${x}`])]);

  // Callback ke web lain yang sempat gagal dicoba ulang di sini (HP kasir memanggil endpoint ini terus).
  const retry = hashToObject(res[1]);
  if (Object.keys(retry).length) await retryCallbacks(retry).catch(() => {});

  const all = hashToObject(res[0]);
  const orders = [];
  const expired = [];
  for (const [id, raw] of Object.entries(all)) {
    try {
      const o = JSON.parse(raw);
      if (now > o.expiresAt) expired.push(id);
      else orders.push(o);
    } catch {
      expired.push(id);
    }
  }
  if (expired.length) await run([["HDEL", "pending", ...expired]]);
  orders.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

  const data = { orders, order: orders[orders.length - 1] || null, now };
  if (ids.length) {
    data.statuses = {};
    ids.forEach((x, i) => {
      const o = parseOrder(res[i + 2]);
      data.statuses[x] = o ? { status: o.status, paidAt: o.paidAt || 0 } : { status: "missing" };
    });
    // kompatibel dengan app versi lama (?id=)
    if (params.get("id")) Object.assign(data, data.statuses[ids[0]]);
  }
  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}
