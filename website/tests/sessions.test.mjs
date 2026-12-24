// Signing in, staying signed in for a working day, and signing out. With a real database and a stand-in for the
// sign-in service. "aeris check website" brings the database.
import assert from "node:assert/strict";
import http from "node:http";
import { createRequire } from "node:module";
import { after, afterEach, before, test } from "node:test";
import { load } from "./load.mjs";
import { signInService } from "./stand-ins/sign-in-service.mjs";

const skip = !process.env.DATABASE_HOST && 'This needs a database. Type "aeris check website"';
const minute = 60_000;
const hour = 60 * minute;
const site = "http://localhost:3206";
let service, next, code, database;

before(async () => {
  if (skip) return;
  service = await signInService();
  Object.assign(process.env, {
    APP_ORIGIN: site,
    OIDC_ISSUER: service.issuer,
    OIDC_SERVER_ADDRESS: service.inside,
    OIDC_CLIENT_ID: service.client,
    OIDC_CLIENT_SECRET: service.secret,
    SESSION_ENCRYPTION_KEY: "ab".repeat(32),
  });
  next = createRequire(import.meta.url)("./stand-ins/next.cjs");
  code = {
    ...load("server/sessions"),
    ...load("server/sign-in-service"),
    ...load("server/sealed"),
    ...load("server/cookies"),
    signin: load("app/auth/signin/route").GET,
    callback: load("app/auth/callback/route").GET,
    signout: load("app/auth/signout/route").POST,
    signedOut: load("app/auth/signed-out/route").POST,
    stillHere: load("app/auth/still-here/route"),
    bring: load("app/files/route").POST,
    open: load("app/files/[id]/route").GET,
    follow: load("app/(aeris)/drones/[id]/live/route").GET,
    fly: load("app/(aeris)/drones/[id]/flight/orders/route").POST,
    find: load("app/find/route").GET,
    passport: load("app/(aeris)/parts/[id]/passport/file/route").GET,
    tests: load("app/(aeris)/reports/tests.csv/route").GET,
  };
  database = load("server/database").database();
});
afterEach(async () => {
  if (skip) return;
  service.answers.renew = null;
  service.answers.claims = {};
  service.answers.delay = 0;
  service.clock(() => Date.now());
  await database.query("DELETE FROM web.session");
});
after(async () => {
  if (skip) return;
  await service.stop();
  await database.end();
});

const at = (path, headers = {}) => {
  const url = new URL(path, site);
  return { nextUrl: url, url: url.href, headers: new Headers(headers) };
};
const cookieOf = (name) => next.written().findLast((c) => c.name === name);
/** Signs in through the real addresses. Gives back what the browser and the service know then. */
async function signIn({ subject = "khalid", back = "/parts?sort=age", session, cookies = {} } = {}) {
  next.request({ cookies });
  const away = await code.signin(at(`/auth/signin?return=${encodeURIComponent(back)}`));
  const flow = next.written().at(-1);
  const agreed = service.agree(away.headers.get("location"), subject, session);
  next.request({ cookies: { ...cookies, [flow.name]: flow.value } });
  const home = await code.callback(at(agreed.back.slice(site.length)));
  return { ...agreed, home, flow, away, word: cookieOf(code.cookie.session)?.value };
}
/** Sessions with a clock that the test moves. */
function moved() {
  let now = Date.now();
  service.clock(() => now);
  return {
    sessions: new code.Sessions(database, { renew: code.renew, leave: code.leave }, () => now),
    pass: (time) => (now += time),
    now: () => now,
  };
}
const count = async () => Number((await database.query("SELECT count(*) FROM web.session")).rows[0].count);

