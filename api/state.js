// GET /api/state?order=ID  -> status pesanan + log kiriman + info pengaturan (dipanggil halaman)
import { persistent, run, parseOrder, EVENTS_KEEP } from "../lib/store.js";
import { fromEnv } from "../lib/qris.js";

export async function GET(request) {
  const id = new URL(request.url).searchParams.get("order");
  const cmds = [["LRANGE", "events", 0, Math.min(20, EVENTS_KEEP) - 1]];
  if (id) cmds.push(["GET", `order:${id}`]);
  const [events, orderRaw] = await run(cmds); // satu permintaan ke Upstash

  const secret = process.env.WEBHOOK_SECRET || "";
  const q = fromEnv();
  const data = {
    order: id ? parseOrder(orderRaw) : null,
    events: (events || []).map((s) => JSON.parse(s)),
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
