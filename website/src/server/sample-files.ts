import type { Evidence, PlaceChange, StoredFile } from "@/api/types";
import { forBuilders } from "@/app/(aeris)/ui/preview";
import * as sample from "@/screens/samples";

/** Only while somebody looks at the previews under /ui, and never in a real installation. */
const isPreview = (request: Request) =>
  forBuilders() && new URL(request.headers.get("referer") ?? "http://x/").pathname.startsWith("/ui/");

const label = `<rect x="60" y="86" width="520" height="308" rx="26" fill="#23303a"/><rect x="60" y="86" width="520" height="54" rx="26" fill="#2e3f4b"/><rect x="112" y="168" width="416" height="172" rx="6" fill="#eef1ee"/><path d="M112 206h416M250 206v134M392 206v134M112 274h416" stroke="#9aa7a5" stroke-width="2"/><rect x="132" y="180" width="118" height="14" fill="#1d3a42"/><rect x="430" y="178" width="78" height="18" fill="#1d3a42"/><g fill="#5b6e74"><rect x="130" y="222" width="60" height="8"/><rect x="130" y="240" width="90" height="13"/><rect x="268" y="222" width="70" height="8"/><rect x="268" y="240" width="96" height="13"/><rect x="410" y="222" width="54" height="8"/><rect x="410" y="240" width="84" height="13"/><rect x="130" y="290" width="74" height="8"/><rect x="130" y="308" width="98" height="13"/><rect x="268" y="290" width="58" height="8"/><rect x="268" y="308" width="80" height="13"/></g>`;
const dent = `<path d="M96 352c26-16 58-14 78 6-10 24-46 32-72 20z" fill="#131b21"/><path d="M104 356c20-10 44-8 58 6" stroke="#55707f" stroke-width="4" fill="none"/>`;
const screen = `<rect x="110" y="70" width="420" height="340" rx="22" fill="#2b2f33"/><rect x="146" y="108" width="348" height="170" rx="8" fill="#0d1f19"/><g fill="#53e09a"><rect x="176" y="140" width="190" height="52"/><rect x="386" y="160" width="60" height="32"/><rect x="176" y="222" width="120" height="16"/><rect x="316" y="222" width="90" height="16"/></g><g fill="#6d757c"><circle cx="190" cy="340" r="24"/><circle cx="270" cy="340" r="24"/><rect x="340" y="318" width="140" height="44" rx="10"/></g>`;
const drawings = [label, screen, label + dent];

/** A drawing in place of a photo. Nothing in the previews is real. */
export function sampleOpens(request: Request, id: string): Response | null {
  if (!isPreview(request)) return null;
  const drawing = drawings[Number.parseInt(id.slice(-1), 16) % drawings.length];
  return new Response(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480" width="640" height="480"><rect width="640" height="480" fill="#b9bfba"/><path d="M0 400h640v80H0z" fill="#a3aaa5"/>${drawing}</svg>`,
    { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "no-store" } },
  );
}

/** Takes a file in and keeps nothing. A name with "virus", "slow" or "lost" shows what else can happen. */
export async function sampleArrives(request: Request): Promise<Response | null> {
  if (!isPreview(request)) return null;
  const name = decodeURIComponent(request.headers.get("x-file-name") ?? "photo.jpg");
  const { byteLength } = await request.arrayBuffer();
  if (name.includes("lost")) return Response.json({ code: "UNEXPECTED" }, { status: 502 });
  if (name.includes("program")) return Response.json({ code: "FILE_TYPE_NOT_ALLOWED" }, { status: 422 });
  const file: StoredFile = {
    id: `0a000078-0000-7000-8000-${(name.length % 9).toString().padStart(12, "0")}`,
    name,
    mediaType: /\.(jpe?g|png|webp)$/i.test(name) ? "image/jpeg" : "application/pdf",
    sizeBytes: byteLength,
    sha256: "0".repeat(64),
    state: name.includes("virus") ? "BLOCKED" : name.includes("slow") ? "WAITING" : "CLEAN",
    uploadedAt: "2026-12-22T09:00:00Z",
  };
  return Response.json(file, { status: 201 });
}

/** Answers a test or a swap as AERIS would, and saves nothing. A remark with "lost" shows what a bad signal does. */
export async function sampleAnswers(request: Request): Promise<Response | null> {
  if (!isPreview(request)) return null;
  const { kind, to, content } = (await request.json()) as {
    kind: string;
    to: { seen?: string };
    content: { partId?: string | null; note?: string; at?: string; values?: Evidence["values"] };
  };
  await new Promise((done) => setTimeout(done, 300));
  if (content.note?.includes("lost"))
    return Response.json({ ok: false, code: "UNEXPECTED" }, { status: 502 });
  const answer = (value: unknown) => Response.json({ ok: true, value });
  if (kind === "swap") {
    const [old, other] = [sample.drone.slots[0].part!, sample.summary("0144")];
    const forth = content.partId === other.id;
    return answer({
      id: sample.id(990),
      at: content.at ?? sample.now,
      version: Number(to.seen) + 1,
      out: forth || !content.partId ? old : other,
      in: !content.partId ? null : forth ? other : old,
      cameFrom: null,
    } satisfies PlaceChange);
  }
  const capacity = content.values?.find((v) => v.property === "DISCHARGE_CAPACITY");
  return answer({
    evidence: { ...sample.test(99, "2026-12-22", 0), values: content.values, observedAt: sample.now },
    health: sample.health(capacity?.value ?? null, "2026-12-22", capacity?.uncertainty),
  });
}
