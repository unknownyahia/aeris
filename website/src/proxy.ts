import { NextResponse, type NextRequest } from "next/server";
import type { Problem } from "./api/types";
import { sessions } from "./server/all-sessions";
import { cookie } from "./server/cookies";
import { filePolicy, headersFor, pagePolicy } from "./server/headers";
import { addressOf, Limits } from "./server/limits";
import { log, pattern } from "./server/log";
import { refused } from "./server/refused";
import { fingerprint, randomText } from "./server/sealed";
import { setting } from "./server/settings";

const limits = new Limits(async (word) => {
  const account = setting("DATABASE_HOST") ? await sessions().whose(word) : null;
  return account && fingerprint(account);
});
/** A megabyte. Nobody types more than that into a form. A photo or a report can have 25. */
const megabyte = 1024 * 1024;
const files = /^\/_next\/|^\/icon\.svg$/;
/** The sign-in service itself tells AERIS that somebody signed out. Its signature is the proof, not the origin. */
const fromServers = new Set(["/auth/signed-out"]);

/**
 * Runs before every page and address. It refuses what cannot come from a person using AERIS, says to the browser what
 * a page may do, and gives each request a number that stands in the logs of the website and of the backend.
 */
export async function proxy(request: NextRequest) {
  // The code on a label holds its address in capitals, because then it is easier to scan (docs/decisions/0044).
  const scanned = request.nextUrl.pathname.startsWith("/P/");
  const path = scanned ? request.nextUrl.pathname.replace("/P/", "/p/") : request.nextUrl.pathname;
  const home = setting("APP_ORIGIN") ?? request.nextUrl.origin;
  const https = home.startsWith("https:");
  // For everything that is no page.
  const bare = headersFor(filePolicy, https);
  if (files.test(path) || path.startsWith("/health/")) return NextResponse.next({ headers: bare });

  const number = crypto.randomUUID();
  const facts = { requestId: number, method: request.method, address: pattern(path) };
  const no = await problem(request, path, new URL(home).origin);
  if (no) {
    log.warn("refused", { ...facts, why: no.why });
    return refused(request, no, { ...bare, "X-Request-Id": number });
  }
  // Hundreds of orders to one drone say no more than the first one.
  if (!path.endsWith("/flight/orders")) log.info("request", facts);

  const isPublic = path.startsWith("/p/");
  const word = isPublic ? null : randomText(18);
  const policy = pagePolicy(word, https, process.env.NODE_ENV === "development");
  const headers = new Headers(request.headers);
  headers.set("x-request-id", number);
  // So a person comes back to this page after signing in.
  headers.set("x-aeris-path", path + request.nextUrl.search);
  // Next.js reads the word from here and writes it on its own scripts.
  headers.set("content-security-policy", policy);
  // A browser has no token. Whoever sends one is not a browser, and the backend has its own door for programs.
  headers.delete("authorization");
  // Whatever somebody has uploaded: nothing in it runs, also when a browser opens it as a page.
  const own = {
    ...(path.startsWith("/files/") ? bare : headersFor(policy, https)),
    "X-Request-Id": number,
    // What stands on a label is for whoever holds the battery, and not for search engines.
    ...(isPublic ? { "X-Robots-Tag": "noindex, nofollow" } : {}),
  };
  if (!scanned) return NextResponse.next({ request: { headers }, headers: own });
  const there = request.nextUrl.clone();
  there.pathname = path;
  return NextResponse.rewrite(there, { request: { headers }, headers: own });
}

type No = { status: number; why: string; code: Problem["code"]; wait?: number };
async function problem(request: NextRequest, path: string, home: string): Promise<No | null> {
  const { headers, method } = request;
  if (!["GET", "HEAD"].includes(method)) {
    // The browser says which website a request comes from. Another one cannot make a signed-in person change something.
    if (!fromServers.has(path) && headers.get("origin") !== home)
      return { status: 403, why: "origin", code: "BAD_REQUEST" };
    const size = Number(headers.get("content-length") ?? 0);
    const file = path === "/files";
    if (file && size > 25 * megabyte) return { status: 413, why: "size", code: "FILE_TOO_LARGE" };
    if (headers.has("transfer-encoding") || (!file && size > megabyte))
      return { status: 413, why: "size", code: "REQUEST_TOO_LARGE" };
  }
  const address = addressOf(headers.get("x-forwarded-for"));
  const wait = await limits.wait(path, address, request.cookies.get(cookie.session)?.value);
  return wait ? { status: 429, why: "limit", code: "TOO_MANY_REQUESTS", wait } : null;
}
