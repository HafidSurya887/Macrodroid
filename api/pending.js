// GET /api/pending           -> pesanan terbaru yang masih menunggu pembayaran, atau null.
// GET /api/pending?id=ABC123  -> juga status pesanan ABC123: "pending" | "paid" | "expired" | "missing".
//
// Dipanggil HP kasir: tiap 10 detik untuk tahu ada pesanan baru (lalu layar dinyalakan), dan tiap 3 detik
// selama layar kasir aktif untuk tahu kapan pesanannya lunas. Maksimal 2 perintah Redis per panggilan.
import { run, parseOrder } from "../lib/store.js";

export async function GET(request) {
  const id = new URL(request.url).searchParams.get("id");
  const cmds = [["GET", "pending:latest"]];
  if (id) cmds.push(["GET", `order:${id}`]);
  const [raw, orderRaw] = await run(cmds);

  let order = raw ? JSON.parse(raw) : null;
  if (order && Date.now() > order.expiresAt) order = null;

  const data = { order, now: Date.now() };
  if (id) {
    const o = parseOrder(orderRaw);
    data.status = o ? o.status : "missing";
    if (o?.paidAt) data.paidAt = o.paidAt;
  }
  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}
