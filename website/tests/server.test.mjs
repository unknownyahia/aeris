// What the website's own server does before any page is shown.
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { load } from "./load.mjs";

const require = createRequire(import.meta.url);
const folder = fs.mkdtempSync(path.join(os.tmpdir(), "aeris-secrets-"));
process.env.AERIS_SECRETS_FOLDER = folder;
const { needSetting, safeAddress, setting } = load("server/settings");

test("A setting comes from the environment or from a file", () => {
  fs.writeFileSync(path.join(folder, "FROM_FILE"), "from the file\n");
  process.env.FROM_ENVIRONMENT = "from outside";
  assert.equal(setting("FROM_FILE"), "from the file");
  assert.equal(setting("FROM_ENVIRONMENT"), "from outside");
  assert.equal(setting("NOWHERE"), undefined);
  assert.throws(() => needSetting("NOWHERE"), /NOWHERE is missing/);
});

test("Addresses are encrypted, except on this computer", () => {
  for (const good of [
    "https://aeris.example",
    "https://sign-in:8443/realms/aeris",
    "http://localhost:3206",
    "http://127.0.0.1:8380/realms/aeris",
  ])
    assert.ok(safeAddress(good));
  for (const bad of [
    "http://aeris.example",
    "http://localhost.evil.example",
    "https://user:word@aeris.example",
    "https://aeris.example/?next=x",
    "ftp://localhost",
  ])
    assert.throws(() => safeAddress(bad), bad);
});

test("After signing in, a person only ever lands on a page of AERIS", () => {
  const { backTo } = load("server/addresses");
  for (const good of ["/", "/parts?sort=age", "/parts/0191b0a2/decide#why"]) assert.equal(backTo(good), good);
  for (const bad of [
    null,
    "",
    "https://evil.example/",
    "//evil.example/",
    "/\\evil.example",
    "/\t/evil.example",
    "javascript:alert(1)",
    "/auth/signout",
    "/sign-in?return=/sign-in",
    "/health/ready",
  ])
    assert.equal(backTo(bad), "/", String(bad));
});

const { NextRequest } = require("next/server");
const home = "http://localhost:3206";
/** One request through the entry of the website. Every test has its own address, so the counting does not mix. */
async function knock(path, { address = "203.0.113.1", ...options } = {}) {
  const { proxy } = load("proxy");
  const headers = { "x-forwarded-for": address, ...options.headers };
  return proxy(new NextRequest(home + path, { ...options, headers }));
}

test("Every request gets its own number, and a token from outside is thrown away", async () => {
  const run = () =>
    knock("/parts?sort=age", {
      headers: { authorization: "Bearer stolen", "x-request-id": "chosen", "x-aeris-path": "/elsewhere" },
    });
  const answer = await run();
  const inside = (name) => answer.headers.get(`x-middleware-request-${name}`);
  assert.equal(inside("x-aeris-path"), "/parts?sort=age");
  assert.match(inside("x-request-id"), /^[0-9a-f-]{36}$/);
  assert.equal(inside("x-request-id"), answer.headers.get("x-request-id"));
  assert.notEqual((await run()).headers.get("x-request-id"), answer.headers.get("x-request-id"));
  assert.ok(!answer.headers.get("x-middleware-override-headers").split(",").includes("authorization"));
});

