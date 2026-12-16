// POST /api/demo/checkout { product: "p7" }
// Dipanggil browser pembeli di /demo. Server toko lalu meminta tagihan ke pusat pembayaran dengan kunci API-nya.
import { PRODUCTS, demoKey, putDemo } from "../../lib/demo.js";

const json = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request) {
  const key = demoKey();
  if (!key) return json({ error: "Toko demo mati karena HUB_KEYS tidak berisi web \"demo\". Tambahkan demo:kunci-bebas di HUB_KEYS." }, 503);
  const b = await request.json().catch(() => ({}));
  const p = PRODUCTS[b.product];
  if (!p) return json({ error: "Produk tidak dikenal." }, 400);

  const origin = new URL(request.url).origin;
  const ref = "PZ" + Date.now().toString(36).toUpperCase() + Math.floor(Math.random() * 90 + 10);

  // Di web proxy asli, alamat pusat diisi dari env (mis. PAYMENT_HUB_URL). Di sini pusatnya satu web dengan toko demo.
  const r = await fetch(`${origin}/api/hub/charge`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      amount: p.price,
      ref,
      description: `${p.name} (Pidz Proxy demo)`,
      callbackUrl: `${origin}/api/demo/callback`,
      returnUrl: `${origin}/demo/?ref=${ref}`,
    }),
  });
  const bill = await r.json().catch(() => ({}));
  if (!r.ok) return json({ error: bill.error || `Pusat pembayaran menolak (${r.status}).` }, 502);

  await putDemo({ ref, product: b.product, name: p.name, price: p.price, total: bill.total, billId: bill.id, status: "menunggu", createdAt: Date.now() });
  return json({ ref, payUrl: bill.payUrl, total: bill.total });
}
