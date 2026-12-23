// A stand-in for the sign-in service. It speaks the same language as Keycloak: codes, tokens that work once, sign-out
// messages. `answers` lets a test make it slow, refuse or fail.
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import http from "node:http";

const key = generateKeyPairSync("ec", { namedCurve: "P-256" });
const jwk = { ...key.publicKey.export({ format: "jwk" }), kid: "one", use: "sig", alg: "ES256" };
const text = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const word = () => randomBytes(16).toString("hex");

export async function signInService({ client = "aeris-website", secret = "a secret for tests" } = {}) {
  const codes = new Map(); // code -> what the person agreed to
  const refreshing = new Map(); // refresh token -> session
  const asked = { renewals: 0, left: [], outside: [] };
  const answers = { renew: null, claims: {}, delay: 0 };
  let now = () => Date.now();

  const token = (claims, header = {}) => {
    const body = `${text({ alg: "ES256", kid: "one", typ: "JWT", ...header })}.${text(claims)}`;
    return `${body}.${sign("SHA256", Buffer.from(body), { key: key.privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
  };
  const seconds = () => Math.floor(now() / 1000);
  const tokensFor = (session) => {
    const refresh = word();
    refreshing.set(refresh, session);
    return {
      token_type: "Bearer",
      expires_in: 300,
      access_token: `access-${session.subject}-${word()}`,
      refresh_token: refresh,
    };
  };
  const idToken = (session, nonce, more = {}) =>
    token({
      iss: issuer,
      aud: client,
      sub: session.subject,
      sid: session.id,
      nonce,
      iat: seconds(),
      exp: seconds() + 300,
      ...more,
    });

  const server = http.createServer((request, answer) => {
    let body = "";
    request.on("data", (part) => (body += part));
    request.on("end", async () => {
      const say = (status, value) => {
        answer.writeHead(status, { "content-type": "application/json" });
        answer.end(value === undefined ? "" : JSON.stringify(value));
      };
      const { pathname } = new URL(request.url, issuer);
      if (!pathname.startsWith("/inside/")) asked.outside.push(pathname);
      const form = new URLSearchParams(body);
      if (pathname.endsWith("/.well-known/openid-configuration"))
        return say(200, {
          issuer,
          authorization_endpoint: `${issuer}/authorize`,
          token_endpoint: `${inside}/token`,
          jwks_uri: `${inside}/keys`,
          end_session_endpoint: `${issuer}/leave`,
          response_types_supported: ["code"],
          subject_types_supported: ["public"],
          id_token_signing_alg_values_supported: ["ES256"],
        });
      if (pathname.endsWith("/keys")) return say(200, { keys: [jwk] });
      if (pathname.endsWith("/leave")) {
        const session = refreshing.get(form.get("refresh_token"));
        if (session) asked.left.push(session.id);
        return say(204);
      }
      if (pathname.endsWith("/token")) {
        const sent = Buffer.from(
          (request.headers.authorization ?? "").replace("Basic ", ""),
          "base64",
        ).toString();
        const plain = sent.split(":").map((part) => decodeURIComponent(part.replaceAll("+", " ")));
        if (plain[0] !== client || plain[1] !== secret) return say(401, { error: "invalid_client" });
        if (answers.delay) await new Promise((next) => setTimeout(next, answers.delay));
        if (form.get("grant_type") === "authorization_code") {
          const agreed = codes.get(form.get("code"));
          codes.delete(form.get("code"));
          const proof = createHash("sha256")
            .update(form.get("code_verifier") ?? "")
            .digest("base64url");
          if (!agreed || agreed.challenge !== proof || agreed.to !== form.get("redirect_uri"))
            return say(400, { error: "invalid_grant" });
          return say(200, {
            ...tokensFor(agreed.session),
            id_token: idToken(agreed.session, agreed.nonce, answers.claims),
          });
        }
        asked.renewals++;
        if (answers.renew) return say(...answers.renew);
        const session = refreshing.get(form.get("refresh_token"));
        refreshing.delete(form.get("refresh_token")); // each one works once
        return session ? say(200, tokensFor(session)) : say(400, { error: "invalid_grant" });
      }
      say(404, {});
    });
  });
  await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
  const issuer = `http://127.0.0.1:${server.address().port}/realms/test`;
  // The same service, as the website reaches it without going through the outside world.
  const inside = `http://127.0.0.1:${server.address().port}/inside/test`;

  return {
    issuer,
    inside,
    client,
    secret,
    asked,
    answers,
    /** Moves the clock of the service. */
    clock: (next) => (now = next),
    /** The person types the right password on the page of the service. Gives back the address in the browser. */
    agree(address, subject = "khalid", session = { id: word(), subject }) {
      const wanted = new URL(address).searchParams;
      const code = word();
      codes.set(code, {
        session,
        nonce: wanted.get("nonce"),
        challenge: wanted.get("code_challenge"),
        to: wanted.get("redirect_uri"),
      });
      return {
        back: `${wanted.get("redirect_uri")}?${new URLSearchParams({ code, state: wanted.get("state"), iss: issuer })}`,
        session,
      };
    },
    /** The message that a person signed out elsewhere. */
    goodbye: (session, change = {}, header = {}) =>
      token(
        {
          iss: issuer,
          aud: client,
          sub: session.subject,
          sid: session.id,
          iat: seconds(),
          exp: seconds() + 120,
          jti: word(),
          events: { "http://schemas.openid.net/event/backchannel-logout": {} },
          ...change,
        },
        { typ: "logout+jwt", ...header },
      ),
    stop: () => new Promise((done) => server.close(done)),
  };
}
