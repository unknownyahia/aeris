// Tries to get past the sign-in service, the way an attacker would. Used by "aeris start --check".
import { createHmac, randomBytes } from "node:crypto";
import { entrance, formOf } from "./entrance.mjs";
import { visitor } from "./visitor.mjs";

/** The number that an app on a phone shows now, or some steps of 30 seconds later (RFC 6238). */
function number(secret, steps = 0) {
  const step = Buffer.alloc(8);
  step.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + steps));
  const seal = createHmac("sha1", secret).update(step).digest();
  return String((seal.readUInt32BE(seal[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
const read = (token, part) => JSON.parse(Buffer.from(token.split(".")[part], "base64url"));

/** Gives back what went wrong, one line each. An empty list means that nothing got through. */
export async function signInCheck(aeris) {
  const wrong = [];
  const must = (what, fine) => fine || wrong.push(what);
  const { realm, back, verifier, door, token, enter, finish, register, codeOf } = entrance(aeris);

  // 1. Doors that must not open.
  for (const [what, change] of Object.entries({
    "without a proof key": { code_challenge: null, code_challenge_method: null },
    "with a proof key that everybody can read": { code_challenge: verifier, code_challenge_method: "plain" },
    "with tokens in the address": { response_type: "token" },
    "with the identity in the address": { response_type: "id_token" },
    "with half of it in the address": { response_type: "code id_token" },
    "for another website": { redirect_uri: "https://evil.example/auth/callback" },
    "for another page of ours": { redirect_uri: `${back}/more` },
    "for a program nobody knows": { client_id: "somebody" },
  })) {
    const page = await visitor().go(door(change));
    must(`The door opened ${what}`, !page.text.includes("kc-form-login") && !(page.to ?? "").includes("evil.example"));
  }
  for (const [what, path, body] of [
    ["The second website of Keycloak is there", "/account"],
    ["A stranger could register a program", "/clients-registrations/openid-connect", '{"redirect_uris":["https://evil.example"]}'],
  ]) {
    const { status } = await fetch(realm + path, { method: body ? "POST" : "GET", body, headers: { "content-type": "application/json" }, redirect: "manual" });
    must(`${what} (${status})`, status >= 400);
  }

  // 2. New accounts: which passwords are accepted. Every try uses an own account, so no waiting time hides the answer.
  const long = `${randomBytes(24).toString("base64url")} and four Words äöü`.padEnd(64, "x");
  for (const [what, password] of [["with 11 letters", "a4!kdj39sKx"], ["that was stolen elsewhere", "qwertyuiop123"], ["made of our own words", "aeris-battery-2027"]])
    must(`A password ${what} was accepted`, !(await register(password)));
  must("The own name was accepted as a password", !(await register("check-own-name", "check-own-name")));
  for (const [what, change] of [["Capital letters in the password do not matter", (w) => w.toLowerCase()], ["Half of the password is enough", (w) => w.slice(0, 40)]]) {
    const name = await register(long);
    must("A good password with 64 characters was refused", name);
    must(what, !(await enter(name, change(long))).code);
    must("The right password does not work", (await enter(name, long)).code);
  }
  const unlucky = await register(long);
  for (let i = 0; i < 11; i++) await enter(unlucky, `wrong ${i}`);
  must("After many wrong passwords the next try does not have to wait", !(await enter(unlucky, long)).code);

  // 3. The second step.
  const careful = await register(long);
  const { browser } = await enter(careful, long);
  const setup = await browser.open(door({ kc_action: "CONFIGURE_TOTP" }));
  const secret = setup.text.match(/name="totpSecret" value="([^"]+)"/)?.[1];
  must("The second step cannot be set up", secret);
  if (secret) {
    const first = number(secret);
    const saved = await browser.go(formOf(setup, "kc-totp-settings-form"), { form: { totp: first, totpSecret: secret, userLabel: "Phone" } });
    must("The second step cannot be saved", (saved.to ?? "").includes("kc_action_status=success"));
    const second = async (otp) => {
      const { code, browser: own, page } = await enter(careful, long);
      must("The password alone still opens the account", !code);
      return codeOf(await own.go(formOf(page, "kc-otp-login-form"), { form: { otp } }));
    };
    const next = number(secret, 1);
    must("The number from the phone does not work", await second(next));
    must("The same number works twice", !(await second(next)));
  }

  // 4. Codes and tokens.
  const [person] = aeris.own.people();
  if (person) {
    const first = (await enter(person.username, person.password)).code;
    must("A code works without the secret of the website", (await token({ grant_type: "authorization_code", code: first, redirect_uri: back, code_verifier: verifier }, "wrong")).status === 401);
    must("A code works with another proof key", (await finish((await enter(person.username, person.password)).code, { code_verifier: randomBytes(32).toString("base64url") })).status === 400);
    const code = (await enter(person.username, person.password)).code;
    const got = await finish(code);
    must("Signing in does not work", got.access_token && got.refresh_token && got.id_token);
    must("A code works twice", (await finish(code)).status === 400);
    must("After a code came twice, its tokens still work", (await token({ grant_type: "refresh_token", refresh_token: got.refresh_token })).status === 400);
    const next = await finish((await enter(person.username, person.password)).code);
    const renewed = await token({ grant_type: "refresh_token", refresh_token: next.refresh_token });
    must("Tokens cannot be renewed", renewed.status === 200);
    must("A refresh token works twice", (await token({ grant_type: "refresh_token", refresh_token: next.refresh_token })).status === 400);
    must("The password can be sent without the page", (await token({ grant_type: "password", username: person.username, password: person.password })).status >= 400);

    const access = renewed.access_token;
    const [head, claims] = [read(access, 0), read(access, 1)];
    must(`The signature is ${head.alg}`, head.alg === "ES256");
    must(`An access token lives ${claims.exp - claims.iat} seconds`, claims.exp - claims.iat <= 300);
    must(`The access token is for ${claims.aud}`, [claims.aud].flat().join() === "aeris-api");
    const backend = async (bearer) => (await fetch(`http://127.0.0.1:${aeris.ports.backend}/api/v3/me`, { headers: { authorization: `Bearer ${bearer}` } })).status;
    must("The backend does not accept a good token", (await backend(access)) === 200);
    const [a, b, c] = access.split(".");
    const none = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const more = Buffer.from(JSON.stringify({ ...claims, sub: aeris.own.people()[1].id })).toString("base64url");
    for (const [what, bearer] of [["the token for signing in", renewed.id_token ?? next.id_token], ["no signature", `${none}.${b}.`], ["another person inside", `${a}.${more}.${c}`]])
      must(`The backend accepted a token with ${what}`, (await backend(bearer)) === 401);
  }

  // 5. How passwords lie in the database.
  const kept = aeris.sql("SELECT DISTINCT credential_data::json ->> 'algorithm' FROM credential WHERE type = 'password'", { as: "postgres", database: "aeris_sign_in" });
  must(`Passwords are kept with ${kept.out.trim() || kept.err}`, kept.out.trim() === "argon2");
  return wrong;
}
