// GET /api/pending  -> pesanan terbaru yang masih menunggu pembayaran, atau null.
// Dipanggil HP kasir tiap 20 detik; kalau ada pesanan baru, layar HP dinyalakan supaya notif DANA
// tidak ditahan Android. Cuma 1 perintah Redis per panggilan.
import { run } from "../lib/store.js";

export async function GET() {
  const [raw] = await run([["GET", "pending:latest"]]);
  let order = raw ? JSON.parse(raw) : null;
  if (order && Date.now() > order.expiresAt) order = null;
  return Response.json({ order, now: Date.now() }, { headers: { "Cache-Control": "no-store" } });
}
