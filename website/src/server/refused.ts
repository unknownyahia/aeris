import type { Problem } from "@/api/types";
import { text } from "@/text";

type No = { status: number; code: Problem["code"]; says?: string; wait?: number };

/** People who open an address read a sentence, and programs get the error in the shape of the API. */
export function refused(
  request: Request,
  { status, code, says = text.errors[code], wait }: No,
  more: Record<string, string> = {},
): Response {
  const headers = {
    ...more,
    "Cache-Control": "no-store",
    ...(wait ? { "Retry-After": `${wait}` } : {}),
  };
  if (request.headers.get("sec-fetch-dest") !== "document")
    return Response.json(
      { title: says, status, code },
      { status, headers: { ...headers, "Content-Type": "application/problem+json" } },
    );
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${text.product}</title><h1>${text.product}</h1><p>${says}</p>`,
    { status, headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } },
  );
}
