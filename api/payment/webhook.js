// POST /api/payment/webhook  <- dikirim aplikasi Pantau Notif setiap ada uang masuk di DANA.
//
// 1. Cek kunci rahasia (kalau WEBHOOK_SECRET diatur): header X-Webhook-Secret atau X-Signature (HMAC-SHA256).
// 2. Anti dobel: setiap "id" hanya diproses sekali (aplikasi bisa mengirim ulang kalau koneksi putus).
// 3. Cocokkan "amount" dengan pesanan yang menunggu (nominal unik), lalu tandai lunas.
// Selalu jawab 2xx untuk kiriman sah, supaya aplikasi tidak terus mencoba ulang.
import { createHmac, createHash, timingSafeEqual } from "node:crypto";
import { get, set, del, getOrder, saveOrder, logEvent } from "../../lib/store.js";

const json = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

function same(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

function parseAmount(text) {
  const m = /(?:rp|idr)\.?\s*([0-9][0-9.,]*)/i.exec(text || "");
  if (!m) return 0;
  const n = m[1].replace(/[.,]+$/, "").replace(/[.,]\d{1,2}$/, "").replace(/[^0-9]/g, "");
  return n ? Number(n) : 0;
}

export async function GET() {
  return json({ ok: true, hint: "Endpoint ini menerima POST dari aplikasi Pantau Notif." });
}

export async function POST(request) {
  const raw = await request.text();
  const secret = process.env.WEBHOOK_SECRET || "";
  const simulated = request.headers.get("x-simulate") === "1";
  const now = Date.now();

  if (secret) {
    const given = request.headers.get("x-webhook-secret") || "";
    const sig = request.headers.get("x-signature") || "";
    const expected = "sha256=" + createHmac("sha256", secret).update(raw).digest("hex");
    if (!same(given, secret) && !same(sig, expected)) {
      await logEvent({ at: now, result: "rejected", note: "Kunci rahasia salah atau tidak dikirim." });
      return json({ ok: false, error: "unauthorized" }, 401);
    }
  }

  let p = {};
  try {
    p = JSON.parse(raw);
  } catch {
    p = Object.fromEntries(new URLSearchParams(raw)); // isi kiriman berbentuk form
  }

  const text = String(p.text ?? p.message ?? "");
  const amount = Number(p.amount) || parseAmount(text);
  const id = String(p.id || createHash("sha256").update(raw).digest("hex"));
  const sentAt = Number(p.received_at || p.time || 0);
  const base = {
    at: now,
    id,
    amount,
    text: text.slice(0, 200),
    simulated,
    test: id.startsWith("tes-"),
    delayMs: sentAt > 0 ? Math.max(0, now - sentAt) : null,
  };

  if (!(await set(`seen:${id}`, "1", { nx: true, ex: 7 * 24 * 3600 }))) {
    return json({ ok: true, duplicate: true });
  }

  if (!amount) {
    await logEvent({ ...base, result: "no-amount" });
    return json({ ok: true, matched: false, reason: "no amount" });
  }

  const orderId = await get(`amt:${amount}`);
  const order = orderId ? await getOrder(orderId) : null;
  if (!order || order.status !== "pending") {
    await logEvent({ ...base, result: order ? order.status : "unmatched", order: order?.id });
    return json({ ok: true, matched: false });
  }

  order.status = "paid";
  order.paidAt = now;
  order.paymentText = base.text;
  order.delayMs = base.delayMs;
  order.simulated = simulated;
  await saveOrder(order);
  await del(`amt:${amount}`);
  await logEvent({ ...base, result: "paid", order: order.id });
  return json({ ok: true, matched: true, order: order.id });
}
