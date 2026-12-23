// The administration of the sign-in service. "aeris start" brings its settings in line with the files of the version
// that runs, because Keycloak reads realm.json only once, when it is new. Works only from this computer.
import { createHash } from "node:crypto";

const keyKind = "org.keycloak.keys.KeyProvider";
/** Here the service remembers which settings it has. */
const mark = "aeris.settings";

/** Asks the administration: `await admin("GET", "/realms/aeris")`. */
export async function administration(aeris, password = aeris.own.secret("sign-in-admin")) {
  const ask = () =>
    fetch(`${aeris.signIn}/realms/master/protocol/openid-connect/token`, {
      method: "POST",
      body: new URLSearchParams({ grant_type: "password", client_id: "admin-cli", username: "aeris-admin", password }),
      signal: AbortSignal.timeout(15_000),
    });
  let signIn = await ask();
  // After the database started again, the first questions still meet the old connections.
  for (let i = 0; signIn.status >= 500 && i < 10; i++) {
    await new Promise((next) => setTimeout(next, 1000));
    signIn = await ask();
  }
  if (!signIn.ok) throw new Error(`The administrator of the sign-in service could not sign in (${signIn.status})`);
  const { access_token: token } = await signIn.json();
  return async (method, path, body) => {
    const answer = await fetch(`${aeris.signIn}/admin${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const text = await answer.text();
    if (!answer.ok) throw new Error(`${method} ${path} answered ${answer.status} ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : null;
  };
}

/** The settings of one realm, without the parts that have their own address. */
const plain = ({ clients, users, components, requiredActions, ...rest }) => rest;

async function matchRealm(admin, wanted) {
  const at = `/realms/${wanted.realm}`;
  await admin("PUT", at, plain(wanted));
  for (const client of wanted.clients ?? []) {
    const [now] = await admin("GET", `${at}/clients?clientId=${client.clientId}`);
    if (now) await admin("PUT", `${at}/clients/${now.id}`, { ...now, ...client, attributes: { ...now.attributes, ...client.attributes }, protocolMappers: now.protocolMappers });
    else await admin("POST", `${at}/clients`, client);
  }
  for (const { config, ...action } of wanted.requiredActions ?? []) {
    await admin("PUT", `${at}/authentication/required-actions/${action.alias}`, action);
    if (config) await admin("PUT", `${at}/authentication/required-actions/${action.alias}/config`, { config });
  }
  const keys = await admin("GET", `${at}/components?type=${keyKind}`);
  for (const key of wanted.components?.[keyKind] ?? [])
    if (!keys.some((k) => k.providerId === key.providerId)) await admin("POST", `${at}/components`, { ...key, providerType: keyKind });
  return keys;
}

/**
 * Gives the sign-in service the settings of `wanted` (realm.json) and `office` (administration.json). People, their
 * passwords and their sessions stay. Does nothing when the service has them already.
 */
export async function matchSettings(aeris, wanted, office) {
  const print = createHash("sha256").update(JSON.stringify([{ ...wanted, users: undefined }, office])).digest("hex");
  let admin = await administration(aeris);
  const now = await admin("GET", `/realms/${wanted.realm}`);
  if (now.attributes?.[mark] === print) return false;
  await matchRealm(admin, wanted);
  if (office) {
    const [me] = await admin("GET", "/realms/master/users?username=aeris-admin&exact=true");
    if (me?.attributes?.is_temporary_admin) await admin("PUT", `/realms/master/users/${me.id}`, { ...me, attributes: {} });
    const keys = await matchRealm(admin, office);
    // From here on, tokens carry the new signature. The old keys would only be a weaker way in.
    admin = await administration(aeris);
    for (const key of keys.filter((k) => /^rsa/.test(k.providerId))) await admin("DELETE", `/realms/master/components/${key.id}`);
  }
  const fresh = await admin("GET", `/realms/${wanted.realm}`);
  await admin("PUT", `/realms/${wanted.realm}`, { attributes: { ...fresh.attributes, [mark]: print } });
  return true;
}

/** One person of the sign-in service, by name or e-mail. */
async function find(admin, name) {
  for (const by of ["username", "email"]) {
    const [found] = await admin("GET", `/realms/aeris/users?${by}=${encodeURIComponent(name)}&exact=true`);
    if (found) return found;
  }
}
/**
 * Gives a person who forgot the password a new one, for one time. Every open session ends. `phone` also removes the
 * second step, for somebody who lost the phone. Returns the person, or nothing when there is none with this name.
 */
export async function helpIn(aeris, name, { password, phone = false }) {
  const admin = await administration(aeris);
  const person = await find(admin, name);
  if (!person) return;
  const at = `/realms/aeris/users/${person.id}`;
  await admin("PUT", `${at}/reset-password`, { type: "password", value: password, temporary: true });
  if (phone) for (const c of await admin("GET", `${at}/credentials`)) if (c.type === "otp") await admin("DELETE", `${at}/credentials/${c.id}`);
  await admin("POST", `${at}/logout`);
  return person;
}
/** Gives the administrator another password. */
export async function changeAdministrator(aeris, next) {
  const admin = await administration(aeris);
  const [me] = await admin("GET", "/realms/master/users?username=aeris-admin&exact=true");
  await admin("PUT", `/realms/master/users/${me.id}/reset-password`, { type: "password", value: next, temporary: false });
}
