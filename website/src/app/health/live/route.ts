// The program runs. Docker asks this every few seconds.
export const dynamic = "force-dynamic";
export function GET() {
  return new Response("up", { headers: { "Cache-Control": "no-store" } });
}
