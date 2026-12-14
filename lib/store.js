// Penyimpanan: Upstash Redis (kalau env-nya ada) atau memori sementara (cukup untuk tes lokal).
// Variabel dari integrasi Upstash di Vercel: KV_REST_API_URL + KV_REST_API_TOKEN
// atau UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN.

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
export const persistent = Boolean(URL_ && TOKEN);

export const ORDER_TTL = 30 * 60; // pesanan berlaku 30 menit
const KEEP = 30;

async function redis(...cmd) {
  const r = await fetch(URL_, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(cmd.map(String)),
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}

const mem = (globalThis.__pantau ??= { kv: new Map(), lists: new Map() });

function memGet(k) {
  const e = mem.kv.get(k);
  if (!e) return null;
  if (e.exp && e.exp < Date.now()) {
    mem.kv.delete(k);
    return null;
  }
  return e.v;
}

export async function get(k) {
  return persistent ? redis("GET", k) : memGet(k);
}

/** @returns true kalau tersimpan (dengan nx: hanya kalau belum ada). */
export async function set(k, v, { nx = false, ex = 0 } = {}) {
  if (persistent) {
    const args = ["SET", k, v];
    if (ex) args.push("EX", ex);
    if (nx) args.push("NX");
    return (await redis(...args)) === "OK";
  }
  if (nx && memGet(k) !== null) return false;
  mem.kv.set(k, { v, exp: ex ? Date.now() + ex * 1000 : 0 });
  return true;
}

export async function del(k) {
  if (persistent) return redis("DEL", k);
  mem.kv.delete(k);
}

async function push(list, value) {
  if (persistent) {
    await redis("LPUSH", list, value);
    await redis("LTRIM", list, 0, KEEP - 1);
    return;
  }
  const l = mem.lists.get(list) || [];
  l.unshift(value);
  mem.lists.set(list, l.slice(0, KEEP));
}

async function range(list, n) {
  if (persistent) return (await redis("LRANGE", list, 0, n - 1)) || [];
  return (mem.lists.get(list) || []).slice(0, n);
}

// ---------------------------------------------------------------- pesanan

export async function saveOrder(o) {
  await set(`order:${o.id}`, JSON.stringify(o), { ex: 24 * 3600 });
}

export async function getOrder(id) {
  const raw = await get(`order:${id}`);
  if (!raw) return null;
  const o = JSON.parse(raw);
  if (o.status === "pending" && Date.now() > o.expiresAt) o.status = "expired";
  return o;
}

export async function addOrderToList(id) {
  await push("orders", id);
}

export async function recentOrders(n = 8) {
  const ids = await range("orders", n);
  const out = [];
  for (const id of ids) {
    const o = await getOrder(id);
    if (o) out.push(o);
  }
  return out;
}

// ---------------------------------------------------------------- log kiriman webhook

export async function logEvent(e) {
  await push("events", JSON.stringify(e));
}

export async function events(n = 20) {
  return (await range("events", n)).map((s) => JSON.parse(s));
}
