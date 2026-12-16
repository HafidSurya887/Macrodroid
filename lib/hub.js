// Pusat pembayaran untuk web-web milikmu.
//
// Setiap web punya nama + kunci API, diatur di env HUB_KEYS, contoh:
//   HUB_KEYS=proxy:kunci-rahasia-proxy,demo:kunci-demo
// Kalau HUB_KEYS kosong, hanya web "demo" dengan kunci "demo-key" yang aktif (untuk simulasi).
//
// Saat pesanan sebuah web lunas, pusat mengirim callback ke web itu:
//   POST <callbackUrl>   X-Hub-Signature: sha256=HMAC_SHA256(kunci web itu, isi kiriman)
//   { "event": "order.paid", "id", "ref", "site", "amount", "total", "paidAt" }
// Kalau gagal (bukan 2xx), dicoba ulang otomatis sampai 10x dengan jeda makin lama.
import { createHmac, timingSafeEqual } from "node:crypto";
import { run, setOrderCmd, parseOrder } from "./store.js";

export function sites() {
  const map = {};
  for (const part of (process.env.HUB_KEYS || "").split(",")) {
    const i = part.indexOf(":");
    if (i <= 0) continue;
    const name = part.slice(0, i).trim();
    const key = part.slice(i + 1).trim();
    if (name && key) map[name] = key;
  }
  if (!Object.keys(map).length) map.demo = "demo-key";
  return map;
}

export function same(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Cocokkan "Authorization: Bearer <kunci>" dengan salah satu web. @returns { site, key } atau null */
export function auth(request) {
  const key = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!key) return null;
  for (const [site, k] of Object.entries(sites())) if (same(k, key)) return { site, key: k };
  return null;
}

export function sign(key, body) {
  return "sha256=" + createHmac("sha256", key).update(body).digest("hex");
}

export function validUrl(u) {
  try {
    const x = new URL(u);
    return x.protocol === "https:" || x.protocol === "http:";
  } catch {
    return false;
  }
}

/** Kirim callback "lunas" ke web pemilik pesanan. */
export async function sendCallback(order) {
  const key = sites()[order.site];
  if (!key || !order.callbackUrl) return { ok: true, skipped: true };
  const body = JSON.stringify({
    event: "order.paid",
    id: order.id,
    ref: order.ref,
    site: order.site,
    amount: order.base,
    total: order.total,
    paidAt: order.paidAt,
  });
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(order.callbackUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Hub-Signature": sign(key, body), "User-Agent": "PantauNotif-Hub/1" },
      body,
      signal: ctl.signal,
    });
    return { ok: r.status >= 200 && r.status < 300, code: r.status };
  } catch (e) {
    return { ok: false, code: 0, error: String(e?.message || e) };
  } finally {
    clearTimeout(timer);
  }
}

/** Kirim callback untuk pesanan yang baru lunas; kalau gagal, masukkan antrean coba ulang. */
export async function notifyPaid(order) {
  if (!order.callbackUrl) return;
  const r = await sendCallback(order);
  order.callback = { ok: r.ok, code: r.code, at: Date.now(), attempts: 1 };
  const cmds = [setOrderCmd(order)];
  if (!r.ok) cmds.push(["HSET", "cbretry", order.id, `${Date.now() + 30_000}|1`]);
  await run(cmds);
}

/**
 * Coba ulang callback yang tertunda (maks 3 per panggilan). Dipanggil dari /api/pending, yang dibuka HP kasir
 * tiap beberapa detik, jadi antrean ini terus berjalan tanpa perlu jadwal terpisah.
 */
export async function retryCallbacks(entries) {
  const now = Date.now();
  const due = Object.entries(entries)
    .map(([id, v]) => {
      const [next, attempts] = String(v).split("|").map(Number);
      return { id, next, attempts };
    })
    .filter((e) => e.next <= now)
    .slice(0, 3);
  for (const e of due) {
    const [raw] = await run([["GET", `order:${e.id}`]]);
    const order = parseOrder(raw);
    if (!order || order.status !== "paid") {
      await run([["HDEL", "cbretry", e.id]]);
      continue;
    }
    const r = await sendCallback(order);
    const attempts = e.attempts + 1;
    order.callback = { ok: r.ok, code: r.code, at: Date.now(), attempts };
    const cmds = [setOrderCmd(order)];
    if (r.ok || attempts >= 10) cmds.push(["HDEL", "cbretry", e.id]);
    else cmds.push(["HSET", "cbretry", e.id, `${Date.now() + 30_000 * attempts}|${attempts}`]);
    await run(cmds);
  }
}
