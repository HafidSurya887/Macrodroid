// QRIS: ubah kode QRIS statis (milikmu) jadi QRIS bernominal untuk setiap pesanan.
// Format QRIS = TLV (tag 2 digit, panjang 2 digit, isi), diakhiri tag 63 berisi CRC16-CCITT.
//   tag 01: "11" statis / "12" dinamis
//   tag 54: nominal transaksi
//   tag 55–57: tip (dihapus supaya pembeli tidak diminta mengisi tip)
//   tag 59: nama merchant

export function crc16(str) {
  let crc = 0xffff;
  for (const b of Buffer.from(str, "utf8")) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export function parse(s) {
  const out = [];
  let i = 0;
  while (i < s.length) {
    const tag = s.slice(i, i + 2);
    const len = Number(s.slice(i + 2, i + 4));
    if (!/^\d{2}$/.test(tag) || !Number.isInteger(len)) throw new Error("Format QRIS tidak dikenali.");
    const val = s.slice(i + 4, i + 4 + len);
    if (val.length !== len) throw new Error("Kode QRIS terpotong.");
    out.push([tag, val]);
    i += 4 + len;
  }
  return out;
}

/** @returns {ok, error?, merchant?} */
export function check(raw) {
  const s = String(raw || "").trim();
  if (!s) return { ok: false, error: "Kosong." };
  if (!s.startsWith("000201")) return { ok: false, error: "Bukan kode QRIS (harus diawali 000201)." };
  if (!/6304[0-9A-Fa-f]{4}$/.test(s)) return { ok: false, error: "Kode QRIS tidak lengkap (CRC di akhir tidak ada)." };
  if (crc16(s.slice(0, -4)) !== s.slice(-4).toUpperCase()) return { ok: false, error: "CRC tidak cocok; kodenya mungkin salah salin." };
  try {
    const tags = parse(s);
    const merchant = (tags.find(([t]) => t === "59") || [])[1] || "";
    return { ok: true, merchant };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

/** QRIS statis + nominal -> QRIS dinamis bernominal (CRC dihitung ulang). */
export function withAmount(raw, amount) {
  const s = String(raw).trim();
  const tags = parse(s).filter(([t]) => !["54", "55", "56", "57", "63"].includes(t));
  const pi = tags.findIndex(([t]) => t === "01");
  if (pi >= 0) tags[pi] = ["01", "12"];
  tags.push(["54", String(Math.round(amount))]);
  tags.sort((a, b) => Number(a[0]) - Number(b[0]));
  const body = tags.map(([t, v]) => t + String(v.length).padStart(2, "0") + v).join("") + "6304";
  return body + crc16(body);
}

/** Dari env QRIS_STATIC; null kalau tidak diatur atau tidak valid. */
export function fromEnv() {
  const raw = process.env.QRIS_STATIC || "";
  if (!raw) return null;
  const c = check(raw);
  return c.ok ? { raw: raw.trim(), merchant: c.merchant } : { error: c.error };
}
