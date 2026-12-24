import assert from "node:assert/strict";
import http from "node:http";
import { after, before, test } from "node:test";
import { load } from "./load.mjs";

const { aeris, ApiError, need, result, version } = load("api/client.ts");
let server, base, last;
const answers = {
  "GET /api/v3/me": [200, { id: "1", name: "Noor" }],
  "GET /api/v3/parts/7": [
    404,
    { status: 404, code: "NOT_FOUND", title: "Not found", detail: "…", requestId: "7F3A-91" },
  ],
  "GET /api/v3/parts/8": [500, "<html>proxy</html>"],
  "GET /api/v3/parts/9": [429, { status: 429, code: "TOO_MANY_REQUESTS", title: "", requestId: "d" }],
  "POST /api/v3/parts/7/evidence": [
    422,
    {
      ...{ status: 422, code: "OUT_OF_RANGE", field: "values[0].value", title: "", requestId: "a" },
      detail: "A new battery of this model holds 41 Ah.",
    },
  ],
  "POST /api/v3/parts/8/evidence": [
    422,
    {
      ...{ status: 422, code: "MISSING_VALUE", title: "", detail: "Two values are missing.", requestId: "b" },
      problems: ["CUTOFF_VOLTAGE", "DISCHARGE_CURRENT"].map((field) => ({
        ...{ field, code: "MISSING_VALUE", detail: `${field} is missing.` },
      })),
    },
  ],
  "POST /api/v3/parts/9/evidence": [
    400,
    { status: 400, code: "BAD_REQUEST", title: "", detail: "Unexpected character.", requestId: "c" },
  ],
  "DELETE /api/v3/invitations/1": [204, undefined],
};
before(async () => {
  server = http.createServer(async (request, response) => {
    let body = "";
    for await (const part of request) body += part;
    last = { headers: request.headers, url: request.url, body };
    if (request.url.endsWith("/slow")) return;
    const [status, answer] = answers[`${request.method} ${request.url.split("?")[0]}`] ?? [
      404,
      { code: "NOT_FOUND" },
    ];
    response.writeHead(status, {
      "content-type":
        typeof answer === "string"
          ? "text/html"
          : status >= 400
            ? "application/problem+json"
            : "application/json",
    });
    response.end(
      answer === undefined ? undefined : typeof answer === "string" ? answer : JSON.stringify(answer),
    );
  });
  await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.closeAllConnections();
  server.close();
});
const api = (more) => aeris(base, { token: "secret", organisation: "org-1" }, more);

test("every call carries the token and the organisation", async () => {
  const me = await need(api().GET("/me"));
  assert.equal(me.name, "Noor");
  assert.equal(last.headers.authorization, "Bearer secret");
  assert.equal(last.headers["x-organisation"], "org-1");
});
test("a list goes out in one word, because the backend refuses the same word twice", async () => {
  const query = { limit: 100, kind: ["CAPACITY_TEST", "INSPECTION"] };
  await api().GET("/parts/{partId}/evidence", { params: { path: { partId: "7" }, query } });
  assert.equal(last.url, "/api/v3/parts/7/evidence?limit=100&kind=CAPACITY_TEST,INSPECTION");
});
test("a public call carries neither", async () => {
  await aeris(base, {}).GET("/public/passports/{token}", { params: { path: { token: "x" } } });
  assert.equal(last.headers.authorization, undefined);
  assert.equal(last.headers["x-organisation"], undefined);
});
test("a page gets the data or an error with its number", async () => {
  await assert.rejects(need(api().GET("/parts/{partId}", { params: { path: { partId: "7" } } })), (error) => {
    assert.ok(error instanceof ApiError);
    assert.deepEqual([error.status, error.code, error.requestId], [404, "NOT_FOUND", "7F3A-91"]);
    return true;
  });
});
test("whoever asked too much gets no number, wherever the answer was missing", async () => {
  await assert.rejects(need(api().GET("/parts/{partId}", { params: { path: { partId: "9" } } })), {
    status: 429,
    digest: "TOO_MANY_REQUESTS",
  });
});
test("a request with a body says its length in advance, and hands over no stream", async () => {
  let given;
  const watching = (url, init) => ((given = [url, init]), fetch(url, init));
  await result(
    api({ fetch: watching }).POST("/fleets", {
      params: { header: { "Idempotency-Key": "a-key-of-this-form" } },
      body: { code: "NORTH", name: "Nördliche Farm" },
    }),
  );
  assert.equal(last.body, '{"code":"NORTH","name":"Nördliche Farm"}');
  assert.equal(last.headers["content-length"], String(Buffer.byteLength(last.body)));
  assert.equal(last.headers["transfer-encoding"], undefined);
  // Next.js would pass a Request or a stream on without its length, so neither may arrive there.
  assert.equal(typeof given[0], "string");
  assert.ok(given[1].body instanceof ArrayBuffer);
});
const save = (partId) =>
  result(
    api().POST("/parts/{partId}/evidence", {
      params: { path: { partId }, header: { "Idempotency-Key": "a-key-of-this-form" } },
      body: {
        kind: "CAPACITY_TEST",
        place: "ON_BENCH",
        observedAt: "2026-12-22T09:00:00Z",
        sourceId: "1",
        values: [],
      },
    }),
  );
test("a form gets the reason, the field and the sentence of the backend", async () => {
  const [code, field] = ["OUT_OF_RANGE", "values[0].value"];
  const detail = "A new battery of this model holds 41 Ah.";
  assert.deepEqual(await save("7"), { ok: false, code, field, mistakes: [{ field, code, detail }] });
  assert.equal(last.headers["idempotency-key"], "a-key-of-this-form");
  assert.equal(JSON.parse(last.body).kind, "CAPACITY_TEST");
});
test("several mistakes come one by one, and a sentence about a broken request stays away", async () => {
  const { mistakes } = await save("8");
  assert.deepEqual(
    mistakes.map((m) => m.field),
    ["CUTOFF_VOLTAGE", "DISCHARGE_CURRENT"],
  );
  assert.deepEqual(await save("9"), { ok: false, code: "BAD_REQUEST" });
});
test("an answer that is no JSON, no answer at all, and an empty answer", async () => {
  assert.deepEqual(await result(api().GET("/parts/{partId}", { params: { path: { partId: "8" } } })), {
    ok: false,
    code: "UNEXPECTED",
  });
  assert.deepEqual(
    await result(api({ seconds: 0.2 }).GET("/parts/{partId}", { params: { path: { partId: "slow" } } })),
    { ok: false, code: "UNEXPECTED" },
  );
  assert.equal(
    (await result(api().DELETE("/invitations/{invitationId}", { params: { path: { invitationId: "1" } } })))
      .ok,
    true,
  );
});
test("versions are written the way If-Match wants them", () => assert.equal(version(7), '"7"'));
