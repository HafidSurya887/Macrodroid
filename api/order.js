// POST /api/order  { amount: 50000 }  -> pesanan dengan nominal unik, mis. Rp50.037
import { ORDER_TTL, run, setOrderCmd } from "../lib/store.js";
import { fromEnv, withAmount } from "../lib/qris.js";

const json = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

function newId() {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 6; i++) s += abc[Math.floor(Math.random() * abc.length)];
  return s;
}

export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const base = Math.round(Number(body.amount));
  if (!Number.isFinite(base) || base < 1 || base > 10_000_000) {
    return json({ error: "Isi harga antara Rp1 dan Rp10.000.000." }, 400);
  }

  const id = newId();
  // Kode unik 1–499 ditambahkan ke harga, supaya setiap pesanan yang menunggu punya total berbeda.
  for (let i = 0; i < 40; i++) {
    const code = 1 + Math.floor(Math.random() * 499);
    const total = base + code;
    const [ok] = await run([["SET", `amt:${total}`, id, "EX", ORDER_TTL, "NX"]]);
    if (ok !== "OK") continue;

    const now = Date.now();
    const order = { id, base, code, total, status: "pending", createdAt: now, expiresAt: now + ORDER_TTL * 1000 };
    const q = fromEnv();
    if (q?.raw) {
      order.qris = withAmount(q.raw, total); // QRIS milikmu dengan nominal pesanan ini
      order.merchant = q.merchant;
    }
    // pending:latest dibaca HP kasir (mode "nyalakan layar saat ada pesanan").
    const latest = JSON.stringify({ id, total, expiresAt: order.expiresAt });
    await run([setOrderCmd(order), ["SET", "pending:latest", latest, "EX", ORDER_TTL]]);
    return json({ order });
  }
  return json({ error: "Terlalu banyak pesanan menunggu dengan harga ini. Coba harga lain." }, 409);
}
