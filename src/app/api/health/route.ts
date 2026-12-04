export const dynamic = "force-dynamic";

// Share data lives in Firestore (accessed directly from the browser), so the
// server only needs to report that it is up.
export function GET() {
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
