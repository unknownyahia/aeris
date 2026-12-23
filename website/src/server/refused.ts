import type { Problem } from "@/api/types";
import { textIn } from "@/text";
import { directionOf } from "@/text/language";
import { product } from "@/text/product";
import { languageFrom } from "./cookies";

type No = { status: number; code: Problem["code"]; wait?: number };

/** People who open an address read a sentence, and programs get the error in the shape of the API. */
export function refused(
  request: Request,
  { status, code, wait }: No,
  more: Record<string, string> = {},
): Response {
  const language = languageFrom(request.headers);
  const says = textIn(language).errors[code];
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
    `<!doctype html><html lang="${language}" dir="${directionOf(language)}"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${product}</title><h1>${product}</h1><p>${says}</p>`,
    { status, headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } },
  );
}
