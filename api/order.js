// POST /api/order  { amount: 50000 }  -> pesanan dengan nominal unik, mis. Rp50.037 (halaman toko tes)
import { createOrder } from "../lib/orders.js";

const json = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const base = Math.round(Number(body.amount));
  if (!Number.isFinite(base) || base < 1 || base > 10_000_000) {
    return json({ error: "Isi harga antara Rp1 dan Rp10.000.000." }, 400);
  }
  const order = await createOrder(base);
  if (!order) return json({ error: "Terlalu banyak pesanan menunggu dengan harga ini. Coba harga lain." }, 409);
  return json({ order });
}