test("A person signs in and comes back to the same page", { skip }, async () => {
  const { home, word, flow, away } = await signIn();
  assert.equal(home.status, 303);
  assert.equal(home.headers.get("location"), `${site}/parts?sort=age`);
  const asked = new URL(away.headers.get("location")).searchParams;
  assert.equal(asked.get("code_challenge_method"), "S256");
  assert.ok(asked.get("nonce") && asked.get("state"));
  const session = await new code.Sessions(database, code).open(word);
  assert.equal(session.account.subject, "khalid");
  assert.match(session.access, /^access-khalid-/);
  // The cookie of the way there is gone, and all cookies are out of reach for scripts.
  assert.equal(cookieOf(flow.name).maxAge, 0);
  for (const c of next.written()) {
    assert.match(c.name, /^__Host-/);
    assert.deepEqual([c.httpOnly, c.secure, c.sameSite, c.path], [true, true, "lax", "/"]);
  }
});

test(
  "A person changes the own password at the sign-in service and comes back with a new session",
  { skip },
  async () => {
    const first = await signIn();
    const change = async (what, status) => {
      const cookies = { [code.cookie.session]: first.word };
      next.request({ cookies });
      const away = await code.signin(at(`/auth/signin?change=${what}&return=/settings/account`));
      const asked = new URL(away.headers.get("location"));
      const flow = next.written().at(-1);
      const agreed = service.agree(asked.href, "khalid", first.session);
      next.request({ cookies: { ...cookies, [flow.name]: flow.value } });
      const home = await code.callback(at(`${agreed.back.slice(site.length)}&kc_action_status=${status}`));
      return { asks: asked.searchParams.get("kc_action"), to: home.headers.get("location") };
    };
    assert.deepEqual(await change("password", "success"), {
      asks: "UPDATE_PASSWORD",
      to: `${site}/settings/account?news=changed`,
    });
    assert.equal(await count(), 1, "the old session is gone");
    assert.notEqual(cookieOf(code.cookie.session).value, first.word);
    assert.equal((await change("second-step", "cancelled")).to, `${site}/settings/account?news=nothing`);
    // A link on another website never signs anybody in by itself. It shows our own page first.
    next.request();
    const foreign = await code.signin(at("/auth/signin?return=/parts", { "sec-fetch-site": "cross-site" }));
    assert.equal(foreign.headers.get("location"), `${site}/sign-in?return=%2Fparts`);
    // Only the three things that AERIS knows. Anything else is an ordinary sign-in.
    next.request();
    const odd = await code.signin(at("/auth/signin?change=delete_account&return=/parts"));
    assert.equal(new URL(odd.headers.get("location")).searchParams.get("kc_action"), null);
    // Its pages speak the language of ours.
    assert.equal(new URL(odd.headers.get("location")).searchParams.get("ui_locales"), "en");
    const arabic = await code.signin(at("/auth/signin", { cookie: "__Host-aeris-language=ar" }));
    assert.equal(new URL(arabic.headers.get("location")).searchParams.get("ui_locales"), "ar");
  },
);

test("A person sees where the account is open, and ends all others at once", { skip }, async () => {
  const [phone, office, stranger] = [await signIn(), await signIn(), await signIn({ subject: "sami" })];
  const all = new code.Sessions(database, code);
  const here = await all.open(office.word);
  assert.equal((await all.of(here.account)).length, 2);
  service.asked.left.length = 0;
  assert.equal(await all.endOthers(here), 1);
  assert.equal(await all.open(phone.word), null);
  assert.ok((await all.open(office.word)) && (await all.open(stranger.word)));
  assert.deepEqual(service.asked.left, [phone.session.id]);
});

test("Requests are counted for the person, whichever browser sends them", { skip }, async () => {
  const [phone, office] = [await signIn(), await signIn()];
  const all = new code.Sessions(database, code);
  assert.deepEqual(await all.whose(phone.word), await all.whose(office.word));
  assert.equal(await all.whose("invented"), null);
});

test("Neither the browser nor the database ever holds a readable token", { skip }, async () => {
  const { word, home } = await signIn();
  assert.match(word, /^[\w-]{43}$/); // 32 random bytes and nothing else
  const session = await new code.Sessions(database, code).open(word);
  const { rows } = await database.query(
    "SELECT s::text AS line, encode(tokens, 'escape') AS sealed FROM web.session s",
  );
  for (const secret of [session.access, session.access.slice(0, 14), word])
    assert.ok(!`${rows[0].line} ${rows[0].sealed}`.includes(secret));
  const outside = JSON.stringify([next.written(), [...home.headers]]);
  assert.ok(!outside.includes(session.access));
});