/** Every page and every address of the website, from the folder that Next.js builds them from. */
function addresses(folder = new URL("../src/app/", import.meta.url), at = "") {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((file) => {
    if (file.isDirectory())
      return addresses(
        new URL(`${file.name}/`, folder),
        file.name.startsWith("(") ? at : `${at}/${file.name}`,
      );
    return /^(page|route)\.tsx?$/.test(file.name) ? [at.replace(/\[[^\]]+\]/g, "x") || "/"] : [];
  });
}
test("Every page and every address carries the same strict headers", async () => {
  const all = addresses();
  assert.ok(
    all.length > 20 && all.includes("/") && all.includes("/parts/x") && all.includes("/auth/signin"),
    all.join(),
  );
  let word;
  for (const path of [...all, "/_next/static/chunks/a.js", "/icon.svg", "/no/such/page"]) {
    const { headers } = await knock(path);
    const policy = headers.get("content-security-policy");
    for (const rule of [
      "default-src 'none'",
      "object-src 'none'",
      "base-uri 'none'",
      "frame-ancestors 'none'",
    ])
      assert.ok(policy.split("; ").includes(rule), `${path}: ${rule}`);
    const scripts = policy.split("; ").find((rule) => rule.startsWith("script-src"));
    if (path.startsWith("/p/")) assert.equal(scripts, "script-src 'none'", "strangers run no program");
    else if (scripts) {
      assert.match(scripts, /^script-src 'nonce-[\w-]{24}' 'strict-dynamic'$/, path);
      assert.equal(headers.get("x-middleware-request-content-security-policy"), policy);
      assert.notEqual(scripts, word, "a new word for every answer");
      word = scripts;
    }
    assert.equal(headers.get("x-content-type-options"), "nosniff");
    assert.equal(headers.get("referrer-policy"), "strict-origin-when-cross-origin");
    assert.match(headers.get("permissions-policy"), /camera=\(self\).*microphone=\(\)/);
    assert.equal(headers.get("cross-origin-opener-policy"), "same-origin");
    assert.equal(headers.get("strict-transport-security"), null, "only over https");
  }
  process.env.APP_ORIGIN = "https://aeris.example";
  const safe = await knock("/parts");
  assert.equal(safe.headers.get("strict-transport-security"), "max-age=31536000; includeSubDomains");
  assert.match(safe.headers.get("content-security-policy"), /upgrade-insecure-requests/);
  delete process.env.APP_ORIGIN;
});

test("Another website cannot change anything here", async () => {
  const post = (path, headers) => knock(path, { method: "POST", headers, address: "203.0.113.2" });
  for (const path of ["/parts/x", "/send", "/files", "/auth/signout", "/auth/still-here"]) {
    assert.equal((await post(path, { origin: home })).status, 200, path);
    for (const headers of [{ origin: "https://evil.example" }, { origin: "null" }, {}])
      assert.equal((await post(path, headers)).status, 403, `${path} ${headers.origin}`);
  }
  assert.equal((await post("/auth/signed-out", {})).status, 200, "the sign-in service has no origin");
});

test("Nobody sends more than a megabyte, or hides how much it is", async () => {
  const post = (headers) =>
    knock("/parts/x", { method: "POST", headers: { origin: home, ...headers }, address: "203.0.113.3" });
  assert.equal((await post({ "content-length": "1048576" })).status, 200);
  assert.equal((await post({ "content-length": "1048577" })).status, 413);
  assert.equal((await post({ "transfer-encoding": "chunked" })).status, 413);
});

