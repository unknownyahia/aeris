// The way in, as the website goes it: name and password on the page of the sign-in service, a code back, tokens for it.
import { createHash, randomBytes } from "node:crypto";
import { visitor } from "./visitor.mjs";

/** The address of a form on a page. */
export const formOf = (page, id) =>
  (page.text.match(new RegExp(`<form[^>]*id="${id}"[^>]*action="([^"]+)"`)) ?? page.text.match(new RegExp(`<form[^>]*action="([^"]+)"[^>]*id="${id}"`)))?.[1].replaceAll("&amp;", "&");

export function entrance(aeris) {
  const realm = `${aeris.signIn}/realms/aeris`;
  const back = `${aeris.website}/auth/callback`;
  const verifier = randomBytes(32).toString("base64url");
  const proof = createHash("sha256").update(verifier).digest("base64url");
  const codeOf = (answer) => (answer.to?.startsWith(back) ? new URL(answer.to).searchParams.get("code") : undefined);
  /** The address of the sign-in page. `change` replaces parts of the question, and null leaves one out. */
  const door = (change = {}) => {
    const all = { client_id: "aeris-website", redirect_uri: back, response_type: "code", scope: "openid profile email", state: "s", nonce: "n", code_challenge: proof, code_challenge_method: "S256", ...change };
    return `${realm}/protocol/openid-connect/auth?${new URLSearchParams(Object.entries(all).filter(([, value]) => value !== null))}`;
  };
  const token = async (form, secret = aeris.own.secret("website-client")) => {
    const basic = Buffer.from(`aeris-website:${secret}`).toString("base64");
    const answer = await fetch(`${realm}/protocol/openid-connect/token`, { method: "POST", headers: { authorization: `Basic ${basic}` }, body: new URLSearchParams(form) });
    return { status: answer.status, ...(await answer.json().catch(() => ({}))) };
  };
  /** Types name and password at the door. Gives back the code, if there is one, and the page that comes next. */
  const enter = async (username, password) => {
    const browser = visitor();
    const answer = await browser.go(formOf(await browser.open(door()), "kc-form-login"), { form: { username, password, credentialId: "" } });
    return { code: codeOf(answer), browser, page: answer };
  };
  /** Makes an account, as a new person does. Gives back the name, or nothing when it was refused. */
  const register = async (password, name = `check-${randomBytes(4).toString("hex")}`) => {
    const browser = visitor();
    const page = await browser.open(door());
    const link = page.text.match(/href="([^"]*\/registration[^"]*)"/)[1].replaceAll("&amp;", "&");
    const form = formOf(await browser.open(new URL(link, page.url).href), "kc-register-form");
    const answer = await browser.go(form, { form: { username: name, email: `${name}@check.invalid`, firstName: "Check", lastName: "Only", password, "password-confirm": password } });
    return answer.to?.startsWith(back) ? name : undefined;
  };
  const finish = (code, change = {}) => token({ grant_type: "authorization_code", code, redirect_uri: back, code_verifier: verifier, ...change });
  return { realm, back, verifier, door, token, enter, finish, register, codeOf };
}

/** The backend, asked in the name of one person: `await api("GET", "/parts")`. */
export async function apiAs(aeris, person) {
  const way = entrance(aeris);
  const { code } = await way.enter(person.username, person.password);
  if (!code) throw new Error(`${person.username} could not sign in`);
  const { access_token: bearer, error } = await way.finish(code);
  if (!bearer) throw new Error(`The sign-in service gave no token: ${error}`);
  let organisation;
  /** A file goes as it is, `[name, bytes]`, and everything else as JSON. */
  const api = async (method, path, body, headers = {}) => {
    const file = Array.isArray(body);
    const answer = await fetch(`http://127.0.0.1:${aeris.ports.backend}/api/v3${path}`, {
      method,
      headers: {
        authorization: `Bearer ${bearer}`,
        ...(organisation ? { "x-organisation": organisation } : {}),
        ...(file ? { "content-type": "application/octet-stream", "x-file-name": encodeURIComponent(body[0]) } : {}),
        ...(body && !file ? { "content-type": "application/json", "idempotency-key": randomBytes(16).toString("hex") } : {}),
        ...headers,
      },
      body: file ? body[1] : body && JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    const bytes = Buffer.from(await answer.arrayBuffer());
    if (!answer.ok) throw new Error(`${method} ${path} answered ${answer.status}: ${bytes.toString().slice(0, 300)}`);
    if (!bytes.length) return null;
    return path.endsWith("/content") || path.includes("/content?") ? bytes : JSON.parse(bytes.toString());
  };
  organisation = (await api("GET", "/me")).memberships[0]?.organisation.id;
  return api;
}