test("A working day of ten hours needs one sign-in", { skip }, async () => {
  const { word } = await signIn();
  const day = moved();
  service.asked.renewals = 0;
  for (let passed = 0; passed < 10 * hour; passed += 7 * minute) {
    const session = await day.sessions.open(word);
    assert.ok(session, `signed out after ${passed / hour} hours`);
    assert.ok(await day.sessions.seen(session));
    day.pass(7 * minute);
  }
  assert.ok(service.asked.renewals > 80);
  // Also a lunch break of 55 minutes does no harm.
  day.pass(48 * minute);
  assert.ok(await day.sessions.open(word));
});

test("After an hour without use the session ends, here and at the sign-in service", { skip }, async () => {
  const { word, session } = await signIn();
  const day = moved();
  day.pass(61 * minute);
  assert.equal(await day.sessions.open(word), null);
  assert.equal(await count(), 0);
  assert.ok(service.asked.left.includes(session.id));
});

test("After twelve hours the session ends, also with use", { skip }, async () => {
  const { word } = await signIn();
  const day = moved();
  for (let i = 0; i < 23; i++) {
    day.pass(30 * minute);
    assert.ok(await day.sessions.seen(await day.sessions.open(word)));
  }
  day.pass(28 * minute);
  const late = await day.sessions.seen(await day.sessions.open(word));
  assert.deepEqual(
    [code.stateOf(late, day.now()).final, code.stateOf(late, day.now()).left <= 2 * minute],
    [true, true],
  );
  day.pass(2 * minute);
  assert.equal(await day.sessions.open(word), null);
});

test("Ten requests at once renew only once, also with two servers", { skip }, async () => {
  const { word } = await signIn();
  const day = moved();
  const other = new code.Sessions(database, { renew: code.renew, leave: code.leave }, day.now);
  day.pass(4.5 * minute);
  service.asked.renewals = 0;
  service.answers.delay = 60;
  const all = await Promise.all(
    Array.from({ length: 10 }, (_, i) => (i % 2 ? day.sessions : other).open(word)),
  );
  assert.equal(service.asked.renewals, 1);
  assert.equal(new Set(all.map((s) => s.access)).size, 1);
});

test("When the renewal is refused, the person signs in again", { skip }, async () => {
  const { word } = await signIn();
  const day = moved();
  day.pass(5 * minute);
  service.answers.renew = [400, { error: "invalid_grant" }];
  assert.equal(await day.sessions.open(word), null);
  assert.equal(await count(), 0);
});

test("When the sign-in service is down for a moment, nobody is signed out", { skip }, async () => {
  const { word } = await signIn();
  const day = moved();
  service.answers.renew = [503, { error: "temporarily_unavailable" }];
  day.pass(4.2 * minute); // the old token still works for some seconds
  assert.ok(await day.sessions.open(word));
  day.pass(2 * minute);
  await assert.rejects(day.sessions.open(word));
  assert.equal(await count(), 1);
  service.answers.renew = null;
  assert.ok(await day.sessions.open(word));
});

test("A restart of the website signs nobody out", { skip }, async () => {
  const { word } = await signIn();
  const { Pool } = await import("pg");
  // A pool hides its password from everybody who copies its options.
  const fresh = new Pool({ ...database.options, password: database.options.password });
  assert.ok(await new code.Sessions(fresh, code).open(word));
  await fresh.end();
});

