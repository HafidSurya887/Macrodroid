// POST /api/demo/callback — dipanggil PUSAT PEMBAYARAN saat tagihan toko demo lunas.
// Inilah bagian yang nanti kamu tiru di web proxy asli: cek tanda tangan, cek nominal, lalu aktifkan pesanan.
import { createHmac, timingSafeEqual } from "node:crypto";
import { PRODUCTS, demoKey, getDemo, putDemo, exampleAccount } from "../../lib/demo.js";

export async function POST(request) {
  const raw = await request.text(); // tanda tangan dihitung dari teks mentah, jangan di-parse dulu
  const got = request.headers.get("x-hub-signature") || "";
  const want = "sha256=" + createHmac("sha256", demoKey()).update(raw).digest("hex");
  const ok = got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
  if (!ok) return Response.json({ error: "Tanda tangan salah" }, { status: 401 });

  const ev = JSON.parse(raw);
  if (ev.event !== "order.paid") return Response.json({ ok: true, ignored: true });

  const o = await getDemo(ev.ref);
  if (!o) return Response.json({ error: "Pesanan tidak ada" }, { status: 404 });
  if (o.status === "aktif") return Response.json({ ok: true, already: true }); // callback bisa datang dua kali
  if (Number(ev.amount) !== o.price) return Response.json({ error: "Nominal tidak cocok" }, { status: 400 });

  o.status = "aktif";
  o.paidAt = ev.paidAt;
  o.account = exampleAccount(PRODUCTS[o.product]?.days || 1);
  await putDemo(o);
  return Response.json({ ok: true });
}
