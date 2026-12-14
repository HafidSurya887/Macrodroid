# Toko tes (web)

Halaman untuk menguji Pantau Notif: buat pesanan dengan nominal unik, transfer lewat DANA,
dan pesanan otomatis lunas begitu aplikasi mengirim notif uang masuk ke webhook.

## Isi
- `public/index.html`: halaman toko tes
- `api/order.js`: POST, membuat pesanan (harga + kode unik 1 sampai 499)
- `api/state.js`: GET, status pesanan dan log kiriman (dipanggil halaman tiap 2 detik)
- `api/payment/webhook.js`: POST, menerima kiriman dari aplikasi
- `api/pending.js`: GET, pesanan terbaru yang menunggu (dibaca HP kasir untuk menyalakan layar)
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