test("Signing out makes the cookie worthless and tells the sign-in service", { skip }, async () => {
  const { word, session } = await signIn();
  next.request({ cookies: { [code.cookie.session]: word } });
  const refused = await code.signout(at("/auth/signout", { origin: "https://evil.example" }));
  assert.equal(refused.status, 403);
  assert.equal(await count(), 1);
  const leave = (what) =>
    code.signout(
      new Request(`${site}/auth/signout`, {
        ...{ method: "POST", headers: { origin: site } },
        body: new URLSearchParams(what),
      }),
    );
  const left = await leave({});
  assert.equal(left.headers.get("location"), `${site}/sign-in?left`);
  assert.equal(left.headers.get("clear-site-data"), '"storage"');
  // What somebody else has written on this phone still has to go out.
  assert.equal((await leave({ keep: "others" })).headers.get("clear-site-data"), null);
  assert.deepEqual([cookieOf(code.cookie.session).value, cookieOf(code.cookie.session).maxAge], ["", 0]);
  assert.ok(service.asked.left.includes(session.id));
  assert.deepEqual(service.asked.outside, []); // between servers, nothing takes the way of the browser
  // Somebody has copied the cookie before.
  assert.equal(await new code.Sessions(database, code).open(word), null);
  next.request({ cookies: { [code.cookie.session]: word } });
  assert.equal((await code.stillHere.GET()).status, 401);
});

test("Signing out elsewhere ends exactly this session", { skip }, async () => {
  const computer = await signIn();
  const phone = await signIn();
  const say = (token) =>
    code.signedOut(
      new Request(`${site}/auth/signed-out`, {
        method: "POST",
        body: new URLSearchParams({ logout_token: token }),
      }),
    );
  const { goodbye } = service;
  const old = Math.floor(Date.now() / 1000) - 3600;
  const [head, body, signature] = goodbye(computer.session).split(".");
  const unsigned = Buffer.from('{"alg":"none"}').toString("base64url");
  for (const [what, token] of Object.entries({
    "another audience": goodbye(computer.session, { aud: "somebody-else" }),
    "another issuer": goodbye(computer.session, { iss: "https://evil.example" }),
    "an old message": goodbye(computer.session, { iat: old, exp: old + 120 }),
    "a sign-in token": goodbye(computer.session, { events: undefined, nonce: "n" }),
    "another kind of token": goodbye(computer.session, {}, { typ: "JWT" }),
    "nobody in it": goodbye(computer.session, { sub: undefined, sid: undefined }),
    "no signature": `${unsigned}.${body}.`,
    "a changed signature": `${head}.${body}.${signature.slice(0, -4)}AAAA`,
    "no token": "hello",
  })) {
    assert.equal((await say(token)).status, 400, what);
    assert.equal(await count(), 2, what);
  }
  assert.equal((await say(goodbye(computer.session))).status, 200);
  const sessions = new code.Sessions(database, code);
  assert.equal(await sessions.open(computer.word), null);
  assert.ok(await sessions.open(phone.word));
  // A message without a session means every session of the person.
  assert.equal((await say(goodbye(phone.session, { sid: undefined }))).status, 200);
  assert.equal(await count(), 0);
});

test("A false way back from the sign-in service opens nothing", { skip }, async () => {
  const seconds = Math.floor(Date.now() / 1000);
  for (const [what, claims] of Object.entries({
    "another issuer": { iss: "https://evil.example" },
    "another website": { aud: "somebody-else" },
    "another attempt": { nonce: "wrong" },
    "too old": { iat: seconds - 7200, exp: seconds - 3600 },
  })) {
    service.answers.claims = claims;
    const { home, word } = await signIn({ back: "/fleet" });
    assert.match(home.headers.get("location"), /\/sign-in\?problem=\w+&return=%2Ffleet$/, what);
    assert.equal(word, undefined, what);
  }
  service.answers.claims = {};
  // A code without the cookie of the browser that began, as in a link from somebody else.
  next.request();
  const away = await code.signin(at("/auth/signin"));
  const { back } = service.agree(away.headers.get("location"));
  next.request();
  const stranger = await code.callback(at(back.slice(site.length)));
  assert.match(stranger.headers.get("location"), /problem=again/);
  assert.equal(await count(), 0);
});

