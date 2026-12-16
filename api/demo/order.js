// GET /api/demo/order?ref=  -> status pesanan di toko demo (dibaca halaman /demo)
import { getDemo } from "../../lib/demo.js";

export async function GET(request) {
  const ref = new URL(request.url).searchParams.get("ref") || "";
  const o = ref ? await getDemo(ref) : null;
  return Response.json({ order: o }, { status: o ? 200 : 404, headers: { "Cache-Control": "no-store" } });
}