test("A photo may have 25 megabytes, and nothing in a file ever runs", async () => {
  const bring = (size, path = "/files") =>
    knock(path, {
      method: "POST",
      headers: { origin: home, "content-length": `${size}` },
      address: "203.0.113.31",
    });
  assert.equal((await bring(25 * 1024 * 1024)).status, 200);
  const large = await bring(25 * 1024 * 1024 + 1);
  assert.deepEqual([large.status, (await large.json()).code], [413, "FILE_TOO_LARGE"]);
  assert.equal((await bring(2_000_000, "/files/x")).status, 413);
  const policy = (answer) => answer.headers.get("content-security-policy");
  const file = await knock("/files/0a000079-0000-7000-8000-000000000001", { address: "203.0.113.31" });
  assert.match(
    policy(file),
    /^default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'$/,
  );
  assert.match(policy(await knock("/parts", { address: "203.0.113.31" })), /script-src 'nonce-/);
});

test("The 301st request in a minute is refused, in words for people and in a shape for programs", async () => {
  const address = "203.0.113.4";
  for (let i = 0; i < 300; i++) assert.equal((await knock("/parts", { address })).status, 200);
  const program = await knock("/parts", { address });
  assert.equal(program.status, 429);
  assert.ok(
    Number(program.headers.get("retry-after")) >= 1 && Number(program.headers.get("retry-after")) <= 60,
  );
  assert.equal((await program.json()).code, "TOO_MANY_REQUESTS");
  const person = await knock("/parts", { address, headers: { "sec-fetch-dest": "document" } });
  assert.match(await person.text(), /<p>That was a lot at once\. Wait a minute, then try again\.<\/p>/);
  assert.equal((await knock("/parts", { address: "203.0.113.5" })).status, 200, "nobody else has to wait");
  assert.equal((await knock("/health/ready", { address })).status, 200, "Docker may always ask");
});

test("A minute later it works again, and signing in has its own limit", async () => {
  const { Limits } = load("server/limits");
  let now = 1_000_000;
  const limits = new Limits(
    async () => null,
    () => now,
  );
  const ask = (path, address = "a") => limits.wait(path, address, undefined);
  for (let i = 0; i < 300; i++) assert.equal(await ask("/parts"), 0);
  now += 59_500;
  assert.equal(await ask("/parts"), 1);
  now += 500;
  assert.equal(await ask("/parts"), 0);
  for (let i = 0; i < 30; i++) assert.equal(await ask("/auth/signin"), 0);
  assert.equal(await ask("/auth/signin"), 60);
  assert.equal(await ask("/auth/callback"), 0, "whoever began may finish");
});

test("The address of a label works in capitals too, and no search engine keeps it", async () => {
  const token = "7Q2M9XKD4RTV8NBH3WCE6YJF5A";
  const scanned = await knock(`/P/${token}?in=ar`, { address: "203.0.113.41" });
  assert.equal(scanned.headers.get("x-middleware-rewrite"), `${home}/p/${token}?in=ar`);
  assert.equal(scanned.headers.get("x-middleware-request-x-aeris-path"), `/p/${token}?in=ar`);
  for (const answer of [scanned, await knock(`/p/${token}`, { address: "203.0.113.41" })]) {
    assert.equal(answer.headers.get("x-robots-tag"), "noindex, nofollow");
    assert.match(answer.headers.get("content-security-policy"), /script-src 'none'; style-src 'self';/);
  }
  assert.equal((await knock("/parts", { address: "203.0.113.41" })).headers.get("x-robots-tag"), null);
});

test("Nobody collects labels: 30 in a minute, and people who are signed in scan as many as they like", async () => {
  const { Limits } = load("server/limits");
  const limits = new Limits(
    async (word) => word,
    () => 1_000_000,
  );
  for (let i = 0; i < 30; i++) assert.equal(await limits.wait("/p/x", "a", undefined), 0);
  assert.equal(await limits.wait("/p/x", "a", undefined), 60);
  assert.equal(await limits.wait("/p/x/declaration", "a", undefined), 60, "also its documents");
  assert.equal(await limits.wait("/", "a", undefined), 0, "and still signs in");
  await limits.wait("/", "b", "sami");
  for (let i = 0; i < 60; i++) assert.equal(await limits.wait("/p/x", "b", "sami"), 0);
});

test("Whoever steers a drone sends hundreds of orders, and the pages still open", async () => {
  const { Limits } = load("server/limits");
  const limits = new Limits(
    async (word) => word,
    () => 1_000_000,
  );
  const ask = (path) => limits.wait(path, "a", "noor");
  await ask("/");
  for (let i = 0; i < 900; i++) assert.equal(await ask("/drones/x/flight/orders"), 0);
  assert.equal(await ask("/drones/x/flight/orders"), 60);
  assert.equal(await ask("/drones/x"), 0);
});

test("People are counted, not cookies, and an invented cookie does not help", async () => {
  const { Limits } = load("server/limits");
  let asked = 0;
  const whose = async (word) => (asked++, { phone: "layla", computer: "layla", other: "omar" })[word] ?? null;
  const limits = new Limits(whose, () => 1_000_000);
  const ask = (word, address = "workshop") => limits.wait("/parts", address, word);
  await ask("phone");
  await ask("computer"); // the first request of each cookie counts for the address
  for (let i = 0; i < 300; i++) assert.equal(await ask(i % 2 ? "phone" : "computer", `address ${i}`), 0);
  assert.equal(await ask("phone", "somewhere else"), 60, "300 for both devices together");
  assert.equal(await ask("other"), 0);
  assert.equal(asked, 3);
  for (let i = 0; i < 297; i++) assert.equal(await ask(`invented ${i}`), 0);
  assert.equal(await ask("invented"), 60);
  assert.equal(asked, 300, "and then the database is left alone");
  assert.equal(await ask("other"), 0, "people who are signed in go on working");
});

test("The address is the one that our own server saw, and not what the visitor claims", () => {
  const { addressOf } = load("server/limits");
  for (const [forwarded, address] of [
    ["203.0.113.7", "203.0.113.7"],
    ["1.2.3.4, 203.0.113.7", "203.0.113.7"],
    ["::ffff:172.18.0.1", "172.18.0.1"],
    ["2001:db8:1:2:3:4:5:6", "2001:db8:1:2"],
    ["2001:db8::1", "2001:db8:0:0"],
    ["::1", "0:0:0:0"],
    [null, "unknown"],
    ["", "unknown"],
  ])
    assert.equal(addressOf(forwarded), address, String(forwarded));
});

test("The log says what was asked, and never a secret from the address", () => {
  const { pattern } = load("server/log");
  assert.equal(pattern("/parts/0191b0a2-1111-7000-8000-000000000001/test"), "/parts/{id}/test");
  assert.equal(pattern("/join/m3Qk9sZ1xY7vB2nL5pR8tW4uC6aE0dF"), "/join/{secret}");
  assert.equal(pattern("/p/7Q2M9XKD4RTV8NBH3WCE6YJF5A"), "/p/{secret}");
  assert.equal(pattern("/settings/organisation"), "/settings/organisation");
  assert.equal(pattern("/"), "/");
});

test("Every line of the log is JSON with a time and a level", () => {
  const { log } = load("server/log");
  const [lines, before] = [[], console.log];
  console.log = (text) => lines.push(text);
  log.info("request", { requestId: "abc", address: "/parts", nothing: undefined });
  console.log = before;
  const said = JSON.parse(lines[0]);
  assert.ok(Math.abs(Date.parse(said["@timestamp"]) - Date.now()) < 5000);
  assert.deepEqual(
    { ...said, "@timestamp": "" },
    { "@timestamp": "", level: "INFO", message: "request", requestId: "abc", address: "/parts" },
  );
});

test("When the backend is gone for two minutes, somebody is told once, and once when it is back", async () => {
  const { BackendWatch } = load("server/watch");
  const quiet = [console.log, console.error];
  console.log = console.error = () => {};
  let [ready, arrives] = [true, true];
  const told = [];
  const watch = new BackendWatch(
    async () => ready,
    async (body) => (arrives && told.push(body), arrives),
  );
  const look = async (from, to) => {
    for (let s = from; s <= to; s += 30) await watch.look(s * 1000);
  };
  await look(0, 60);
  ready = false;
  await look(90, 180);
  assert.equal(told.length, 0, "a restart is no news");
  await look(210, 900);
  assert.deepEqual(
    told.map((m) => `${m.rule} ${m.state}`),
    ["backend-gone problem"],
  );
  arrives = false;
  ready = true;
  await look(930, 960);
  arrives = true;
  await look(990, 1200);
  assert.equal(told.length, 2, "a message that did not arrive is sent again");
  assert.match(told[1].text, /^AERIS: over again\. It lasted 15 minutes\. \(backend-gone\)$/);
  [console.log, console.error] = quiet;
});

test("A neighbour that does not answer counts as down, and is not asked every time", async () => {
  const { answers } = load("server/neighbours");
  const [before, asked] = [globalThis.fetch, []];
  let status = 200;
  globalThis.fetch = async (address) => {
    asked.push(address);
    if (status === 0) throw new Error("nobody there");
    return new Response("up", { status });
  };
  assert.equal(await answers("http://one", 0), true);
  status = 503;
  assert.equal(await answers("http://one", 9_000), true, "the answer counts for ten seconds");
  assert.equal(await answers("http://one", 11_000), false);
  status = 0;
  assert.equal(await answers("http://two", 0), false);
  globalThis.fetch = before;
  assert.equal(asked.length, 3);
});