test("Signing in again in the same browser replaces the old session", { skip }, async () => {
  const first = await signIn();
  // The twelve hours are nearly over.
  await database.query(
    "UPDATE web.session SET ends_at = now() + interval '2 minutes', created_at = now() - interval '11 hours'",
  );
  const second = await signIn({ cookies: { [code.cookie.session]: first.word }, back: "/signed-in" });
  assert.notEqual(second.word, first.word);
  assert.equal(await count(), 1);
  assert.ok(service.asked.left.includes(first.session.id));
  // Somebody who is signed in does not have to do it again.
  next.request({ cookies: { [code.cookie.session]: second.word } });
  const again = await code.signin(at("/auth/signin?return=/fleet"));
  assert.equal(again.headers.get("location"), `${site}/fleet`);
});

test("Being there keeps the session, asking alone does not", { skip }, async () => {
  const { word } = await signIn();
  const ago = (minutes) =>
    database.query(
      "UPDATE web.session SET created_at = now() - interval '5 hours', last_seen_at = now() - $1 * interval '1 minute'",
      [minutes],
    );
  const request = () => next.request({ cookies: { [code.cookie.session]: word } });
  await ago(58);
  request();
  const asked = await (await code.stillHere.GET()).json();
  assert.ok(asked.left < 2 * minute + 1000 && asked.left > minute && !asked.final);
  request();
  assert.equal((await code.stillHere.POST(at("/auth/still-here", { origin: "null" }))).status, 403);
  request();
  const kept = await (await code.stillHere.POST(at("/auth/still-here", { origin: site }))).json();
  assert.ok(kept.left > 59 * minute);
  assert.equal(kept.who, asked.who);
  assert.ok(!JSON.stringify(kept).includes("khalid"));
});

test("Old sessions are removed, and with a new key people just sign in again", { skip }, async () => {
  const { word } = await signIn();
  const other = await signIn({ subject: "noor" });
  await database.query(
    "UPDATE web.session SET created_at = now() - interval '3 hours', last_seen_at = now() - interval '2 hours' WHERE subject = 'noor'",
  );
  const sessions = new code.Sessions(database, { renew: code.renew, leave: code.leave });
  assert.equal(await sessions.sweep(), 1);
  assert.ok(service.asked.left.includes(other.session.id));
  process.env.SESSION_ENCRYPTION_KEY = "cd".repeat(32);
  assert.equal(await sessions.open(word), null);
  process.env.SESSION_ENCRYPTION_KEY = "ab".repeat(32);
});

/** A backend that remembers what it was asked, and answers what the test wants. */
async function backend() {
  const asked = [];
  let answers = () => [200, {}, "{}"];
  const server = http.createServer(async (request, response) => {
    const pieces = [];
    for await (const piece of request) pieces.push(piece);
    asked.push({
      way: `${request.method} ${request.url}`,
      headers: request.headers,
      body: Buffer.concat(pieces),
    });
    const [status, headers, body] = await answers(asked.at(-1));
    response.writeHead(status, headers).end(body);
  });
  await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
  process.env.BACKEND_BASE_URL = `http://127.0.0.1:${server.address().port}`;
  return {
    asked,
    answer: (work) => (answers = work),
    stop: () => (server.closeAllConnections(), new Promise((done) => server.close(done))),
  };
}
const file = "0a000079-0000-7000-8000-000000000001";
const sent = (content, headers = {}) =>
  new Request(`${site}/files`, {
    method: "POST",
    headers: { "x-file-name": "Report%20%C3%A4.pdf", "content-length": `${content.length}`, ...headers },
    body: content,
  });

