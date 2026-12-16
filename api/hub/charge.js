// Pusat pembayaran: dipanggil SERVER web lain (bukan browser), dengan kunci API web itu.
//
// POST /api/hub/charge
//   Authorization: Bearer <kunci web>
//   { "amount": 25000, "ref": "PESANAN-123", "description": "Proxy 7 hari",
//     "callbackUrl": "https://webmu.com/api/bayar/callback", "returnUrl": "https://webmu.com/pesanan/123" }
// -> { id, ref, amount, code, total, expiresAt, qris, payUrl }
//    Kirim pembeli ke payUrl, atau tampilkan qris (teks QRIS) di halamanmu sendiri.
//    Memanggil lagi dengan ref yang sama selagi belum dibayar mengembalikan tagihan yang sama.
//
// GET /api/hub/charge?ref=PESANAN-123   (atau ?id=)   -> status tagihan: pending | paid | expired
import { run, parseOrder } from "../../lib/store.js";
import { createOrder } from "../../lib/orders.js";
import { auth, validUrl } from "../../lib/hub.js";

const json = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

function view(o, origin) {
  return {
    id: o.id,
    ref: o.ref,
    status: o.status,
    amount: o.base,
    code: o.code,
    total: o.total,
    expiresAt: o.expiresAt,
    paidAt: o.paidAt || null,
    qris: o.qris || null,
    payUrl: `${origin}/pay.html?id=${o.id}`,
  };
}

export async function POST(request) {
  const a = auth(request);
  if (!a) return json({ error: "Kunci API salah atau tidak dikirim." }, 401);
  const origin = new URL(request.url).origin;
  const b = await request.json().catch(() => ({}));

  const amount = Math.round(Number(b.amount));
  if (!Number.isFinite(amount) || amount < 1 || amount > 10_000_000) return json({ error: "amount harus 1 sampai 10.000.000." }, 400);
  const ref = String(b.ref || "").trim().slice(0, 64);
  if (!ref) return json({ error: "ref (nomor pesanan di webmu) wajib diisi." }, 400);
  if (b.callbackUrl && !validUrl(b.callbackUrl)) return json({ error: "callbackUrl harus diawali https:// atau http://" }, 400);
  if (b.returnUrl && !validUrl(b.returnUrl)) return json({ error: "returnUrl harus diawali https:// atau http://" }, 400);

  // Sudah ada tagihan untuk ref ini yang masih menunggu? Kembalikan yang sama (aman dipanggil ulang).
  const refKey = `ref:${a.site}:${ref}`;
  const [oldId] = await run([["GET", refKey]]);
  if (oldId) {
    const [raw] = await run([["GET", `order:${oldId}`]]);
    const old = parseOrder(raw);
    if (old && old.status !== "expired" && old.base === amount) return json(view(old, origin));
  }

  const order = await createOrder(amount, {
    site: a.site,
    ref,
    description: String(b.description || "").slice(0, 80),
    callbackUrl: b.callbackUrl || "",
    returnUrl: b.returnUrl || "",
  });
  if (!order) return json({ error: "Kode unik untuk harga ini sedang habis. Coba lagi sebentar." }, 409);
  await run([["SET", refKey, order.id, "EX", 7 * 24 * 3600]]);
  return json(view(order, origin), 201);
}

export async function GET(request) {
  const a = auth(request);
  if (!a) return json({ error: "Kunci API salah atau tidak dikirim." }, 401);
  const url = new URL(request.url);
  let id = url.searchParams.get("id");
  const ref = url.searchParams.get("ref");
  if (!id && ref) [id] = await run([["GET", `ref:${a.site}:${ref}`]]);
  if (!id) return json({ error: "Tagihan tidak ditemukan." }, 404);
  const [raw] = await run([["GET", `order:${id}`]]);
  const o = parseOrder(raw);
  if (!o || o.site !== a.site) return json({ error: "Tagihan tidak ditemukan." }, 404);
  return json(view(o, url.origin));
}
