// GET /api/state?order=ID  -> status pesanan + log kiriman + info pengaturan (dipanggil halaman tiap 2 detik)
import { persistent, getOrder, recentOrders, events } from "../lib/store.js";
import { fromEnv } from "../lib/qris.js";

export async function GET(request) {
  const url = new URL(request.url);
  const id = url.searchParams.get("order");
  const secret = process.env.WEBHOOK_SECRET || "";
  const q = fromEnv();
  const data = {
    order: id ? await getOrder(id) : null,
    orders: await recentOrders(8),
    events: await events(20),
    config: {
      persistent,
      secretEnabled: Boolean(secret),
      simulateAllowed: !secret,
      danaNumber: process.env.DANA_NUMBER || "",
      danaName: process.env.DANA_NAME || "",
      qrisEnabled: Boolean(q?.raw),
      qrisMerchant: q?.merchant || "",
      qrisError: q?.error || "",
    },
  };
  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}