test("A photo goes to the backend as it is, with the pass of the person", { skip }, async () => {
  const behind = await backend();
  try {
    const { word } = await signIn();
    behind.answer(() => [201, { "content-type": "application/json" }, '{"id":"x"}']);
    const photo = Buffer.alloc(3_000_000, 7);
    next.request({ cookies: { [code.cookie.session]: word } });
    const answer = await code.bring(
      sent(photo, { "x-organisation": "org-1", authorization: "Bearer stolen" }),
    );
    assert.deepEqual([answer.status, await answer.json()], [201, { id: "x" }]);
    const [{ way, headers, body }] = behind.asked;
    assert.equal(way, "POST /api/v3/files");
    assert.ok(body.equals(photo));
    assert.equal(
      headers["content-length"],
      "3000000",
      "the backend refuses what does not say how long it is",
    );
    assert.equal(headers["transfer-encoding"], undefined);
    assert.equal(headers["x-file-name"], "Report%20%C3%A4.pdf");
    assert.equal(headers["x-organisation"], "org-1");
    assert.match(headers.authorization, /^Bearer access-khalid-/);

    behind.answer(() => [
      422,
      { "content-type": "application/problem+json" },
      '{"code":"FILE_TYPE_NOT_ALLOWED"}',
    ]);
    const no = await code.bring(sent(Buffer.from("MZ")));
    assert.deepEqual([no.status, (await no.json()).code], [422, "FILE_TYPE_NOT_ALLOWED"]);

    // Three at a time for one person. The fourth waits, and afterwards there is room again.
    let go;
    const held = new Promise((done) => (go = done));
    behind.answer(async () => (await held, [201, {}, "{}"]));
    const three = [1, 2, 3].map(() => code.bring(sent(Buffer.from("a,b"))));
    await new Promise((soon) => setTimeout(soon, 200));
    const fourth = await code.bring(sent(Buffer.from("a,b")));
    assert.deepEqual([fourth.status, fourth.headers.get("retry-after")], [429, "5"]);
    go();
    assert.deepEqual(
      (await Promise.all(three)).map((a) => a.status),
      [201, 201, 201],
    );
    assert.equal((await code.bring(sent(Buffer.from("a,b")))).status, 201);

    next.request();
    const stranger = await code.bring(sent(photo));
    assert.deepEqual([stranger.status, (await stranger.json()).code], [401, "SIGN_IN_REQUIRED"]);
  } finally {
    await behind.stop();
  }
  // The backend is gone: a sentence, and nothing that tells where it is.
  const { word } = await signIn();
  next.request({ cookies: { [code.cookie.session]: word } });
  const gone = await code.bring(sent(Buffer.from("a,b")));
  assert.equal(gone.status, 502);
  assert.doesNotMatch(await gone.text(), /127\.0\.0\.1/);
});

test("A report is passed on with its name, and nobody keeps a copy", { skip }, async () => {
  const behind = await backend();
  try {
    const { word } = await signIn();
    const open = (id, { query = "", headers = {}, cookies = { [code.cookie.session]: word } } = {}) => {
      next.request({ cookies });
      return code.open(new Request(`${site}/files/${id}${query}`, { headers }), {
        params: Promise.resolve({ id }),
      });
    };
    const about = {
      "content-type": "application/pdf",
      "content-disposition": "attachment; filename*=UTF-8''Report.pdf",
      "set-cookie": "a=b",
      server: "secret",
    };
    behind.answer(() => [200, about, "%PDF"]);
    const answer = await open(file, {
      cookies: { [code.cookie.session]: word, [code.cookie.organisation]: "org-2" },
    });
    assert.equal(await answer.text(), "%PDF");
    assert.deepEqual(Object.fromEntries(answer.headers), {
      "cache-control": "no-store",
      "content-type": about["content-type"],
      "content-disposition": about["content-disposition"],
      ...(answer.headers.has("content-length") ? { "content-length": "4" } : {}),
    });
    assert.equal(behind.asked[0].way, `GET /api/v3/files/${file}/content`);
    assert.equal(behind.asked[0].headers["x-organisation"], "org-2");
    await open(file, { query: "?size=small" });
    assert.equal(behind.asked[1].way, `GET /api/v3/files/${file}/content?size=SMALL`);

    behind.answer(() => [
      409,
      { "content-type": "application/problem+json" },
      '{"code":"FILE_NOT_CHECKED_YET","detail":"x"}',
    ]);
    const page = await open(file, { headers: { "sec-fetch-dest": "document" } });
    assert.equal(page.status, 409);
    assert.match(await page.text(), /^<!doctype html>.*still being checked/s);
    assert.equal((await (await open(file)).json()).code, "FILE_NOT_CHECKED_YET");

    const before = behind.asked.length;
    for (const odd of ["../../me", "1", `${file}/../../me`]) assert.equal((await open(odd)).status, 404);
    // In a window, a stranger signs in first and comes back. A picture just stays empty.
    const window = await open(file, { cookies: {}, headers: { "sec-fetch-dest": "document" } });
    assert.equal(window.headers.get("location"), `${site}/sign-in?return=%2Ffiles%2F${file}`);
    assert.equal((await open(file, { cookies: {}, headers: { "sec-fetch-dest": "image" } })).status, 401);
    assert.equal(behind.asked.length, before);
  } finally {
    await behind.stop();
  }
});

