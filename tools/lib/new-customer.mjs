// The first day of a new customer: from an account to the first health of a battery. The demo has everything already, so
// only this way shows what somebody misses who has nothing. Every program and every test of ours began with 41 Ah and
// twelve drones; this customer has three small ones. Used by "aeris start --check".
import { randomBytes } from "node:crypto";
import { apiAs, entrance } from "./entrance.mjs";
import { visitor } from "./visitor.mjs";

export async function newCustomer(aeris) {
  const day = (days) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  const mark = randomBytes(3).toString("hex").toUpperCase();
  const password = `${randomBytes(18).toString("base64url")} kites`;
  const username = await entrance(aeris).register(password);
  if (!username) return "A new person could not make an account";
  const person = { username, password };
  const browser = visitor();
  const page = async (address) => (await browser.open(aeris.website + address)).text.replace(/<!-- -->/g, "");
  await browser.signIn(aeris.website, username, password);
  if (!(await page("/")).includes("Create an organisation")) return "Without an organisation, the first page should offer to make one";
  await (await apiAs(aeris, person))("POST", "/organisations", { name: `New customer ${mark}`, kind: "OPERATOR", country: "QA" });
  const api = await apiAs(aeris, person);
  if (!(await page("/")).includes("Six steps, and you see how much is left")) return "The first page does not say what to do";

  // Drones: the model first, then a list.
  const model = await api("POST", "/drone-models", { maker: "Check", name: "Small one", batteries: 1, motors: 0 });
  const drones = [1, 2, 3].map((n) => ({ code: `F-0${n}`, serialNumber: `${mark}-${n}` }));
  await api("POST", "/drones/many", { modelId: model.id, drones });
  const drone = (await api("GET", "/drones?search=F-01")).items[0];
  // A battery, whose maker says nothing but what stands on the plate.
  const source = (field, statedAs) => ({ field, statedAs, document: "Type plate", readOn: day(0) });
  const battery = { ratedCapacityAh: 5, nominalVoltageV: 22.2, euBatteryClass: "UNKNOWN", sources: [source("ratedCapacityAh", "5000 mAh"), source("nominalVoltageV", "22.2 V")] };
  const type = await api("POST", "/part-types", { code: `TB-${mark}`, name: "Small battery", category: "BATTERY", maker: "Check", battery });
  const part = await api("POST", "/parts", { typeId: type.id, identifiers: [{ scheme: "MAKER_SERIAL", value: `B-${mark}` }] });
  await api("PUT", `/drones/${drone.id}/slots/BATTERY_1`, { partId: part.id }, { "if-match": '"1"' });
  // The tester and the protocol. Before an expert signs it, a test is kept and does not count.
  const bench = await api("POST", "/sources", { kind: "BENCH_TESTER", name: "Our bench", calibratedUntil: day(300) });
  const value = (property, amount, unit, uncertainty) => ({ property, value: amount, unit, ...(uncertainty ? { uncertainty } : {}) });
  const test = await api("POST", `/parts/${part.id}/evidence`, {
    kind: "CAPACITY_TEST",
    sourceId: bench.id,
    protocol: { code: "CAP-TEST", version: "0.1" },
    place: "ON_BENCH",
    observedAt: new Date(Date.now() - 60_000).toISOString(),
    values: [
      value("DISCHARGE_CAPACITY", 4.6, "Ah", 0.05),
      value("DISCHARGE_ENERGY", 102, "Wh"),
      value("DISCHARGE_CURRENT", 1, "A"),
      value("CUTOFF_VOLTAGE", 18, "V"),
      value("TEMPERATURE_START", 23, "degC"),
      value("TEMPERATURE_MAX", 29, "degC"),
      value("CYCLE_COUNT", 40, "cycles"),
    ],
  });
  if (test.health.status === "VALID") return "A test counted before anybody had signed the protocol";
  if (!(await page("/")).includes("Read the protocol")) return "The first page does not say that the protocol is missing";
  await api("POST", "/test-protocols/CAP-TEST:0.1/activation", { reviewedBy: "Only for this check", reviewedOn: day(0) });
  const { health } = await api("GET", `/parts/${part.id}`);
  if (health.status !== "VALID" || Math.round(health.retentionPercent) !== 92) return `The first result should be 92%, and it is ${health.retentionPercent} (${health.status})`;

  const home = await page("/");
  if (home.includes("The first steps")) return "The first steps should be gone after the first result";
  if (!(await page("/fleet")).includes("92%")) return "The fleet does not show the first health";
  if (!(await page(`/parts/${part.id}`)).includes("4.60 ± 0.05 Ah")) return "The page of the battery does not say how exact the test was";
}
