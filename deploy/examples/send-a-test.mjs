// An example for whoever connects a battery tester: sends the result of one test to AERIS.
// Try it:  node deploy/examples/send-a-test.mjs BAT-0142 34.1
// docs/devices.md says where the four settings come from.
import { randomUUID } from "node:crypto";

const setting = (name) => process.env[name] ?? stop(`Set ${name} first, see docs/devices.md.`);
const stop = (text) => {
  console.error(text);
  process.exit(1);
};
const [battery, capacity] = process.argv.slice(2);
if (!battery || !(Number(capacity) > 0)) stop("Say which battery and how many ampere-hours, for example:  BAT-0142 34.1");
const [signIn, backend, account, secret] = ["AERIS_SIGN_IN", "AERIS_BACKEND", "AERIS_DEVICE", "AERIS_DEVICE_SECRET"].map(setting);

// 1. The account gets a pass. It is good for five minutes, so a program that runs all day asks for a new one each time.
const pass = await fetch(`${signIn}/realms/aeris/protocol/openid-connect/token`, {
  method: "POST",
  headers: { authorization: `Basic ${Buffer.from(`${account}:${secret}`).toString("base64")}` },
  body: new URLSearchParams({ grant_type: "client_credentials" }),
});
if (!pass.ok) stop(`The sign-in service does not know this account, or the secret is wrong (${pass.status}).`);
const { access_token: token } = await pass.json();

// 2. The test. "externalKey" is the number of the test inside the tester: the same one never counts twice.
const number = randomUUID();
const send = () =>
  fetch(`${backend}/api/v3/parts/${encodeURIComponent(battery)}/evidence`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "idempotency-key": number },
    body: JSON.stringify({
      kind: "CAPACITY_TEST",
      place: "ON_BENCH",
      observedAt: new Date().toISOString(),
      sourceId: account.replace("device-", ""),
      protocol: { code: "CAP-TEST", version: "0.1" },
      externalKey: `example-${number}`,
      values: [
        { property: "DISCHARGE_CAPACITY", value: Number(capacity), unit: "Ah", uncertainty: 0.4 },
        { property: "DISCHARGE_ENERGY", value: Math.round(Number(capacity) * 51.8), unit: "Wh" },
        { property: "DISCHARGE_CURRENT", value: 8.2, unit: "A" },
        { property: "CUTOFF_VOLTAGE", value: 42, unit: "V" },
        { property: "TEMPERATURE_START", value: 22, unit: "degC" },
        { property: "TEMPERATURE_MAX", value: 31, unit: "degC" },
      ],
      note: "Sent by the example program",
    }),
  });

// 3. When the line breaks, send the same again with the same key. AERIS stores it once.
let answer;
for (let i = 0; !answer && i < 5; i++) {
  answer = await send().catch(() => undefined);
  if (!answer) await new Promise((next) => setTimeout(next, 2000));
}
if (!answer) stop("AERIS cannot be reached. Keep the result and send it later.");
const said = await answer.json();
if (answer.ok) console.log(`Stored: ${capacity} Ah for ${battery}. ${said.evidence.warnings.length ? `Look at it: ${said.evidence.warnings.join(", ")}` : ""}`.trim());
else stop(`Refused: ${said.detail}\n${(said.problems ?? []).map((p) => `  ${p.field}: ${p.detail}`).join("\n")}`);
