// GET  /api/settings  -> pengaturan toko saat ini.
// POST /api/settings  { orderMinutes, codeMax }  -> diubah dari app Pantau Notif (tab Atur).
// Kalau WEBHOOK_SECRET diatur, POST wajib membawa header X-Webhook-Secret yang sama.
import { timingSafeEqual } from "node:crypto";
import { run, parseSettings } from "../lib/store.js";

const json = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

function same(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function GET() {
  const [raw] = await run([["GET", "settings"]]);
  return json({ settings: parseSettings(raw), secretRequired: Boolean(process.env.WEBHOOK_SECRET) });
}

export async function POST(request) {
  const secret = process.env.WEBHOOK_SECRET || "";
  if (secret && !same(request.headers.get("x-webhook-secret") || "", secret)) {
    return json({ ok: false, error: "Kunci rahasia salah." }, 401);
  }
  const body = await request.json().catch(() => ({}));
  const [raw] = await run([["GET", "settings"]]);
  const cur = parseSettings(raw);

  if (body.orderMinutes !== undefined) {
    const m = Math.round(Number(body.orderMinutes));
    if (!(m >= 1 && m <= 1440)) return json({ ok: false, error: "Batas waktu bayar harus 1 sampai 1440 menit." }, 400);
    cur.orderMinutes = m;
  }
  if (body.codeMax !== undefined) {
    const c = Math.round(Number(body.codeMax));
    if (!(c >= 9 && c <= 999)) return json({ ok: false, error: "Kode unik maksimal harus 9 sampai 999." }, 400);
    cur.codeMax = c;
  }
  await run([["SET", "settings", JSON.stringify(cur)]]);
  return json({ ok: true, settings: cur });
}