test("What happens to a drone comes through piece by piece, and ends with the page", { skip }, async () => {
  const drone = "0a000037-0000-7000-8000-000000000001";
  const organisation = "0a000001-0000-7000-8000-000000000001";
  let line;
  let gone;
  const asked = [];
  const server = http.createServer((request, response) => {
    asked.push(request);
    if (request.url.includes("000000000009"))
      return response
        .writeHead(404, { "content-type": "application/problem+json" })
        .end('{"code":"NOT_FOUND"}');
    line = response;
    gone = new Promise((done) => response.on("close", done));
    response.writeHead(200, { "content-type": "text/event-stream", "set-cookie": "a=b" });
    response.write("event:flight\ndata:{}\n\n");
  });
  await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
  process.env.BACKEND_BASE_URL = `http://127.0.0.1:${server.address().port}`;
  try {
    const { word } = await signIn();
    const leave = new AbortController();
    const follow = (id, { whose = organisation, cookies = { [code.cookie.session]: word }, signal } = {}) => {
      next.request({ cookies });
      return code.follow(new Request(`${site}/drones/${id}/live?organisation=${whose}`, { signal }), {
        params: Promise.resolve({ id }),
      });
    };
    const answer = await follow(drone, { signal: leave.signal });
    assert.match(answer.headers.get("content-type"), /^text\/event-stream/);
    assert.match(answer.headers.get("cache-control"), /no-transform/, "nobody collects the pieces");
    assert.equal(answer.headers.get("set-cookie"), null);
    assert.equal(asked[0].url, `/api/v3/drones/${drone}/live`);
    assert.equal(asked[0].headers["x-organisation"], organisation);
    assert.match(asked[0].headers.authorization, /^Bearer access-khalid-/);
    const reader = answer.body.getReader();
    const piece = async () => Buffer.from((await reader.read()).value).toString();
    assert.equal(await piece(), "event:flight\ndata:{}\n\n");
    line.write("event:changed\ndata:{}\n\n");
    assert.equal(await piece(), "event:changed\ndata:{}\n\n", "at once, and not when there is more");
    leave.abort();
    await gone;

    assert.equal((await follow(drone.replace(/1$/, "9"))).status, 404);
    const before = asked.length;
    assert.equal((await follow(drone, { cookies: {} })).status, 401);
    assert.equal((await follow("..%2Fme")).status, 404);
    assert.equal((await follow(drone, { whose: "1&x=2" })).status, 404);
    assert.equal(asked.length, before);
  } finally {
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  }
});

