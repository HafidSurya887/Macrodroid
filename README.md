# Toko tes (web)

Halaman untuk menguji Pantau Notif: buat pesanan dengan nominal unik, transfer lewat DANA,
dan pesanan otomatis lunas begitu aplikasi mengirim notif uang masuk ke webhook.

## Isi
- `public/index.html`: halaman toko tes
- `api/order.js`: POST, membuat pesanan (harga + kode unik 1 sampai 499)
- `api/state.js`: GET, status pesanan dan log kiriman (dipanggil halaman tiap 2 detik)
- `api/payment/webhook.js`: POST, menerima kiriman dari aplikasi
- `api/pending.js`: GET, semua pesanan yang menunggu + status pesanan (dibaca HP kasir)
- `api/settings.js`: GET/POST, batas waktu bayar & kode unik (diubah dari app, tab Atur; pakai kunci rahasia kalau WEBHOOK_SECRET diatur)
- `lib/qris.js`: mengubah QRIS statis jadi QRIS bernominal (tag 54 + CRC baru)
- `lib/store.js`: penyimpanan di Upstash Redis, atau memori sementara

## Pengaturan di Vercel (Settings → Environment Variables), semuanya opsional
| Nama | Isi |
|---|---|
| `QRIS_STATIC` | Kode QRIS statis milikmu (teks diawali 000201). Ambil dari gambar QRIS lewat tombol di halaman web. Setiap pesanan lalu memakai QRIS ini dengan nominal terisi otomatis. |
| `WEBHOOK_SECRET` | Kunci rahasia. Isi yang sama di aplikasi. Kalau kosong, siapa pun bisa mengirim (cukup untuk tes). |
| `DANA_NUMBER` | Nomor DANA tujuan, tampil di halaman pembayaran. |
| `DANA_NAME` | Nama pemilik DANA. |
| `KV_REST_API_URL` + `KV_REST_API_TOKEN` | Terisi otomatis kalau Upstash Redis disambungkan lewat tab Storage. |

Setelah mengubah env, lakukan Redeploy supaya nilainya terpakai.

## Pusat pembayaran untuk web lain

Web lain milikmu (mis. toko proxy) bisa menumpang pembayaran di sini. Coba simulasinya di `/demo/`.

1. Di Vercel web ini, tambahkan env `HUB_KEYS`, isinya `nama:kunci`, dipisah koma.
   Contoh: `proxy:isi-kunci-acak-panjang,demo:kunci-demo-lain`.
   Kalau `HUB_KEYS` kosong, hanya toko demo (kunci `demo-key`) yang aktif.
2. Di web proxy, simpan `PAYMENT_HUB_URL=https://nebeng-impulse.vercel.app` dan `PAYMENT_HUB_KEY=<kunci proxy>`.

| Endpoint | Untuk |
| --- | --- |
| `POST /api/hub/charge` (Bearer kunci) | Buat tagihan: `{ amount, ref, description, callbackUrl, returnUrl }` → `{ id, total, qris, payUrl, expiresAt }` |
| `GET /api/hub/charge?ref=` (Bearer kunci) | Cek status: `pending`, `paid`, `expired` |
| `/pay.html?id=` | Halaman bayar (QR + status), otomatis kembali ke `returnUrl` setelah lunas |

Saat lunas, pusat mengirim `POST callbackUrl` berisi `{ event: "order.paid", id, ref, site, amount, total, paidAt }`
dengan header `X-Hub-Signature: sha256=HMAC_SHA256(kunci, isi mentah)`. Kalau web-mu tidak menjawab 2xx,
dicoba ulang sampai 10 kali (jeda 30 dtk, 60 dtk, …) selama HP kasir menyala.

Contoh untuk web proxy (Next.js App Router):

```js
// app/api/beli/route.js — pembeli klik "Beli"
export async function POST(req) {
  const { paket } = await req.json();
  const harga = { p1: 5000, p7: 25000, p30: 75000 }[paket];
  const ref = "PZ" + Date.now();            // simpan pesanan ini di database-mu dengan status "menunggu"
  const r = await fetch(process.env.PAYMENT_HUB_URL + "/api/hub/charge", {
    method: "POST",
    headers: { Authorization: "Bearer " + process.env.PAYMENT_HUB_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({
      amount: harga, ref, description: "Proxy " + paket,
      callbackUrl: "https://webproxymu.com/api/bayar/callback",
      returnUrl: "https://webproxymu.com/pesanan/" + ref,
    }),
  });
  const tagihan = await r.json();
  return Response.json({ payUrl: tagihan.payUrl });   // arahkan pembeli ke sini
}

// app/api/bayar/callback/route.js — dipanggil pusat saat lunas
import { createHmac, timingSafeEqual } from "node:crypto";
export async function POST(req) {
  const raw = await req.text();
  const want = "sha256=" + createHmac("sha256", process.env.PAYMENT_HUB_KEY).update(raw).digest("hex");
  const got = req.headers.get("x-hub-signature") || "";
  if (got.length !== want.length || !timingSafeEqual(Buffer.from(got), Buffer.from(want)))
    return new Response("tanda tangan salah", { status: 401 });
  const ev = JSON.parse(raw);
  // Cari pesanan ev.ref di database-mu. Kalau sudah aktif, cukup jawab 200 (callback bisa datang 2x).
  // Cek ev.amount sama dengan harga pesanan, lalu aktifkan proxy-nya.
  return Response.json({ ok: true });
}
```
