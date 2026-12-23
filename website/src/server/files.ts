import type { Problem } from "@/api/types";
import { sessions } from "./all-sessions";
import { go, reason } from "./answers";
import { currentSession } from "./here";
import { log } from "./log";
import { isLabel } from "./labels";
import { refused } from "./refused";
import type { Session } from "./sessions";
import { needSetting } from "./settings";

/** How many files of one person come in at the same time, and how many of all. The page itself sends two. */
const [mine, all] = [3, 20];
const coming = new Map<string, number>();
/** A photo over a weak signal takes a while. */
const patience = 120_000;

const id = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const numberOf = (request: Request) => request.headers.get("x-request-id") ?? undefined;

async function signedIn(): Promise<Session | null> {
  const session = await currentSession();
  return session && (await sessions().seen(session));
}
function ask(
  request: Request,
  session: Session | null,
  path: string,
  init: RequestInit & { duplex?: "half" } = {},
) {
  const headers = new Headers(init.headers);
  if (session) headers.set("Authorization", `Bearer ${session.access}`);
  const number = numberOf(request);
  if (number) headers.set("X-Request-Id", number);
  return fetch(`${needSetting("BACKEND_BASE_URL").replace(/\/$/, "")}/api/v3${path}`, {
    ...init,
    headers,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(patience),
  });
}
function wentWrong(request: Request, problem: unknown): Response {
  const about = { requestId: numberOf(request), reason: reason(problem) };
  // A phone that lost its signal is no mistake of ours.
  if (request.signal.aborted) log.info("Somebody was gone before a file had arrived", about);
  else log.error("A file could not be passed on", about);
  return refused(request, { status: 502, code: "UNEXPECTED" });
}

/**
 * Passes a photo or a report on to the backend, piece by piece, so it never lies in the memory of the website as a
 * whole. `X-Organisation` is that of the page that shows the form. The backend decides everything else.
 */
export async function bringFile(request: Request): Promise<Response> {
  const session = await signedIn().catch(() => null);
  if (!session) return refused(request, { status: 401, code: "SIGN_IN_REQUIRED" });
  const name = request.headers.get("x-file-name");
  const size = request.headers.get("content-length");
  if (!name || !size || !request.body) return refused(request, { status: 400, code: "BAD_REQUEST" });
  const who = `${session.account.issuer} ${session.account.subject}`;
  const own = coming.get(who) ?? 0;
  if (own >= mine || [...coming.values()].reduce((a, b) => a + b, 0) >= all)
    return refused(request, { status: 429, code: "TOO_MANY_REQUESTS", wait: 5 });
  coming.set(who, own + 1);
  try {
    const organisation = request.headers.get("x-organisation");
    const answer = await ask(request, session, "/files", {
      method: "POST",
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Length": size,
        "X-File-Name": name,
        ...(organisation ? { "X-Organisation": organisation } : {}),
      },
      body: request.body,
      duplex: "half",
    });
    return new Response(await answer.text(), {
      status: answer.status,
      headers: {
        "Content-Type": answer.headers.get("content-type") ?? "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch (problem) {
    return wentWrong(request, problem);
  } finally {
    const left = (coming.get(who) ?? 1) - 1;
    if (left) coming.set(who, left);
    else coming.delete(who);
  }
}

/** Hands over something that a browser shows or saves. `back` is where a person comes back to after signing in. */
async function passOn(
  request: Request,
  path: string,
  back: string,
  organisation?: string,
  accept?: string,
): Promise<Response> {
  const session = await signedIn().catch(() => null);
  if (!session)
    // Whoever opens the address in a window signs in first and then comes back.
    return request.headers.get("sec-fetch-dest") === "document"
      ? go(`/sign-in?return=${encodeURIComponent(back)}`)
      : refused(request, { status: 401, code: "SIGN_IN_REQUIRED" });
  return hand(request, session, path, {
    ...(organisation ? { "X-Organisation": organisation } : {}),
    ...(accept ? { Accept: accept } : {}),
  });
}
async function hand(
  request: Request,
  session: Session | null,
  path: string,
  wishes: Record<string, string> = {},
): Promise<Response> {
  try {
    const answer = await ask(request, session, path, { headers: wishes });
    if (!answer.ok) {
      const { code } = (await answer.json().catch(() => ({}))) as Partial<Problem>;
      return refused(request, { status: answer.status, code: code ?? "UNEXPECTED" });
    }
    const headers = new Headers({ "Cache-Control": "no-store" });
    for (const word of ["content-type", "content-length", "content-disposition"]) {
      const value = answer.headers.get(word);
      if (value) headers.set(word, value);
    }
    return new Response(answer.body, { headers });
  } catch (problem) {
    return wentWrong(request, problem);
  }
}

/** Shows a photo, or saves a report. The backend asks every time whether this person may open it. */
export async function openFile(request: Request, file: string, organisation?: string): Promise<Response> {
  if (!id.test(file)) return refused(request, { status: 404, code: "NOT_FOUND" });
  const small = new URL(request.url).searchParams.get("size") === "small";
  return passOn(
    request,
    `/files/${file}/content${small ? "?size=SMALL" : ""}`,
    `/files/${file}`,
    organisation,
  );
}

/** All decisions of a year with their outcomes, as a table for Excel. */
export async function saveDecisions(request: Request, organisation?: string): Promise<Response> {
  const year = new URL(request.url).searchParams.get("year") ?? "";
  if (!/^20\d\d$/.test(year)) return refused(request, { status: 404, code: "NOT_FOUND" });
  return passOn(request, `/decisions?year=${year}`, `/reports?year=${year}`, organisation, "text/csv");
}

/** The battery passport as data. */
export async function savePassport(request: Request, part: string, organisation?: string): Promise<Response> {
  const form = new URL(request.url).searchParams.get("form") ?? "";
  if (!id.test(part) || !["AAS", "JSON_LD"].includes(form))
    return refused(request, { status: 404, code: "NOT_FOUND" });
  return passOn(
    request,
    `/parts/${part}/passport/file?form=${form}`,
    `/parts/${part}/passport`,
    organisation,
    "application/json, application/ld+json",
  );
}

/** All tests of a year, for Excel. */
export async function saveTests(request: Request, organisation?: string): Promise<Response> {
  const year = new URL(request.url).searchParams.get("year") ?? "";
  if (!/^20\d\d$/.test(year)) return refused(request, { status: 404, code: "NOT_FOUND" });
  return passOn(
    request,
    `/evidence?from=${year}-01-01&until=${year}-12-31`,
    `/reports?year=${year}`,
    organisation,
    "text/csv",
  );
}

/** The empty table that somebody fills in with test results. */
export async function saveTemplate(request: Request, organisation?: string): Promise<Response> {
  return passOn(request, "/imports/template", "/parts/import", organisation, "text/csv");
}

/** A document that everybody may read who scans a label. Nobody has to sign in for it. */
export async function openPublicDocument(request: Request, label: string, file: string): Promise<Response> {
  if (!isLabel(label) || !id.test(file)) return refused(request, { status: 404, code: "NOT_FOUND" });
  return hand(request, null, `/public/passports/${label.toUpperCase()}/documents/${file}`);
}
