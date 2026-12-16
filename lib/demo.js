// Toko contoh "Pidz Proxy (demo)". Anggap ini web lain yang terpisah: ia hanya bicara ke pusat pembayaran
// lewat API (/api/hub/charge) dan menerima callback bertanda tangan. Datanya disimpan dengan awalan "demo:".
import { run } from "./store.js";
import { sites } from "./hub.js";

export const PRODUCTS = {
  "p1": { name: "Proxy 1 hari", days: 1, price: 5000 },
  "p7": { name: "Proxy 7 hari", days: 7, price: 25000 },
  "p30": { name: "Proxy 30 hari", days: 30, price: 75000 },
};

/** Kunci API milik toko demo, sama seperti web proxy-mu nanti menyimpan kuncinya sendiri di env. */
export const demoKey = () => sites().demo || "";

export async function getDemo(ref) {
  const [raw] = await run([["GET", `demo:order:${ref}`]]);
  return raw ? JSON.parse(raw) : null;
}

export async function putDemo(o) {
  await run([["SET", `demo:order:${o.ref}`, JSON.stringify(o), "EX", 7 * 24 * 3600]]);
}

/** Akun proxy CONTOH. Host .test tidak bisa dipakai di internet; ini hanya ilustrasi. */
export function exampleAccount(days) {
  const rnd = (n) => Array.from({ length: n }, () => "abcdefghjkmnpqrstuvwxyz23456789"[Math.floor(Math.random() * 31)]).join("");
  return {
    host: "proxy.contoh.test",
    port: 20000 + Math.floor(Math.random() * 9000),
    user: "demo_" + rnd(5),
    pass: rnd(10),
    until: Date.now() + days * 24 * 3600 * 1000,
    note: "Contoh saja, bukan akun asli",
  };
}
