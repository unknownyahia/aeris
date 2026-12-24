import type { MeInside } from "@/api/me";
import type {
  Basis,
  BatteryPassport,
  AccessGrant,
  Assessment,
  BatteryModel,
  Decision,
  Drone,
  DroneModel,
  DroneSummary,
  Evidence,
  Finding,
  Fleet,
  FlightNow,
  Health,
  HistoryEntry,
  Import,
  ImportRow,
  Integrity,
  Invitation,
  Label,
  Leg,
  Lesson,
  Member,
  ModelDocument,
  NumberCheck,
  Part,
  PartLabel,
  Partners,
  PartSummary,
  PartType,
  Permission,
  Protocol,
  PublicPassport,
  Role,
  Slot,
  Solver,
  Source,
  StoredFile,
  WorkItem,
  YearInNumbers,
} from "@/api/types";
import { chargeAt, placeAt } from "@/twin/leg";
import type { Who } from "@/ui";
import type { Waiting } from "@/ui/outbox";
import type { ProtocolBody } from "./test-check";
import type { WorkQueueData } from "./WorkQueueScreen";

// One made-up story for all previews and tests. Nobody and nothing in it is real. Today is 22 December 2026.
export const now = "2026-12-22T09:00:00Z";
export const id = (n: number | string) => `00000000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const day = (date: string, time = "08:00") => `${date}T${time}:00Z`;
const rated = 41;

const organisation = { id: id(1), name: "Doha Agri Drones" };
const shop = { id: id(2), name: "Al Wakra Drone Repair" };
const people = {
  khalid: { id: id(11), name: "Khalid Al-Marri" },
  noor: { id: id(12), name: "Noor Al-Ali" },
  sami: { id: id(13), name: "Sami Haddad" },
  layla: { id: id(14), name: "Layla Mansour" },
  omar: { id: id(15), name: "Omar Farouk" },
};
export const who: Who = {
  person: "Noor Al-Ali",
  personId: people.noor.id,
  role: "Fleet manager",
  organisation: organisation.name,
  organisationId: organisation.id,
  sample: true,
  toDos: 6,
  preview: true,
};
export const may: Permission[] = [
  "READ",
  "ASSET_ADD",
  "PART_CHANGE",
  "EVIDENCE_ADD",
  "EVIDENCE_CORRECT",
  "SETUP",
  "DECIDE",
  "TRANSFER",
  "SHARE",
  "EXPORT",
  "FLEETS",
];

/** An owner may do everything. */
export const everything: Permission[] = [...may, "PEOPLE"];
export const me: MeInside = {
  id: people.khalid.id,
  name: people.khalid.name,
  email: "khalid@dohaagri.example",
  organisation: { ...organisation, kind: "OPERATOR", country: "QA", status: "ACTIVE", demo: true },
  role: "OWNER",
  permissions: everything,
  fleets: [],
  openWork: 6,
  memberships: [
    { organisation, role: "OWNER" },
    { organisation: shop, role: "TECHNICIAN" },
  ],
};

/** A valid result for so many ampere-hours, or "not enough data". */
export function health(
  ah: number | null,
  on = "2026-12-12",
  uncertainty = 0.4,
  cycles: number | null = null,
): Health {
  const percent = ah == null ? null : Math.round((ah / rated) * 1000) / 10;
  return {
    status: ah == null ? "INSUFFICIENT_DATA" : "VALID",
    retentionPercent: percent,
    uncertaintyPercent: ah == null ? null : Math.round((uncertainty / rated) * 1000) / 10,
    word:
      percent == null
        ? null
        : Math.round(percent) >= 80
          ? "GOOD"
          : Math.round(percent) >= 60
            ? "WORN"
            : "WEAK",
    capacityAh: ah,
    capacityUncertaintyAh: ah == null ? null : uncertainty,
    ratedCapacityAh: rated,
    measuredAt: ah == null ? null : day(on),
    cycles,
    reasons: ah == null ? ["NO_MEASURED_CAPACITY"] : [],
    kind: "MEASURED_CAPACITY",
    simulated: false,
    assessedAt: day(on),
    assessmentId: id(`9${on.replaceAll("-", "")}`),
  };
}
const fleets: Fleet[] = [
  { id: id(21), code: "NORTH", name: "North farm", drones: 4 },
  { id: id(22), code: "SOUTH", name: "South farm", drones: 5 },
  { id: id(23), code: "TRAIN", name: "Training", drones: 3 },
];
const drones: [code: string, fleet: number, battery: string, on: string, change: [string, string]][] = [
  ["AX-01", 0, "0143", "2026-12-14", ["2026-12-03", "Battery swapped"]],
  ["AX-02", 0, "0151", "2026-12-02", ["2026-12-03", "Battery swapped"]],
  ["AX-03", 0, "0110", "", ["2026-11-04", "Battery installed"]],
  ["AX-04", 0, "0121", "2026-12-09", ["2026-12-11", "Propeller checked"]],
  ["AX-05", 1, "0164", "2026-11-30", ["2026-11-02", "Registered"]],
  ["AX-06", 1, "0137", "2026-12-08", ["2026-12-08", "Battery swapped"]],
  ["AX-07", 1, "0142", "2026-12-12", ["2026-12-03", "Battery swapped"]],
  ["AX-08", 1, "0098", "2026-12-07", ["2026-12-07", "Battery tested"]],
  ["AX-09", 1, "0150", "2026-06-02", ["2026-10-19", "Motor 3 replaced"]],
  ["AX-10", 2, "0129", "2026-12-01", ["2026-12-01", "Battery swapped"]],
  ["AX-11", 2, "0131", "2026-12-01", ["2026-12-01", "Battery swapped"]],
  ["AX-12", 2, "0163", "2026-11-30", ["2026-11-02", "Registered"]],
];
const rack: Record<string, number | null> = {
  "0163": 39.7,
  "0164": 39.4,
  "0165": 39.1,
  "0159": 38.8,
  "0160": 38.5,
  "0143": 37.4,
  "0144": 37.2,
  "0145": 36.9,
  "0150": 36.2,
  "0151": 36,
  "0152": 35.8,
  "0146": 35.5,
  "0147": 35.2,
  "0137": 34.9,
  "0138": 34.6,
  "0142": 34,
  "0139": 33.8,
  "0134": 33.5,
  "0135": 33.1,
  "0129": 32.3,
  "0130": 31.6,
  "0131": 31,
  "0121": 29.7,
  "0122": 28.9,
  "0123": 27.6,
  "0115": 26.4,
  "0116": 25.3,
  "0097": 23.9,
  "0098": 22.8,
  "0091": 21.4,
  "0085": 18.9,
  "0110": null,
  "0111": null,
  "0118": null,
  "0166": null,
  "0167": null,
  "0168": null,
  "0169": null,
};
export const partId = (number: string) => id(`5${number}`);
const droneOf = (number: string) => {
  const at = drones.findIndex((d) => d[2] === number);
  return at < 0 ? undefined : { id: id(31 + at), code: drones[at][0], slot: "BATTERY_PRIMARY" };
};
const short = (number: string, serial: string | null = null) => ({
  id: partId(number),
  code: `BAT-${number}`,
  serialNumber: serial,
  typeName: "Halden HX-41",
  category: "BATTERY",
});
const serials: Record<string, string> = {
  "0142": "HT-88213",
  "0121": "HT-87902",
  "0097": "HT-87410",
  "0098": "HT-87411",
  "0118": "HT-88109",
};
export function summary(number: string, more: Partial<PartSummary> = {}): PartSummary {
  const drone = droneOf(number);
  const on = drones.find((d) => d[2] === number)?.[3] || "2026-12-07";
  const ah = rack[number] ?? null;
  return {
    ...short(number, serials[number] ?? null),
    where: {
      state: drone ? "INSTALLED" : "IN_STOCK",
      drone,
      since: drone ? day("2026-12-03") : day("2026-12-07"),
    },
    health: health(ah, on, 0.3),
    lastTestAt: ah == null ? null : day(on),
    nextTestDue: ah == null ? null : "2027-06-10",
    openWork: ah != null && (ah / rated) * 100 < 59.5 ? 1 : 0,
    ...more,
  };
}
const counts = { all: 38, good: 19, worn: 8, weak: 4, none: 7 };
export const batteries = { items: Object.keys(rack).map((n) => summary(n)), next: null, counts };
/** The first page of the table: batteries, and a motor between them. */
export const allParts = {
  items: [
    ...Object.keys(rack)
      .slice(0, 11)
      .map((n) => summary(n)),
    {
      ...summary("0142"),
      ...{
        id: id(701),
        code: "MOT-0007",
        serialNumber: "TM-20931",
        typeName: "Tarn M100",
        category: "MOTOR",
      },
      ...{ health: null, lastTestAt: null, nextTestDue: null, openWork: 0 },
    },
  ],
  next: "more",
  counts: { ...counts, all: counts.all + 24, none: counts.none + 24 },
};
export const changed = ["0142", "0121", "0097", "0098", "0118"].map((n) => summary(n));

export const model: BatteryModel = {
  chemistry: "LIPO",
  cellsInSeries: 14,
  nominalVoltageV: 51.8,
  minimumVoltageV: 42,
  maximumVoltageV: 58.8,
  ratedCapacityAh: rated,
  ratedEnergyWh: 2124,
  massKg: 14.7,
  maximumDischargeA: 205,
  expectedCycles: 1000,
  euBatteryClass: "UNKNOWN",
  sources: (
    [
      ["ratedCapacityAh", "41 Ah at 0.2C and 23 °C", "Data sheet, page 2"],
      ["nominalVoltageV", "51.8 V (14S)", "Data sheet, page 2"],
      ["minimumVoltageV", "Cut-off voltage 42.0 V", "Data sheet, page 2"],
      ["maximumVoltageV", "Charge voltage 58.8 V", "Data sheet, page 3"],
      ["ratedEnergyWh", "2,124 Wh", "Type plate, photo"],
      ["massKg", "14.7 ± 0.3 kg", "Data sheet, page 1"],
      ["maximumDischargeA", "5C continuous", "Data sheet, page 3"],
      ["expectedCycles", "1,000 cycles to 80% capacity", "Data sheet, page 4"],
      ["cellsInSeries", "14S", "Data sheet, page 1"],
      ["chemistry", "Lithium polymer", "Data sheet, page 1"],
      ["publicFields.manufacturer", "Halden Cells GmbH, Werkstrasse 4", "Data sheet, page 6"],
      ["publicFields.warranty", "24 months or 500 cycles, whatever comes first", "Warranty card"],
      ["publicFields.storageTemperature", "Store between -10 and 30 °C", "Data sheet, page 5"],
      ["restrictedFields.dismantling", "Torx T20, insulated. 28 cells, 14S2P", "Service manual, page 12"],
    ] as const
  ).map(([field, statedAs, document]) => ({
    field,
    statedAs,
    document,
    url: "https://halden.example/hx-41.pdf",
    readOn: "2026-12-01",
  })),
  publicFields: {
    manufacturer: { name: "Halden Cells GmbH", address: "Werkstrasse 4, 70190 Stuttgart, Germany" },
    warranty: "24 months or 500 cycles",
    storageTemperature: { minimumC: -10, maximumC: 30 },
  },
  restrictedFields: { dismantling: { tools: "Torx T20 with a plastic handle", cellCount: 28 } },
  euFields: [
    {
      access: "PUBLIC",
      filled: 10,
      total: 26,
      missing: [
        "category",
        "hazardousSubstances",
        "extinguishingAgent",
        "criticalRawMaterials",
        "materialComposition",
        "carbonFootprint",
        "dueDiligence",
        "recycledContent",
        "renewableContent",
        "originalPower",
        "expectedLife",
        "roundTripEfficiency",
        "internalResistance",
        "cycleLifeCRate",
        "markings",
        "wasteInformation",
      ],
    },
    {
      access: "LEGITIMATE_INTEREST",
      filled: 1,
      total: 4,
      missing: ["detailedComposition", "spareParts", "safetyMeasures"],
    },
    { access: "AUTHORITY", filled: 1, total: 1, missing: [] },
  ],
  changes: [
    {
      at: "2026-11-18T09:12:00Z",
      person: { id: id(3), name: "Layla Haddad" },
      fields: [
        { field: "ratedCapacityAh", how: "CHANGED", was: "40" },
        { field: "publicFields.warranty", how: "ADDED", was: null },
      ],
    },
  ],
};
export const type: PartType = {
  id: id(41),
  code: "HX-41",
  name: "Halden HX-41",
  category: "BATTERY",
  maker: "Halden",
  makerPartNumber: "HX-41-14S",
  inUse: 38,
  whose: "YOURS",
  version: 2,
  battery: model,
};
/** The list of an organisation: its own model, one that comes with AERIS, and one without facts. */
export const types: PartType[] = [
  type,
  {
    ...type,
    id: id(42),
    code: "TR-16",
    name: "Tarn TR-16",
    maker: "Tarn",
    makerPartNumber: null,
    inUse: 12,
    battery: {
      ...model,
      nominalVoltageV: 44.4,
      ratedCapacityAh: 16,
      ratedEnergyWh: 710.4,
      massKg: 4.2,
      euBatteryClass: "PORTABLE",
      euFields: [],
    },
  },
  {
    ...type,
    id: id(43),
    code: "OX-90",
    name: "Orix OX-90",
    maker: "Orix",
    makerPartNumber: null,
    inUse: 0,
    whose: "SHARED",
    battery: {
      nominalVoltageV: 52.2,
      ratedCapacityAh: 90,
      euBatteryClass: "UNKNOWN",
      sources: [],
      euFields: model.euFields.map((f) => ({ ...f, filled: Math.min(f.filled, 3) })),
    },
  },
  { ...type, id: id(44), code: "NV-22", name: "Nova NV-22", maker: "Nova", inUse: 3, battery: undefined },
];
const bench = { id: id(51), name: "Bench 2", kind: "BENCH_TESTER" };
export const source: Source = {
  ...bench,
  kind: "BENCH_TESTER",
  maker: null,
  model: null,
  serialNumber: null,
  calibrationReference: "CAL-2026-118",
  calibratedUntil: "2027-04-30",
  active: true,
  sendsItself: true,
};
export const protocol: { code: string; version: string; body: ProtocolBody } = {
  code: "CAP-TEST",
  version: "1.0",
  body: {
    requires: [
      "DISCHARGE_CAPACITY",
      "DISCHARGE_ENERGY",
      "DISCHARGE_CURRENT",
      "CUTOFF_VOLTAGE",
      "TEMPERATURE_START",
      "TEMPERATURE_MAX",
    ],
    asksFor: ["CYCLE_COUNT"],
    requiresUncertainty: ["DISCHARGE_CAPACITY"],
    startTemperatureC: { minimum: 20, maximum: 25 },
    ...{ dischargeRate: 0.2, dischargeRateTolerance: 0.02 },
  },
};
const device = (n: number, more: Partial<Source>): Source => ({
  sendsItself: false,
  id: id(50 + n),
  kind: "BENCH_TESTER",
  name: "Bench",
  maker: null,
  model: null,
  serialNumber: null,
  calibrationReference: null,
  calibratedUntil: null,
  active: true,
  ...more,
});
export const sources: Source[] = [
  device(2, {
    name: "Bench 1",
    maker: "Cadex",
    model: "C8000",
    serialNumber: "C8-1207",
    calibratedUntil: "2027-01-10",
  }),
  source,
  device(4, { name: "By hand", kind: "PERSON" }),
  device(5, { name: "Old bench", calibratedUntil: "2025-06-30", active: false }),
];
export const protocols: Protocol[] = [
  {
    code: protocol.code,
    version: protocol.version,
    title: "Capacity test for large lithium packs",
    status: "ACTIVE",
    body: { ...protocol.body, dischargeRate: 0.2, dischargeRateTolerance: 0.02 },
    reviewedBy: "Dr. Amina Rahman",
    reviewedOn: "2026-11-02",
  },
  {
    code: protocol.code,
    version: "1.1",
    title: "Capacity test for large lithium packs, faster",
    status: "DRAFT",
    body: { ...protocol.body, dischargeRate: 0.5, dischargeRateTolerance: 0.02 },
    reviewedBy: null,
    reviewedOn: null,
  },
];
export function test(n: number, on: string, value: number, more: Partial<Evidence> = {}): Evidence {
  const resistance = more.kind === "RESISTANCE_TEST";
  return {
    id: id(`6${n}`),
    partId: partId("0142"),
    kind: "CAPACITY_TEST",
    basis: "MEASURED",
    place: "ON_BENCH",
    observedAt: day(on),
    recordedAt: day(on, "10:00"),
    droneId: null,
    source: bench,
    protocol: { code: protocol.code, version: protocol.version },
    values: [
      {
        property: resistance ? "PACK_RESISTANCE" : "DISCHARGE_CAPACITY",
        value,
        unit: resistance ? "mOhm" : "Ah",
        uncertainty: resistance ? 0.5 : 0.4,
      },
    ],
    files: [
      {
        id: id(`7${n}`),
        name: "report.pdf",
        mediaType: "application/pdf",
        sizeBytes: 48_000,
        sha256: "0".repeat(64),
        state: "CLEAN",
        uploadedAt: day(on),
      },
    ],
    note: null,
    warnings: [],
    fromFile: null,
    corrects: null,
    correctedBy: null,
    correctionReason: null,
    withdrawn: null,
    organisation,
    person: people.sami,
    ...more,
  };
}
export const tests: Evidence[] = [
  test(6, "2026-12-12", 34),
  test(5, "2026-12-10", 34.3, {
    files: [],
    fromFile: { importId: id(71), fileName: "bench-2-december.csv", row: 2 },
  }),
  test(4, "2026-12-10", 18.6, { kind: "RESISTANCE_TEST" }),
  test(3, "2026-06-14", 36.9, {
    organisation: shop,
    corrects: id("62"),
    correctionReason: "Decimal point was wrong",
  }),
  test(2, "2026-06-14", 3.69, { organisation: shop, correctedBy: id("63") }),
  test(1, "2026-01-09", 39.4),
];
/** Everything that the protocol asks for. */
function valuesOf(ah: number, exact: number): Evidence["values"] {
  return [
    { property: "DISCHARGE_CAPACITY", value: ah, unit: "Ah", uncertainty: exact },
    { property: "DISCHARGE_ENERGY", value: 1761, unit: "Wh" },
    { property: "DISCHARGE_CURRENT", value: 8.2, unit: "A" },
    { property: "CUTOFF_VOLTAGE", value: 42, unit: "V" },
    { property: "CYCLE_COUNT", value: 187, unit: "cycles" },
    { property: "TEMPERATURE_START", value: 22.4, unit: "degC" },
    { property: "TEMPERATURE_MAX", value: 31, unit: "degC" },
  ];
}
/** A photo or a report that somebody has uploaded. */
export const stored = (n: number, name: string, state: StoredFile["state"] = "CLEAN"): StoredFile => ({
  id: id(`79${n}`),
  name,
  mediaType: name.endsWith("pdf") ? "application/pdf" : "image/jpeg",
  sizeBytes: 412_000 * n,
  sha256: "0".repeat(64),
  state,
  uploadedAt: day("2026-12-11"),
});
export const documents: ModelDocument[] = [
  {
    file: stored(7, "HX-41 declaration.pdf"),
    kind: "DECLARATION_OF_CONFORMITY",
    access: "PUBLIC",
    addedAt: day("2026-11-30"),
    person: people.layla,
  },
  {
    file: stored(8, "HX-41 service manual.pdf"),
    kind: "DISMANTLING",
    access: "LEGITIMATE_INTEREST",
    addedAt: day("2026-12-02"),
    person: people.layla,
  },
  {
    file: stored(9, "UN 38.3 report.pdf"),
    kind: "TEST_REPORT",
    access: "AUTHORITY",
    addedAt: day("2026-12-02"),
    person: people.khalid,
  },
];
/** A test that was typed twice wrong and put right twice, one at the wrong battery, and a remark. */
export const correctedTests: Evidence[] = [
  test(26, "2026-12-12", 34, {
    corrects: id("625"),
    correctionReason: "Two digits were the wrong way round",
  }),
  test(25, "2026-12-12", 43, {
    corrects: id("624"),
    correctedBy: id("626"),
    correctionReason: "The decimal point was wrong",
  }),
  test(24, "2026-12-12", 3.4, {
    correctedBy: id("625"),
    values: valuesOf(3.4, 0.4),
  }),
  test(27, "2026-12-11", 0, {
    kind: "INSPECTION",
    values: [],
    files: [stored(1, "dent.jpg"), stored(2, "dent from the side.jpg"), stored(4, "plate.jpg")],
    note: "A small dent at the lower left corner, dry",
  }),
  test(23, "2026-12-10", 21.4, {
    withdrawn: {
      reason: "It was another battery",
      at: day("2026-12-11"),
      person: people.layla,
      movedTo: { id: partId("0143"), code: "BAT-0143" },
    },
  }),
  test(22, "2026-06-14", 36.9, {
    organisation: shop,
    files: [stored(5, "shop report.pdf", "WAITING"), stored(6, "invoice.pdf", "BLOCKED")],
  }),
  test(1, "2026-01-09", 39.4),
];
const result = (h: Health, test: string): Assessment => ({
  id: h.assessmentId,
  partId: partId("0142"),
  kind: "MEASURED_CAPACITY",
  method: "CAPACITY-RETENTION",
  methodVersion: "1",
  health: h,
  evidenceIds: [id(test)],
  inputs: {
    measuredCapacityAh: h.capacityAh,
    measurementUncertaintyAh: h.capacityUncertaintyAh,
    ratedCapacityAh: h.ratedCapacityAh,
    basis: "MEASURED",
    protocol: `${protocol.code} ${protocol.version}`,
    protocolActive: true,
    insideProtocol: true,
    calibrated: true,
  },
  replacedBy: null,
  withdrawn: false,
});
export const results = [
  result(health(34, "2026-12-12"), "66"),
  result(health(34.3, "2026-12-10"), "65"),
  result(health(36.9, "2026-06-14"), "63"),
  result(health(39.4, "2026-01-09"), "61"),
];
/** The newest test with everything that its protocol asks for. */
export const fullTest: Evidence = { ...tests[0], values: [...valuesOf(34, 0.4)] };
/** A result that was calculated before somebody corrected the test. */
export const oldResult: Assessment = {
  ...result({ ...health(36.4, "2026-12-12"), assessmentId: id("990") }, "66"),
  replacedBy: results[0].id,
};
/** A test that gives no number: the bench was not calibrated, and the room was too cold. */
export const noResult: Assessment = {
  ...results[0],
  health: {
    ...results[0].health,
    status: "INSUFFICIENT_DATA",
    retentionPercent: null,
    uncertaintyPercent: null,
    word: null,
    reasons: ["SOURCE_NOT_CALIBRATED", "OUTSIDE_PROTOCOL"],
  },
};
const finding = (code: Finding["code"], says: Finding["says"], more: Partial<Finding> = {}): Finding => ({
  code,
  says,
  evidenceId: null,
  at: null,
  days: null,
  capacityAh: null,
  capacityUncertaintyAh: null,
  retentionPercent: null,
  text: null,
  ...more,
});
const otherTest = (n: string, on: string, days: number, ah: number) => ({
  evidenceId: id(n),
  at: day(on),
  days,
  capacityAh: ah,
  capacityUncertaintyAh: 0.4,
  retentionPercent: Math.round((ah / rated) * 1000) / 10,
});
export const label: Label = {
  token: "7Q2M9XKD4RTV8NBH3WCE6YJF5A",
  url: "https://aeris.example/p/7Q2M9XKD4RTV8NBH3WCE6YJF5A",
  createdAt: day("2026-01-09"),
  voidedAt: null,
  voidedBy: null,
  reason: null,
};
/** Its first label got lost in the field. */
export const lostLabel: Label = {
  ...label,
  token: "0H4K8W2QZ7YV3N6TBXCM9R5EJD",
  url: "https://aeris.example/p/0H4K8W2QZ7YV3N6TBXCM9R5EJD",
  createdAt: day("2025-11-02"),
  voidedAt: day("2026-01-09"),
  voidedBy: people.sami,
  reason: "It is lost",
};
export const part: Part = {
  id: partId("0142"),
  code: "BAT-0142",
  type: { id: type.id, code: type.code, name: type.name, category: type.category, maker: type.maker },
  identifiers: [
    {
      id: id(61),
      scheme: "MAKER_SERIAL",
      value: "HT-88213",
      status: "ACTIVE",
      note: null,
      recordedAt: day("2026-01-09"),
      endedAt: null,
    },
  ],
  noNumberReason: null,
  electronicsChanges: [],
  flights: { count: 214, minutes: 3127.5, last: day("2026-12-21"), simulated: false },
  labels: [label],
  where: { state: "INSTALLED", drone: droneOf("0142"), since: day("2026-12-03") },
  stays: [
    {
      state: "INSTALLED",
      drone: { id: id(37), code: "AX-07" },
      holder: null,
      from: day("2026-12-03"),
      until: null,
    },
    { state: "IN_STOCK", drone: null, holder: null, from: day("2026-05-21"), until: day("2026-12-03") },
    {
      state: "INSTALLED",
      drone: { id: id(32), code: "AX-02" },
      holder: null,
      from: day("2026-01-12"),
      until: day("2026-05-21"),
    },
  ],
  owner: organisation,
  holder: organisation,
  battery: { manufacturedMonth: "2025-03" },
  health: health(34, "2026-12-12", 0.4, 187),
  findings: [
    finding("SECOND_TEST_AGREES", "FOR", otherTest("65", "2026-12-10", 2, 34.3)),
    finding("CONDITIONS_MET", "FOR"),
    finding("FITS_TEST_BEFORE", "FOR", otherTest("63", "2026-06-14", 181, 36.9)),
    finding("FILE_ATTACHED", "FOR", { evidenceId: id("66"), text: "report.pdf" }),
  ],
  nextTestDue: "2027-06-10",
  latestDecision: null,
  version: 7,
  createdAt: day("2026-01-09"),
  retiredAt: null,
};
/** The same battery, when the other tests tell another story. */
export const doubtedPart: Part = {
  ...part,
  findings: [
    finding("SECOND_TEST_DIFFERS", "AGAINST", otherTest("65", "2026-12-10", 2, 36.9)),
    finding("FELL_FAST", "AGAINST", otherTest("63", "2026-10-03", 70, 39.4)),
    finding("REMARK", "SAID", {
      evidenceId: id("627"),
      at: day("2026-12-14"),
      text: "It gets warm on one side while charging",
    }),
    finding("CONDITIONS_MET", "FOR"),
    finding("NO_FILE", "MISSING"),
    finding("NO_CYCLES", "MISSING"),
  ],
};
/** One battery whose number is on a second one too, and whose electronics are new. */
export const twicePart: Part = {
  ...part,
  id: partId("0118"),
  code: "BAT-0118",
  identifiers: [
    {
      id: id(621),
      scheme: "MAKER_SERIAL",
      value: "HT-88109",
      status: "DISPUTED",
      note: "Both plates say so",
      recordedAt: day("2026-11-04"),
      endedAt: null,
      alsoOn: [{ id: partId("0163"), code: "BAT-0163" }],
      alsoElsewhere: false,
    },
    {
      id: id(622),
      scheme: "ELECTRONICS_ID",
      value: "BMS-20877",
      status: "ACTIVE",
      note: null,
      recordedAt: day("2026-08-24"),
      endedAt: null,
    },
    {
      id: id(623),
      scheme: "ELECTRONICS_ID",
      value: "BMS-10441",
      status: "REPLACED",
      note: "New electronics",
      recordedAt: day("2026-01-09"),
      endedAt: day("2026-08-24"),
    },
  ],
  electronicsChanges: [
    {
      id: id(624),
      changedAt: day("2026-08-24"),
      cyclesBefore: 194,
      exact: true,
      note: "The old ones lost the connection",
      organisation,
      person: people.layla,
      recordedAt: day("2026-08-24"),
    },
  ],
  where: { state: "IN_STOCK", since: day("2026-01-09") },
  stays: [{ state: "IN_STOCK", drone: null, holder: null, from: day("2026-01-09"), until: null }],
  battery: { manufacturedMonth: "2025-03", manufacturedPlace: "Halden, Norway", euStatus: "ORIGINAL" },
  health: health(29.7, "2026-12-09", 0.4, 241),
  findings: [
    finding("NUMBER_ON_TWO", "AGAINST"),
    finding("CONDITIONS_MET", "FOR"),
    finding("NOT_REPEATED", "MISSING", { at: day("2026-12-23") }),
  ],
};
/** What somebody sees who types a number that is used already. */
export const numberCheck: NumberCheck = {
  same: [{ part: summary("0163"), scheme: "MAKER_SERIAL", value: "HT-88109", status: "ACTIVE" }],
  alike: [],
  elsewhere: false,
};
const solar = { id: id(3), name: "Sidra Solar Storage" };
export const partners: Partners = { yourCode: "7K3M9-QX2TB", items: [shop, solar] };
const shared = (n: number, more: Partial<AccessGrant>): AccessGrant => ({
  id: id(`17${n}`),
  direction: "GIVEN",
  partner: shop,
  drone: null,
  part: { id: partId("0142"), code: "BAT-0142" },
  canAddEvidence: true,
  canChangeParts: false,
  purpose: "Second opinion on the capacity",
  from: day("2026-12-14"),
  until: day("2027-01-14"),
  withdrawnAt: null,
  by: people.noor,
  ...more,
});
export const given = [
  shared(1, {}),
  shared(2, {
    partner: solar,
    part: { id: partId("0091"), code: "BAT-0091" },
    canAddEvidence: false,
    purpose: "They may want to buy it",
    until: day("2027-02-01"),
  }),
  shared(3, { until: day("2026-07-14"), withdrawnAt: day("2026-06-20"), from: day("2026-06-10") }),
];
export const received = [
  shared(4, {
    direction: "RECEIVED",
    part: null,
    drone: { id: id(39), code: "WX-2" },
    canChangeParts: true,
    purpose: "Yearly check",
    by: null,
  }),
];
export const integrity: Integrity = {
  intact: true,
  records: 23,
  problems: [],
  checkedAt: day("2026-12-21", "23:00"),
  lastOutsideCheckpoint: day("2026-12-21", "23:00"),
};

/** The weak battery that still flies. */
export const weakPart: Part = {
  ...part,
  id: partId("0098"),
  code: "BAT-0098",
  identifiers: [{ ...part.identifiers[0], value: "HT-87411" }],
  where: { state: "INSTALLED", drone: droneOf("0098"), since: day("2026-03-02") },
  health: health(22.8, "2026-12-07", 0.3, 431),
  findings: [
    finding("CONDITIONS_MET", "FOR"),
    finding("FILE_ATTACHED", "FOR", { evidenceId: id("681"), text: "report.pdf" }),
    finding("NOT_REPEATED", "MISSING", { at: day("2026-12-21") }),
  ],
  nextTestDue: null,
};
const inspection = test(83, "2026-12-07", 0, {
  kind: "INSPECTION",
  values: [],
  note: "None seen",
  files: [1, 2, 3, 4].map((n) => ({
    ...tests[0].files[0],
    id: id(`78${n}`),
    mediaType: "image/jpeg" as const,
    name: `photo-${n}.jpg`,
  })),
});
export const weakTests = [
  test(81, "2026-12-07", 22.8),
  test(82, "2026-12-07", 41, { kind: "RESISTANCE_TEST" }),
  inspection,
  test(84, "2024-10-14", 20.5, { kind: "RESISTANCE_TEST" }),
];
export const weakResults = [
  health(22.8, "2026-12-07", 0.3),
  health(28.5, "2026-03-02"),
  health(34.2, "2025-08-10"),
  health(40.5, "2024-10-14"),
].map((h) => result(h, "681"));

const item = (n: number, kind: WorkItem["kind"], number: string, more: Partial<WorkItem> = {}): WorkItem => ({
  id: id(`8${n}`),
  kind,
  part: short(number, serials[number] ?? null),
  where: summary(number).where,
  health: summary(number).health,
  number: null,
  otherPart: null,
  decision: null,
  lesson: null,
  dueOn: null,
  assignedTo: null,
  given: null,
  mine: true,
  status: "OPEN",
  dismissReason: null,
  createdAt: day("2026-12-07"),
  ...more,
});
export const work: WorkQueueData["work"] = {
  items: [
    item(1, "DECISION_NEEDED", "0098", { health: health(22.8, "2026-12-07", 0.3, 431) }),
    item(2, "DECISION_NEEDED", "0097"),
    item(3, "TEST_DUE", "0150"),
    item(4, "TEST_DUE", "0110", {
      where: { state: "INSTALLED", drone: droneOf("0110"), since: day("2026-11-04") },
    }),
    item(5, "IDENTITY_DISPUTED", "0118", { number: "HT-88109", otherPart: short("0163") }),
    item(6, "OUTCOME_MISSING", "0121", {
      part: short("0088"),
      health: health(29.3, "2026-09-18"),
      decision: { id: id(912), route: "REPAIR", decidedAt: day("2026-09-18") },
    }),
    item(7, "TEST_DUE", "0111", {
      mine: false,
      assignedTo: people.sami,
      given: { by: people.noor, at: day("2026-12-11") },
    }),
    item(8, "SAME_SLIP", "0111", {
      mine: false,
      part: null,
      where: null,
      health: null,
      lesson: { id: id(701), slip: "Decimal point was wrong", device: "Bench 2", person: null, again: false },
    }),
    item(9, "TAKE_OUT", "0121", {
      decision: { id: id(913), route: "REUSE", decidedAt: day("2026-12-14") },
    }),
  ],
  next: null,
  later: [
    { on: "2027-01-04", kind: "TEST_DUE", part: short("0137") },
    { on: "2027-01-09", kind: "TEST_DUE", part: short("0146") },
    { on: "2027-01-11", kind: "TEST_DUE", part: short("0129") },
    { on: "2027-01-18", kind: "OUTCOME_MISSING", part: short("0091") },
  ],
  thisWeek: { tests: 7, swaps: 1, decisions: 1 },
};
/** The same question for somebody who may answer it. */
export const slipItem: WorkItem = { ...work.items[7], mine: true };
const nextWork = (n: string): DroneSummary["nextWork"] =>
  n === "0098"
    ? { id: id(81), kind: "DECISION_NEEDED", partId: partId(n) }
    : n === "0110" || n === "0150"
      ? { id: id(83), kind: "TEST_DUE", partId: partId(n) }
      : null;
export const fleet = {
  fleets,
  list: {
    items: drones.map(([code, at, battery, on, [changedOn, what]], i): DroneSummary => ({
      id: id(31 + i),
      code,
      model: "AX heavy lift",
      fleet: { id: fleets[at].id, name: fleets[at].name },
      inUse: true,
      slotsFilled: 5,
      slotsTotal: 5,
      partsAssessed: on ? 1 : 0,
      battery: {
        partId: partId(battery),
        code: `BAT-${battery}`,
        health: health(on ? rack[battery] : null, on || undefined),
      },
      moreBatteries: 0,
      openWork: nextWork(battery) ? 1 : 0,
      nextWork: nextWork(battery),
      lastChange: { at: day(changedOn), text: what },
    })),
    next: null,
    counts: { all: 12, good: 7, worn: 3, weak: 1, none: 1 },
    withWork: 3,
  },
};
/** A fleet that needs more than one page, with a drone that is out of use, and one with four batteries. */
export const longFleet = {
  fleets: Array.from({ length: 11 }, (_, i) => ({
    id: id(400 + i),
    code: `AREA-${i + 1}`,
    name: `Area ${i + 1}`,
    drones: 80 + ((i * 37) % 50),
  })),
  list: {
    items: fleet.list.items.map((line, i) => ({
      ...line,
      ...(i === 1 ? { inUse: false, battery: null, nextWork: null, openWork: 0, slotsFilled: 0 } : {}),
      ...(i === 7 ? { moreBatteries: 3 } : {}),
    })),
    next: "more",
    counts: { all: 1043, good: 611, worn: 288, weak: 31, none: 113 },
    withWork: 144,
  },
};
const placesFor = (batteries: number, motors: number): DroneModel["places"] =>
  (
    [
      ["BATTERY", "Battery", batteries],
      ["MOTOR", "Motor", motors],
    ] as const
  ).flatMap(([category, name, count]) =>
    Array.from({ length: count }, (_, i) => ({
      code: `${category}_${i + 1}`,
      name: count === 1 ? name : `${name} ${i + 1}`,
      category,
      used: true,
    })),
  );
export const droneModels: DroneModel[] = [
  {
    ...{ id: id(142), maker: "Halden", name: "AX heavy lift", drones: 12, whose: "YOURS", version: 1 },
    places: placesFor(1, 4),
  },
  {
    ...{ id: id(143), maker: "Tarn", name: "Sprayer 30", drones: 2, whose: "YOURS", version: 3 },
    places: placesFor(2, 6),
  },
  {
    ...{ id: id(144), maker: "Orix", name: "Scout", drones: 0, whose: "SHARED", version: 1 },
    places: placesFor(1, 0),
  },
];
const motor = (n: number, where: string, code: string): Slot => ({
  code: `MOTOR_${n}`,
  name: `Motor ${n}, ${where}`,
  category: "MOTOR",
  required: true,
  part: { id: id(`58${n}`), code, serialNumber: null, typeName: "HM-12", category: "MOTOR" },
  since: day(n === 3 ? "2026-10-19" : "2026-01-09"),
  health: null,
});
export const drone: Drone = {
  id: id(37),
  code: "AX-07",
  serialNumber: "AX7-24-0071",
  model: { id: id(142), name: "AX heavy lift", maker: "Halden" },
  fleet: { id: fleets[1].id, name: "South farm" },
  inUse: true,
  version: 12,
  slots: [
    {
      code: "BATTERY_PRIMARY",
      name: "Battery",
      category: "BATTERY",
      required: true,
      part: short("0142", "HT-88213"),
      since: day("2026-12-03"),
      health: part.health,
    },
    motor(1, "front left", "MOT-0311"),
    motor(2, "front right", "MOT-0312"),
    motor(3, "back left", "MOT-0318"),
    motor(4, "back right", "MOT-0314"),
  ],
  owner: organisation,
  createdAt: day("2026-01-09"),
  openWork: 0,
  nextTestDue: "2027-06-10",
};
/** Two batteries, of which only one was tested, and six motors that nobody has entered yet. */
export const sprayer: Drone = {
  ...drone,
  ...{ id: id(39), code: "SP-02", serialNumber: "T30-1182", version: 3 },
  model: { id: id(143), name: "Sprayer 30", maker: "Tarn" },
  slots: placesFor(2, 6).map(({ code, name, category }, i) => ({
    ...{ code, name, category, required: i === 0 },
    part: i === 0 ? short("0098", "HT-88101") : i === 1 ? short("0110", "HT-88140") : null,
    since: i < 2 ? day("2026-12-03") : null,
    health: i === 0 ? health(22.8, "2026-12-07", 0.3, 431) : null,
  })),
  openWork: 2,
};
/** It is out of use, so nothing is in it. */
export const oldDrone: Drone = {
  ...drone,
  ...{ id: id(40), code: "AX-00", serialNumber: "AX7-22-0008", inUse: false, version: 31 },
  slots: drone.slots.map((slot) => ({ ...slot, part: null, since: null, health: null })),
  nextTestDue: null,
};
type Move = [seconds: number, doing: Leg["doing"], motion?: Partial<Leg["motion"]>, why?: Leg["why"]];
const steer = (seconds: number, forward: number, turn = 0, up = 0, sideways = 0): Move => [
  seconds,
  "STEERED",
  { forward, turn, up, sideways },
];
/** A flight over the field, one leg after the other. The last leg has just begun. */
function flight(moves: Move[], charge = 100, more: Partial<FlightNow> = {}): FlightNow {
  const path: Leg[] = [];
  const long = moves.reduce((sum, [seconds]) => sum + seconds, 0);
  let since = Date.parse(now) - long * 1000;
  for (const [seconds, doing, motion, why] of moves) {
    const before = path.at(-1);
    path.push({
      ...{ number: path.length + 1, doing, why: why ?? null, since: new Date(since).toISOString() },
      until: seconds ? new Date(since + seconds * 1000).toISOString() : null,
      place: before ? placeAt(before, since) : { east: 0, north: 0, height: 0, heading: 0 },
      motion: { forward: 0, sideways: 0, up: 0, turn: 0, ...motion },
      charge: before ? chargeAt(before, since) : charge,
      drain: doing === "LANDED" ? 0 : 0.1205,
    });
    since += seconds * 1000;
  }
  return {
    ...{ droneId: drone.id, code: drone.code, ours: true, now, flightId: path.length ? id(700) : null },
    ...{ pilot: path.length ? people.noor : null, leg: path.at(-1) ?? null, path },
    batteries: [{ id: partId("0142"), code: "BAT-0142", percent: 83 }],
    ...{ drain: 0.1205, grounded: null },
    ...more,
  };
}
const round: Move[] = [
  [1.33, "RISING", { up: 1.5 }],
  steer(1.2, 0, -30, 1.5),
  steer(2.6, 5, -6),
  steer(1.8, 5, 50),
  steer(2.4, 5, 3),
  steer(1.9, 4.6, 55, 0.4),
  steer(3.4, 5, -5),
  steer(2.2, 4.6, 48),
  steer(2.4, 5, 0, -0.4),
  steer(1.6, 4.4, -46),
];
const landing: Move[] = [...round, [4, "LANDING", { up: -1 }], [0, "LANDED"]];
export const flights = {
  ground: flight([]),
  air: flight([...round, steer(1.2, 4.6, 22)], 92, { now: new Date(Date.parse(now) - 600).toISOString() }),
  watched: flight([...round, [0, "HOLDING"]], 92, { pilot: people.sami }),
  stopped: flight([...round, [0, "STOPPED", {}, "PILOT"]], 92),
  low: flight([...round, [0, "STOPPED", {}, "BATTERY_LOW"]], 22.5),
  landed: flight(landing, 92),
  real: flight([], 100, { grounded: "REAL_DRONE" }),
};
/** A battery on the shelf, with everything about it: for a swap. */
export const spare = (more: Partial<Part> = {}): Part => ({
  ...part,
  ...{ id: partId("0144"), code: "BAT-0144", where: { state: "IN_STOCK", since: day("2026-12-07") } },
  identifiers: [{ ...part.identifiers[0], id: id(62), value: "HT-88220" }],
  health: health(37.4, "2026-12-17", 0.3),
  latestDecision: null,
  ...more,
});
export const volts = { [part.type.id]: 51.8, [id(43)]: 44.4 };
const event = (n: number, on: string, text: string, person: { id: string; name: string }): HistoryEntry => ({
  id: id(`10${n}`),
  at: day(on),
  type: "COMPONENT_REPLACED",
  text,
  drone: { id: drone.id, code: drone.code },
  part: null,
  organisation,
  person,
  sealPosition: 20 - n,
});
export const history = [
  event(1, "2026-12-12", "Battery tested: 83%", people.sami),
  event(2, "2026-12-03", "BAT-0085 out, BAT-0142 in", people.sami),
  event(3, "2026-10-19", "Motor 3 replaced: noisy bearing", people.sami),
  event(4, "2026-06-02", "Propellers checked: no cracks", people.layla),
];
export const changes: HistoryEntry[] = [
  event(11, "2026-12-14", "Sami Haddad sees only North farm now. Before: all fleets", people.khalid),
  event(
    12,
    "2026-12-02",
    "Bench 1: calibrated until 31 December 2026. Before: until 4 January 2026",
    people.layla,
  ),
  event(13, "2026-12-02", "Bench 1: certificate CAL-0098. Before: CAL-0031", people.layla),
  event(14, "2026-10-19", "Omar Farouk is auditor now. Before: technician", people.khalid),
  event(15, "2026-06-02", "The fleet is called North farm now. Before: North field", people.noor),
  event(
    16,
    "2026-02-11",
    "Tests with the method CAP-DEMO 1.0 count. Dr. Amina Rahman has checked it",
    people.layla,
  ),
].map((entry) => ({ ...entry, type: "SETTING", drone: null, sealPosition: null }));
/** A motor has no health yet, but a history. */
export const motorPart: Part = {
  ...part,
  id: id(318),
  code: "MOT-0318",
  type: { id: id(43), code: "HM-9", name: "Halden motor HM-9", category: "MOTOR", maker: "Halden" },
  identifiers: [{ ...part.identifiers[0], value: "HMS-42226" }],
  flights: null,
  labels: [],
  where: {
    state: "INSTALLED",
    drone: { id: id(37), code: "AX-07", slot: "MOTOR_3" },
    since: day("2026-10-19"),
  },
  stays: [
    {
      state: "INSTALLED",
      drone: { id: id(37), code: "AX-07" },
      holder: null,
      from: day("2026-10-19"),
      until: null,
    },
    { state: "IN_STOCK", drone: null, holder: null, from: day("2026-01-09"), until: day("2026-10-19") },
  ],
  battery: undefined,
  health: null,
  findings: [],
  nextTestDue: null,
};
export const motorHistory: HistoryEntry[] = [
  event(1, "2026-10-19", "Put into AX-07", people.sami),
  { ...event(2, "2026-01-09", "Registered with the number HMS-42226", people.noor), drone: null },
];
/** The whole life of the battery, as the backend puts it into sentences. */
export const partHistory: HistoryEntry[] = [
  {
    ...event(
      1,
      "2026-12-14",
      "Shared with Al Wakra Drone Repair until 14 January 2027: Second opinion on the capacity",
      people.noor,
    ),
    drone: null,
    sealPosition: null,
  },
  event(2, "2026-12-12", "Capacity test: 34 ± 0.4 Ah, 83% left", people.sami),
  event(3, "2026-12-10", "Capacity test: 34.3 ± 0.4 Ah, 84% left", people.sami),
  event(4, "2026-12-03", "Put into AX-07", people.sami),
  {
    ...event(
      5,
      "2026-06-14",
      "Correction of the test of 14 June 2026: 36.9 ± 0.4 Ah, 90% left. Decimal point was wrong",
      people.sami,
    ),
    organisation: shop,
    person: null,
    drone: null,
  },
  {
    ...event(6, "2026-05-21", "Taken out of AX-02: Yearly check", people.layla),
    drone: { id: id(32), code: "AX-02" },
  },
  { ...event(7, "2026-01-12", "Put into AX-02", people.sami), drone: { id: id(32), code: "AX-02" } },
  { ...event(8, "2026-01-09", "Registered with the number HT-88213", people.layla), drone: null },
];
const row = (
  n: number,
  number: string,
  on: string,
  ah: number,
  more: Partial<ImportRow> = {},
): ImportRow => ({
  row: n,
  result: "ADD",
  text: `BAT-${number}`,
  part: { id: partId(number), code: `BAT-${number}` },
  observedAt: day(on, `${String(7 + (n % 8)).padStart(2, "0")}:${n % 2 ? "05" : "40"}`),
  values: [{ property: "DISCHARGE_CAPACITY", value: ah, unit: "Ah", uncertainty: 0.4 }],
  retentionPercent: (ah / rated) * 100,
  warnings: [],
  note: null,
  evidenceId: null,
  code: null,
  detail: null,
  ...more,
});
const known = {
  result: "KNOWN",
  evidenceId: id(65),
} as const;
const unknownBattery = {
  result: "REFUSED",
  part: null,
  retentionPercent: null,
  code: "NOT_FOUND",
  detail: "AERIS knows no battery with this number.",
} as const;
/** Somebody has registered thirty batteries this morning. */
export const partLabels: PartLabel[] = Array.from({ length: 48 }, (_, n) => ({
  part: {
    id: id(3000 + n),
    code: `BAT-${String(217 - n).padStart(4, "0")}`,
    serialNumber: `HT-${90448 - n}`,
    typeName: "Halden HX-41",
    category: "BATTERY",
  },
  type: part.type,
  token: `${String(4100 + n)}XKD4RTV8NBH3WCE6YJF5AGH`.slice(0, 26),
  url: `https://aeris.example/p/${`${String(4100 + n)}XKD4RTV8NBH3WCE6YJF5AGH`.slice(0, 26)}`,
  registeredAt: n < 30 ? day("2026-12-22", "08:40") : day("2026-11-03"),
}));
/** A file as it comes from real life: most of it is new, one row is there already, and some cannot be right. */
export const load: Import = {
  id: id(71),
  status: "PREVIEW",
  fileId: id(72),
  fileName: "bench-2-december.csv",
  source: bench,
  protocol: { code: protocol.code, version: protocol.version },
  adapter: "bench-csv",
  adapterVersion: "1",
  reading: { timeZone: "Asia/Qatar", decimal: "DOT", dates: "DAY_FIRST", uncertaintyAh: 0.4 },
  read: 14,
  added: 8,
  known: 2,
  refused: 4,
  batteries: 8,
  onlyBatteries: false,
  ignored: ["operator"],
  unknown: [
    { number: "HT-90417", rows: 1, similar: [] },
    { number: "HT-90418", rows: 1, similar: [] },
    { number: "BAT-O116", rows: 1, similar: [{ id: partId("0116"), code: "BAT-0116" }] },
  ],
  rows: [
    row(2, "0142", "2026-12-10", 34.3, known),
    row(3, "0142", "2026-12-12", 34, known),
    row(4, "0144", "2026-12-20", 37),
    row(5, "0145", "2026-12-20", 36.8),
    row(6, "0116", "2026-12-20", 25300, {
      result: "REFUSED",
      retentionPercent: null,
      code: "OUT_OF_RANGE",
      detail: "A new battery of this model holds 41 Ah. Did you mean 25.3 Ah? 25300 mAh are 25.3 Ah.",
    }),
    row(7, "0147", "2026-12-20", 35.1),
    row(8, "0152", "2026-12-21", 38.6, { warnings: ["BETTER_THAN_BEFORE"] }),
    row(9, "0159", "2026-12-21", 38.7),
    row(10, "0160", "2026-12-21", 38.5),
    row(11, "0122", "2026-12-21", 28.6),
    row(12, "0123", "2026-12-21", 27.3),
    row(13, "", "2026-12-21", 40.2, { ...unknownBattery, text: "HT-90417" }),
    row(14, "", "2026-12-21", 40.4, { ...unknownBattery, text: "HT-90418" }),
    row(15, "", "2026-12-21", 25.3, { ...unknownBattery, text: "BAT-O116" }),
  ],
  next: null,
  startedAt: now,
  startedBy: people.sami,
  finishedAt: null,
  finishedBy: null,
  takenBack: null,
};
export const loadedFile: Import = {
  ...load,
  status: "DONE",
  unknown: [],
  rows: load.rows.map((r) => (r.result === "ADD" ? { ...r, warnings: [], evidenceId: id(66) } : r)),
  finishedAt: day("2026-12-22", "08:12"),
  finishedBy: people.sami,
};
export const fileTakenBack: Import = {
  ...loadedFile,
  takenBack: { at: now, person: people.noor, reason: "Wrong device", kept: 1 },
  status: "TAKEN_BACK",
};
/** Somebody begins with AERIS: a list of batteries, and no test yet. */
export const batteryList: Import = {
  ...load,
  fileName: "our-batteries.csv",
  source: null,
  protocol: null,
  reading: { timeZone: "Asia/Qatar", decimal: null, dates: null, uncertaintyAh: null },
  read: 40,
  added: 0,
  known: 1,
  refused: 39,
  batteries: 0,
  onlyBatteries: true,
  ignored: ["maker"],
  unknown: Array.from({ length: 39 }, (_, n) => ({ number: `HT-${90420 + n}`, rows: 1, similar: [] })),
  rows: Array.from({ length: 40 }, (_, n) =>
    row(n + 2, "0142", "2026-12-20", 0, {
      ...(n === 0 ? { ...known, evidenceId: null } : unknownBattery),
      text: n === 0 ? "BAT-0142" : `HT-${90419 + n}`,
      observedAt: null,
      values: [],
      retentionPercent: null,
    }),
  ),
};
export const files: Import[] = [
  { ...load, rows: [], unknown: [] },
  {
    ...loadedFile,
    id: id(73),
    fileName: "bench-1-november.csv",
    added: 52,
    rows: [],
    finishedAt: day("2026-12-01"),
  },
  {
    ...fileTakenBack,
    id: id(74),
    fileName: "bench-1-november-old.csv",
    rows: [],
    finishedAt: day("2026-11-30"),
  },
];
type Outcomes = Decision["outcomes"][number]["outcome"] | null;
const decision = (
  n: number,
  number: string,
  on: string,
  route: Decision["route"],
  ah: number,
  outcome: Outcomes,
  saved?: number,
  by = people.noor,
  more: Partial<Decision> = {},
): Decision => ({
  id: id(900 + n),
  part: short(number),
  route,
  reason: "Still good for the ground power unit.",
  suggestedRoute: null,
  assessmentId: null,
  health: health(ah, on),
  findings: [
    finding("CONDITIONS_MET", "FOR"),
    finding("NOT_REPEATED", "MISSING"),
    finding("NO_FILE", "MISSING"),
  ],
  others: [{ route: "RECYCLE", whyNot: "More than half is left." }],
  organisation: { id: who.organisationId, name: who.organisation },
  person: by,
  decidedAt: day(on),
  replaces: null,
  replacedBy: null,
  outcomes: outcome
    ? [
        {
          id: id(950 + n),
          outcome,
          note: null,
          moneySaved: saved == null ? null : { amount: saved, currency: "QAR" },
          recordedAt: now,
          person: by,
        },
      ]
    : [],
  opinions: [],
  ...more,
});
export const decisions: Decision[] = [
  decision(14, "0085", "2026-12-18", "RECYCLE", 18.9, null),
  decision(13, "0091", "2026-10-20", "REUSE", 21.4, null),
  decision(12, "0088", "2026-09-18", "REPAIR", 29.3, null, undefined, people.layla),
  decision(11, "0079", "2026-08-02", "REUSE", 25, "BETTER", 5200),
  decision(10, "0076", "2026-07-14", "REPAIR", 27.4, "FAILED_IN_USE", -1150, people.layla, {
    reason: "One bad connector.",
    others: [
      { route: "REUSE", whyNot: "It is still strong enough to fly." },
      { route: "RECYCLE", whyNot: "Only one connector is bad." },
    ],
    outcomes: [
      {
        id: id(960),
        outcome: "AS_EXPECTED",
        note: null,
        moneySaved: null,
        recordedAt: day("2026-08-02"),
        person: people.layla,
      },
      {
        id: id(961),
        outcome: "FAILED_IN_USE",
        note: "The new connector failed after three weeks.",
        moneySaved: { amount: -1150, currency: "QAR" },
        recordedAt: day("2026-08-09"),
        person: people.noor,
      },
    ],
    opinions: [
      {
        id: id(970),
        opinion: "The plug got hot. A new one will not last.",
        route: "REUSE",
        person: people.sami,
        writtenAt: day("2026-07-15"),
      },
    ],
  }),
  decision(9, "0071", "2026-06-03", "REUSE", 24.1, "AS_EXPECTED", 4800),
  decision(8, "0070", "2026-05-20", "RECYCLE", 17, "AS_EXPECTED"),
  decision(7, "0066", "2026-05-02", "KEEP", 26, "WORSE"),
  decision(6, "0064", "2026-04-11", "RECYCLE", 16, "AS_EXPECTED"),
  decision(5, "0061", "2026-03-30", "REUSE", 23, "AS_EXPECTED"),
  decision(4, "0060", "2026-03-12", "HARVEST", 15, "AS_EXPECTED"),
  decision(3, "0055", "2026-02-25", "REPAIR", 28, "AS_EXPECTED"),
  decision(2, "0052", "2026-02-10", "RECYCLE", 14, "AS_EXPECTED"),
  decision(1, "0050", "2026-01-28", "REUSE", 24, "AS_EXPECTED", undefined, people.noor, { others: null }),
];
/** The one that taught the most. */
export const failedDecision = decisions[4];
/** Of a battery that somebody has bought. */
export const sellersDecision: Decision = {
  ...decisions[5],
  organisation: { id: id(998), name: "Gulf Solar Storage" },
  person: null,
  others: null,
  outcomes: [],
  opinions: [],
};
export const yearInNumbers: YearInNumbers = {
  year: 2026,
  firstYear: 2025,
  routes: [
    { route: "REUSE", asExpected: 3, better: 1, worse: 0, notCarriedOut: 0, open: 1 },
    { route: "RECYCLE", asExpected: 3, better: 0, worse: 0, notCarriedOut: 0, open: 1 },
    { route: "REPAIR", asExpected: 1, better: 0, worse: 1, notCarriedOut: 0, open: 1 },
    { route: "HARVEST", asExpected: 1, better: 0, worse: 0, notCarriedOut: 0, open: 0 },
    { route: "KEEP", asExpected: 0, better: 0, worse: 1, notCarriedOut: 0, open: 0 },
  ],
  tests: { added: 131, corrected: 5, takenBack: 1, files: 1 },
  reasons: [
    { reason: "Decimal point was wrong", tests: 4 },
    { reason: "It was another battery", tests: 1 },
    { reason: "The cable was loose", tests: 1 },
  ],
};
/** A company with hundreds of decisions. */
export const largeYear: YearInNumbers = {
  ...yearInNumbers,
  firstYear: 2023,
  routes: [
    { route: "REUSE", asExpected: 132, better: 12, worse: 9, notCarriedOut: 2, open: 31 },
    { route: "RECYCLE", asExpected: 88, better: 0, worse: 1, notCarriedOut: 0, open: 14 },
    { route: "TEST_AGAIN", asExpected: 6, better: 0, worse: 0, notCarriedOut: 1, open: 2 },
  ],
};
const wrongTest = (n: number, number: string, on: string) => ({
  evidenceId: id(720 + n),
  partId: partId(number),
  partCode: `BAT-${number}`,
  observedAt: day(on),
  correctedAt: day(on),
});
export const openLesson: Lesson = {
  id: id(701),
  slip: "Decimal point was wrong",
  device: { id: id(301), name: "Bench 2" },
  person: null,
  tests: [
    wrongTest(1, "0143", "2026-12-14"),
    wrongTest(2, "0137", "2026-12-08"),
    wrongTest(3, "0151", "2026-12-02"),
  ],
  openedAt: day("2026-12-14"),
  earlier: null,
  cause: null,
  change: null,
  answeredBy: null,
  answeredAt: null,
};
export const answeredLesson: Lesson = {
  ...openLesson,
  id: id(702),
  slip: "It was another battery",
  device: null,
  person: people.sami,
  cause: "Two batteries lay on the bench, and both labels were hidden below the cable.",
  change: "Only one battery lies on the bench, with its label to the front.",
  answeredBy: people.noor,
  answeredAt: day("2026-11-03"),
};
/** Somebody had changed something, and it came back. */
export const lessonAgain: Lesson = {
  ...openLesson,
  id: id(703),
  tests: [wrongTest(4, "0129", "2026-12-20")],
  earlier: {
    id: id(701),
    cause: "The bench shows mAh, and AERIS asks for Ah.",
    change: "A note on the bench says: divide by 1,000.",
    answeredAt: day("2026-12-16"),
  },
};
export const solvers: Solver[] = [
  { person: people.khalid, role: "OWNER" },
  { person: people.layla, role: "TECHNICIAN" },
  { person: people.noor, role: "FLEET_MANAGER" },
  { person: people.sami, role: "TECHNICIAN" },
];
const member = (
  n: number,
  person: { id: string; name: string },
  mail: string,
  role: Role,
  since: string,
  fleet?: string,
): Member => ({
  id: id(120 + n),
  person,
  email: `${mail}@dohaagri.example`,
  role,
  fleets: fleet ? [fleet] : [],
  since: day(since),
});
export const staff = {
  personId: people.noor.id,
  fleets,
  members: [
    member(1, people.khalid, "khalid", "OWNER", "2026-01-09"),
    member(2, people.noor, "noor", "FLEET_MANAGER", "2026-01-09"),
    member(3, people.sami, "sami", "TECHNICIAN", "2026-01-09"),
    member(4, people.layla, "layla", "TECHNICIAN", "2026-03-12", fleets[1].id),
    member(5, people.omar, "omar", "AUDITOR", "2026-09-01"),
  ],
  invitations: [
    {
      id: id(131),
      email: "hassan@dohaagri.example",
      role: "TECHNICIAN",
      expiresAt: day("2026-12-28"),
    } satisfies Invitation,
  ],
};
export const passport: PublicPassport = {
  partCode: "BAT",
  type: "Halden HX-41",
  maker: "Halden",
  partNumber: "HX-41",
  category: "BATTERY",
  chemistry: "LIPO",
  nominalVoltageV: 51.8,
  ratedCapacityAh: rated,
  ratedEnergyWh: 2124,
  massKg: 14.7,
  retired: false,
  documents: [
    { kind: "DECLARATION_OF_CONFORMITY", fileId: id(961), name: "HX-41 declaration.pdf" },
    { kind: "WASTE_INFORMATION", fileId: id(962), name: "HX-41 return.pdf" },
  ],
};
/** What the EU asks, as in docs/battery-passport-fields.md. Empty where nobody knows it. */
const askedOf = {
  PUBLIC:
    "1 manufacturer,2 category,3 modelIdentifier,7 weight,8 capacity,9 chemistry,10 hazardousSubstances,11 extinguishingAgent,12 criticalRawMaterials,13 materialComposition,14 carbonFootprint,15 dueDiligence,16 recycledContent,17 renewableContent,18 ratedCapacity,19 voltages,20 originalPower,21 expectedLife,22 exhaustionThreshold,23 storageTemperature,24 warranty,25 roundTripEfficiency,26 internalResistance,27 cycleLifeCRate,28 markings,29 declarationOfConformity,30 wasteInformation",
  LEGITIMATE_INTEREST: "31 detailedComposition,32 spareParts,33 dismantling,34 safetyMeasures",
  AUTHORITY: "35 testReports",
};
const missingOf = model.euFields.flatMap((f) => f.missing);
const at = (
  on: string,
  property: string | undefined,
  number: number,
  unit: string,
  basis: Basis = "MEASURED",
) => ({
  ...{ property, number, unit, basis, at: day(on) },
  evidenceId: id("625"),
});
const factsOfOne: [number, string, BatteryPassport["facts"][number]["values"]][] = [
  [4, "serialNumber", [{ text: "HT-90412" }]],
  [5, "placeOfManufacture", []],
  [6, "monthOfManufacture", [{ text: "2025-03" }]],
  [
    36,
    "valuesWhenNew",
    [at("2026-01-12", "DISCHARGE_CAPACITY", 40.6, "Ah"), at("2026-01-12", "PACK_RESISTANCE", 17.5, "mOhm")],
  ],
  [37, "remainingCapacity", [at("2026-12-12", undefined, 82.9, "%")]],
  [38, "remainingPerformance", [at("2026-12-12", "PACK_RESISTANCE", 22.1, "mOhm")]],
  [39, "certifiedEnergy", []],
  [40, "status", [{ text: "ORIGINAL" }]],
  [41, "firstUse", [{ text: "2026-01-12" }]],
  [42, "throughput", []],
  [43, "cycles", [at("2026-12-12", "CYCLE_COUNT", 187, "cycles")]],
  [44, "harmfulEvents", []],
  [45, "inspections", [{ number: 2 }]],
  [
    46,
    "operatingConditions",
    [
      at("2026-12-12", "TEMPERATURE_MAX", 31, "degC"),
      at("2026-12-20", "STATE_OF_CHARGE", 63.4, "%", "SIMULATED"),
    ],
  ],
  [47, "identifier", [{ text: label.url }]],
  [48, "issuer", []],
  [49, "registration", []],
  [50, "earlierPassport", []],
];
export const batteryPassport: BatteryPassport = {
  partId: part.id,
  code: part.code,
  typeId: type.id,
  address: label.url,
  needed: true,
  facts: [
    ...Object.entries(askedOf).flatMap(([access, list]) =>
      list.split(",").map((one) => {
        const [number, key] = one.split(" ");
        const needed = key !== "exhaustionThreshold";
        return {
          ...{ number: Number(number), key, needed, known: needed && !missingOf.includes(key), values: [] },
          access: access as BatteryPassport["facts"][number]["access"],
          about: "MODEL" as const,
        };
      }),
    ),
    ...factsOfOne.map(([number, key, values]) => ({
      ...{ number, key, values, known: values.length > 0 },
      needed: number !== 39 && number !== 50,
      access: number > 46 ? ("PUBLIC" as const) : ("LEGITIMATE_INTEREST" as const),
      about: "BATTERY" as const,
    })),
  ].sort((a, b) => a.number - b.number),
  forms: [
    ["BatteryNameplate", 7, "AddressInformation,UniqueFacilityIdentifier,ManufacturerIdentifier,Markings"],
    ["HandoverDocumentation", 20, "Documents.DocumentVersions.Language"],
    ["CarbonFootprint", 0, "ProductCarbonFootprints"],
    [
      "TechnicalData",
      9,
      "GeneralInformation.ManufacturerIdentifier,GeneralInformation.BatteryCategory,TechnicalPropertyAreas.Lifetime.ExpectedLifetimeInCalendarYears,TechnicalPropertyAreas.PowerCapability.PowerFade",
    ],
    ["ProductCondition", 8, "EnergyThroughput,CapacityThroughput,InformationOnAccidents"],
    ["MaterialComposition", 2, "BatteryMaterials,HazardousSubstances"],
    ["Circularity", 2, "RecycledContentInformation,RenewableContent,SafetyMeasures.ExtinguishingAgents"],
  ].map(([name, known, lines], i) => {
    const missing = String(lines).split(",");
    return {
      part: i + 1,
      name: String(name),
      known: Number(known),
      needed: Number(known) + missing.length,
      missing,
    };
  }),
};
const waits = (n: number, icon: Waiting["icon"], title: string, at: string, no?: Waiting["no"]): Waiting => ({
  ...{ icon, title, at, no, kind: icon === "swap" ? "swap" : "test" },
  ...{
    key: id(980 + n),
    organisation: organisation.id,
    person: "",
    page: "/ui/phone-swap",
    about: title,
    to: {},
    content: {},
  },
});
export const waiting = [
  waits(1, "swap", "BAT-0144 into AX-07", "2026-12-22T08:32:00Z"),
  waits(2, "bench", "Test of BAT-0121: 29.5 Ah", "2026-12-22T07:58:00Z"),
  waits(3, "camera", "Remark about BAT-0121", "2026-12-21T13:59:00Z"),
];
export const refusedOnes = [
  waits(4, "swap", "BAT-0163 into AX-02", "2026-12-22T06:12:00Z", { ok: false, code: "VERSION_CHANGED" }),
];