test("An order goes to the drone as the pilot gave it", { skip }, async () => {
  const drone = "0a000037-0000-7000-8000-000000000001";
  const organisation = "0a000001-0000-7000-8000-000000000001";
  const behind = await backend();
  try {
    const { word } = await signIn();
    const fly = (body, cookies = { [code.cookie.session]: word }) => {
      next.request({ cookies });
      return code.fly(
        new Request(`${site}/drones/${drone}/flight/orders`, { method: "POST", body: JSON.stringify(body) }),
        { params: Promise.resolve({ id: drone }) },
      );
    };
    behind.answer(() => [200, { "content-type": "application/json" }, '{"flightId":"f1"}']);
    const answer = await fly({ organisation, order: "STEER", forward: 1 });
    assert.deepEqual([answer.status, await answer.json()], [200, { ok: true, value: { flightId: "f1" } }]);
    assert.equal(behind.asked[0].way, `POST /api/v3/drones/${drone}/flight/orders`);
    assert.deepEqual(JSON.parse(behind.asked[0].body), { order: "STEER", forward: 1 });
    assert.equal(behind.asked[0].headers["x-organisation"], organisation);
    behind.answer(() => [
      409,
      { "content-type": "application/problem+json" },
      '{"code":"DRONE_CANNOT","detail":"The drone is landing."}',
    ]);
    const no = await fly({ organisation, order: "STEER" });
    assert.equal(no.status, 422);
    assert.deepEqual((await no.json()).mistakes, [{ code: "DRONE_CANNOT", detail: "The drone is landing." }]);
    assert.equal((await fly({ organisation: "x", order: "LAND" })).status, 422);
    assert.equal((await fly({ organisation, order: "LAND" }, {})).status, 401);
    assert.equal(behind.asked.length, 2);
  } finally {
    await behind.stop();
  }
});

test("The search asks in the organisation of the page, and only for a few", { skip }, async () => {
  const organisation = "0a000001-0000-7000-8000-000000000001";
  const behind = await backend();
  try {
    const { word } = await signIn();
    const find = (query, cookies = { [code.cookie.session]: word }) => {
      next.request({ cookies: { ...cookies, [code.cookie.organisation]: "another window" } });
      return code.find(new Request(`${site}/find?${new URLSearchParams(query)}`));
    };
    const json = { "content-type": "application/json" };
    behind.answer(() => [200, json, '{"items":[{"code":"X-1"}],"next":null}']);
    const answer = await find({ words: " ax-1&limit=900 ", organisation });
    assert.deepEqual(await answer.json(), { parts: [{ code: "X-1" }], drones: [{ code: "X-1" }] });
    assert.deepEqual(behind.asked.map((a) => a.way).sort(), [
      "GET /api/v3/drones?search=ax-1%26limit%3D900&limit=6",
      "GET /api/v3/parts?search=ax-1%26limit%3D900&limit=6",
    ]);
    for (const asked of behind.asked) assert.equal(asked.headers["x-organisation"], organisation);
    assert.equal((await find({ words: "  ", organisation })).status, 404);
    assert.equal((await find({ words: "ax", organisation: "1" })).status, 404);
    assert.equal((await find({ words: "ax", organisation }, {})).status, 401);
    assert.equal(behind.asked.length, 2);
  } finally {
    await behind.stop();
  }
});

test("Tables and passports are asked for with exactly what the address says", { skip }, async () => {
  const part = "0a000037-0000-7000-8000-000000000001";
  const behind = await backend();
  try {
    const { word } = await signIn();
    const cookies = { [code.cookie.session]: word };
    const passport = (id, form) => {
      next.request({ cookies });
      return code.passport(new Request(`${site}/parts/${id}/passport/file?form=${form}`), {
        params: Promise.resolve({ id }),
      });
    };
    const tests = (year) => {
      next.request({ cookies });
      return code.tests(new Request(`${site}/reports/tests.csv?year=${year}`));
    };
    behind.answer(() => [200, { "content-type": "application/ld+json" }, "{}"]);
    const file = await passport(part, "JSON_LD");
    assert.equal(file.headers.get("content-type"), "application/ld+json");
    await tests("2026");
    assert.deepEqual(
      behind.asked.map((a) => a.way),
      [
        `GET /api/v3/parts/${part}/passport/file?form=JSON_LD`,
        "GET /api/v3/evidence?from=2026-01-01&until=2026-12-31",
      ],
    );
    assert.equal((await passport(part, "PDF&x=1")).status, 404);
    assert.equal((await passport("../me", "AAS")).status, 404);
    assert.equal((await tests("2026-01")).status, 404);
    assert.equal(behind.asked.length, 2);
  } finally {
    await behind.stop();
  }
});
