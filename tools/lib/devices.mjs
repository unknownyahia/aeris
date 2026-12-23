// Accounts for devices: a battery tester, or a program beside it, that sends its results itself. Such an account can
// send tests in the name of this one device, and nothing else. It sees nothing.
import { randomBytes } from "node:crypto";
import { administration } from "./sign-in-admin.mjs";

/** All devices that can have an account, from all organisations. */
export function devices(aeris) {
  const question = `SELECT json_build_object('id', s.id, 'name', s.name, 'organisation', o.name, 'active', s.active, 'account', s.client_id)
      FROM evidence_source s JOIN organisation o ON o.id = s.organisation_id
     WHERE s.kind IN ('BENCH_TESTER', 'LOG_FILE', 'LIVE_LINK') ORDER BY o.name, s.name, s.id;`;
  return aeris.ask(question, { as: "postgres" }).map((line) => JSON.parse(line));
}

/** The devices with this name, or the one with this number in the list. */
export function called(list, name) {
  const plain = (text) => text.trim().toLowerCase();
  const same = list.filter((d) => plain(d.name) === plain(name));
  return same.length || !/^\d+$/.test(name) ? same : list.slice(name - 1, name);
}

const at = "/realms/aeris/clients";
const connect = (aeris, device, account) => aeris.ask(`UPDATE evidence_source SET client_id = ${account ? `'${account}'` : "NULL"} WHERE id = '${device.id}' RETURNING id;`, { as: "postgres" });

/** Gives a device an account, or a new secret when it has one already. The secret is shown once and stands nowhere else in AERIS. */
export async function giveAccount(aeris, device) {
  const admin = await administration(aeris);
  const [clientId, secret] = [`device-${device.id}`, randomBytes(32).toString("base64url")];
  const account = {
    clientId,
    secret,
    name: `${device.name}, ${device.organisation}`.slice(0, 255),
    protocol: "openid-connect",
    enabled: true,
    publicClient: false,
    clientAuthenticatorType: "client-secret",
    standardFlowEnabled: false,
    implicitFlowEnabled: false,
    directAccessGrantsEnabled: false,
    serviceAccountsEnabled: true,
    fullScopeAllowed: false,
    defaultClientScopes: ["basic"],
    optionalClientScopes: [],
    protocolMappers: [
      { name: "for the backend", protocol: "openid-connect", protocolMapper: "oidc-audience-mapper", config: { "included.custom.audience": "aeris-api", "access.token.claim": "true", "id.token.claim": "false" } },
    ],
  };
  const [now] = await admin("GET", `${at}?clientId=${clientId}`);
  if (now) await admin("PUT", `${at}/${now.id}`, { ...now, ...account, protocolMappers: now.protocolMappers });
  else await admin("POST", at, account);
  connect(aeris, device, clientId);
  return { clientId, secret };
}

/** From now on nothing comes from this device by itself. What it sent stays. */
export async function takeAccount(aeris, device) {
  connect(aeris, device, null);
  const admin = await administration(aeris);
  const [now] = await admin("GET", `${at}?clientId=device-${device.id}`);
  if (now) await admin("DELETE", `${at}/${now.id}`);
}
