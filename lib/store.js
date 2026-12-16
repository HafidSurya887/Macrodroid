// Penyimpanan: Upstash Redis (kalau env-nya ada) atau memori sementara (cukup untuk tes lokal).
// Variabel dari integrasi Upstash di Vercel: KV_REST_API_URL + KV_REST_API_TOKEN
// atau UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN.
//
// Semua perintah dikirim lewat run([...]) = satu permintaan HTTP ke Upstash (pipeline),
// supaya cepat dan hemat jatah perintah.

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
export const persistent = Boolean(URL_ && TOKEN);

export const ORDER_TTL = 30 * 60; // pesanan berlaku 30 menit
export const EVENTS_KEEP = 30;

/** Jalankan beberapa perintah Redis sekaligus. @returns array hasil, urutannya sama. */
export async function run(cmds) {
  if (!cmds.length) return [];
  if (!persistent) return cmds.map(memExec);
  const r = await fetch(`${URL_}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(cmds.map((c) => c.map(String))),
  });
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error(j.error || "Upstash error");
  return j.map((x) => {
    if (x.error) throw new Error(x.error);
    return x.result;
  });
}

// ---------------------------------------------------------------- memori (tanpa Upstash)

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

function memExec([op, k, ...a]) {
  switch (op) {
    case "GET":
      return memGet(k);
    case "SET": {
      const v = a[0];
      const exIdx = a.indexOf("EX");
      const ex = exIdx >= 0 ? Number(a[exIdx + 1]) : 0;
      if (a.includes("NX") && memGet(k) !== null) return null;
      mem.kv.set(k, { v: String(v), exp: ex ? Date.now() + ex * 1000 : 0 });
      return "OK";
    }
    case "DEL":
      return mem.kv.delete(k) ? 1 : 0;
    case "LPUSH": {
      const l = mem.lists.get(k) || [];
      l.unshift(String(a[0]));
      mem.lists.set(k, l);
      return l.length;
    }
    case "LTRIM": {
      const l = mem.lists.get(k) || [];
      mem.lists.set(k, l.slice(Number(a[0]), Number(a[1]) + 1));
      return "OK";
    }
    case "LRANGE":
      return (mem.lists.get(k) || []).slice(Number(a[0]), Number(a[1]) + 1);
    case "HSET": {
      const h = memGet(k) ? JSON.parse(memGet(k)) : {};
      for (let i = 0; i < a.length; i += 2) h[a[i]] = String(a[i + 1]);
      mem.kv.set(k, { v: JSON.stringify(h), exp: 0 });
      return a.length / 2;
    }
    case "HDEL": {
      const h = memGet(k) ? JSON.parse(memGet(k)) : {};
      let n = 0;
      for (const f of a) if (f in h) { delete h[f]; n++; }
      mem.kv.set(k, { v: JSON.stringify(h), exp: 0 });
      return n;
    }
    case "HGETALL": {
      const h = memGet(k) ? JSON.parse(memGet(k)) : {};
      return Object.entries(h).flat(); // sama seperti Upstash: [field, value, field, value, ...]
    }
    default:
      throw new Error("Perintah tidak didukung: " + op);
  }
}

// ---------------------------------------------------------------- pengaturan (diubah dari app)

export const SETTINGS_DEFAULT = { orderMinutes: 30, codeMax: 499 };

export function parseSettings(raw) {
  try {
    return { ...SETTINGS_DEFAULT, ...(raw ? JSON.parse(raw) : {}) };
  } catch {
    return { ...SETTINGS_DEFAULT };
  }
}

/** Hasil HGETALL (array datar) -> objek. */
export function hashToObject(arr) {
  const o = {};
  if (Array.isArray(arr)) for (let i = 0; i + 1 < arr.length; i += 2) o[arr[i]] = arr[i + 1];
  else if (arr && typeof arr === "object") Object.assign(o, arr);
  return o;
}

// ---------------------------------------------------------------- bantuan

export function parseOrder(raw) {
  if (!raw) return null;
  const o = JSON.parse(raw);
  if (o.status === "pending" && Date.now() > o.expiresAt) o.status = "expired";
  return o;
}

export const setOrderCmd = (o) => ["SET", `order:${o.id}`, JSON.stringify(o), "EX", 24 * 3600];

export const logEventCmds = (e) => [
  ["LPUSH", "events", JSON.stringify(e)],
  ["LTRIM", "events", 0, EVENTS_KEEP - 1],
];
