"use server";
import type { Result } from "@/api/result";
import type {
  AccessGrant,
  Decision,
  Drone,
  DroneModel,
  ElectronicsChange,
  EvidenceInput,
  Fleet,
  Identifier,
  Import,
  Invitation,
  Label,
  Lesson,
  Member,
  NewDecision,
  NewDrone,
  NewDroneModel,
  NewDrones,
  NewImport,
  NewOpinion,
  NewOutcome,
  NewPart,
  NumberCheck,
  Opinion,
  Organisation,
  OrganisationShort,
  Outcome,
  Part,
  Partners,
  PartSummary,
  PartType,
  Protocol,
  Role,
  Source,
  WorkChange,
  WorkItem,
} from "@/api/types";
import type { AddedPart } from "@/screens/AddPartScreen";
import type { SavedTest } from "@/screens/AddTestScreen";
import type { TakenBack } from "@/screens/CorrectTestScreen";
import * as sample from "@/screens/samples";

// Answers for the previews. Nothing is saved anywhere.
const later = <T>(value: T): Promise<Result<T>> =>
  new Promise((done) => setTimeout(() => done({ ok: true, value }), 300));

export async function saveDecision(_key: string, decision: NewDecision): Promise<Result<Decision>> {
  return later({
    ...sample.decisions[0],
    route: decision.route,
    reason: decision.reason,
    others: decision.others,
    decidedAt: sample.now,
  });
}
export async function recordMaintenance(): Promise<Result<unknown>> {
  return later({});
}
export async function changeToDo(_key: string, change: WorkChange): Promise<Result<WorkItem>> {
  const to = sample.solvers.find((s) => s.person.id === change.assignedTo);
  return later({ ...sample.work.items[1], assignedTo: to?.person ?? null });
}
export async function saveOutcome(_key: string, outcome: NewOutcome): Promise<Result<Outcome>> {
  return later({ ...sample.decisions[3].outcomes[0], outcome: outcome.outcome });
}
export async function saveOpinion(_key: string, opinion: NewOpinion): Promise<Result<Opinion>> {
  return later({ ...sample.failedDecision.opinions[0], opinion: opinion.opinion });
}
export async function saveLesson(): Promise<Result<Lesson>> {
  return later(sample.answeredLesson);
}
export async function saveModel(): Promise<Result<PartType>> {
  return later(sample.type);
}
/** The first time it asks what the file leaves open, as the backend does. */
export async function startImport(_key: string, file: NewImport): Promise<Result<Import>> {
  if (file.decimal && file.dates) return later(sample.load);
  const code = "IMPORT_NOT_READABLE" as const;
  return {
    ok: false,
    code,
    field: "decimal",
    mistakes: [
      { field: "decimal", code, detail: '"34.250" in row 2 can be 34.25 or 34250.' },
      { field: "dates", code, detail: '"07/12/2026 09:35" in row 2 can be two different days.' },
    ],
  };
}
export async function confirmImport(): Promise<Result<Import>> {
  return later(sample.loadedFile);
}
export async function takeImportBack(): Promise<Result<Import>> {
  return later(sample.fileTakenBack);
}
export async function registerFromImport(): Promise<Result<Import>> {
  return later(sample.load);
}
export async function replaceLabel(): Promise<Result<Label>> {
  return later(sample.label);
}
export async function invite(_key: string, email: string, role: Role): Promise<Result<Invitation>> {
  return later({
    id: sample.id(132),
    email,
    role,
    expiresAt: sample.now,
    link: "https://aeris.example/join/3kV9sample",
  });
}
export async function withdraw(): Promise<Result<undefined>> {
  return later(undefined);
}
export async function changeMember(_key: string, role: Role, fleets: string[]): Promise<Result<Member>> {
  return later({ ...sample.staff.members[3], role, fleets });
}
export async function endMembership(): Promise<Result<undefined>> {
  return later(undefined);
}
export async function addFleet(_key: string, code: string, name: string): Promise<Result<Fleet>> {
  return later({ id: sample.id(24), code, name, drones: 0 });
}
export async function renameFleet(_key: string, id: string, name: string): Promise<Result<Fleet>> {
  return later({ ...sample.staff.fleets[0], id, name });
}
export async function renameOrganisation(_key: string, name: string): Promise<Result<Organisation>> {
  return later({ ...sample.me.organisation, name });
}
export async function open(): Promise<void> {}
export async function create(): Promise<Result<Organisation>> {
  return { ok: false, code: "UNEXPECTED" };
}
export async function accept(): Promise<Result<OrganisationShort>> {
  return { ok: false, code: "INVITATION_NOT_VALID" };
}
export async function addSource(): Promise<Result<Source>> {
  return later(sample.source);
}
export async function changeSource(): Promise<Result<Source>> {
  return later(sample.source);
}
export async function activateProtocol(): Promise<Result<Protocol>> {
  return later(sample.protocols[0]);
}
export async function endOthers(): Promise<void> {}
export async function addPart(_key: string, part: NewPart, photos: string[]): Promise<Result<AddedPart>> {
  const code = part.code?.toUpperCase() ?? "BAT-0170";
  return later({ part: { ...sample.part, code }, photosLost: photos.length > 2 });
}
/** AX-07 is there already, as in the sample fleet. */
export async function addDrone(_key: string, drone: NewDrone): Promise<Result<Drone>> {
  if (sample.fleet.list.items.some((d) => d.code === drone.code))
    return { ok: false, code: "ALREADY_EXISTS", field: "code" };
  const empty = { part: null, since: null, health: null };
  return later({
    ...sample.drone,
    code: drone.code,
    slots: sample.drone.slots.map((slot) => ({ ...slot, ...empty })),
  });
}
export async function addDrones(_key: string, { drones }: NewDrones): Promise<Result<{ added: number }>> {
  const mistakes = drones.flatMap((drone, i) =>
    sample.fleet.list.items.some((d) => d.code === drone.code)
      ? [{ field: `drones.${i}.code`, code: "ALREADY_EXISTS" as const, detail: "" }]
      : [],
  );
  if (mistakes.length) return { ok: false, code: "ALREADY_EXISTS", field: mistakes[0].field, mistakes };
  return later({ added: drones.length });
}
export async function saveDrone(): Promise<Result<Drone>> {
  return later(sample.drone);
}
export async function saveDroneModel(_key: string, model: NewDroneModel): Promise<Result<DroneModel>> {
  return later({ ...sample.droneModels[0], maker: model.maker, name: model.name });
}
export async function checkNumber(_typeId: string, value: string): Promise<Result<NumberCheck>> {
  const plain = value.replace(/[^\p{L}\p{N}]/gu, "").toUpperCase();
  const alike = plain === "HT881O9" ? sample.numberCheck.same : [];
  return later(
    plain === "HT88109" ? sample.numberCheck : { same: [], alike, elsewhere: plain === "HT90000" },
  );
}
export async function findParts(words: string): Promise<Result<PartSummary[]>> {
  const plain = words.replace(/[^\p{L}\p{N}]/gu, "").toUpperCase();
  return later(sample.batteries.items.filter((p) => p.code.replace("-", "").includes(plain)).slice(0, 8));
}
export async function saveNumber(): Promise<Result<Identifier>> {
  return later(sample.twicePart.identifiers[0]);
}
export async function replaceElectronics(): Promise<Result<ElectronicsChange>> {
  return later(sample.twicePart.electronicsChanges[0]);
}
export async function changePart(): Promise<Result<Part>> {
  return later(sample.twicePart);
}
export async function findPartner(_key: string, code: string): Promise<Result<OrganisationShort>> {
  return code.replace("-", "").toUpperCase() === "0000000000"
    ? { ok: false, code: "NOT_FOUND" }
    : later({ id: sample.id(4), name: "Al Khor Farms" });
}
export async function give(): Promise<Result<AccessGrant>> {
  return later(sample.given[0]);
}
export async function newPartnerCode(): Promise<Result<Partners>> {
  return later(sample.partners);
}
export async function correctTest(
  _key: string,
  reason: string,
  sent: EvidenceInput,
): Promise<Result<SavedTest>> {
  const evidence = { ...sample.tests[0], values: sent.values, correctionReason: reason };
  const ah = sent.values.find((v) => v.property === "DISCHARGE_CAPACITY")?.value ?? 34;
  return later({ evidence, health: sample.health(ah) });
}
export async function takeTestBack(
  _key: string,
  reason: string,
  belongsTo: string,
): Promise<Result<TakenBack>> {
  const away = sample.correctedTests.find((t) => t.withdrawn)!;
  if (belongsTo && !/143$/.test(belongsTo)) return { ok: false, code: "NOT_FOUND", field: "belongsTo" };
  return later({
    evidence: { ...away, withdrawn: { ...away.withdrawn!, reason, ...(belongsTo ? {} : { movedTo: null }) } },
    moved: belongsTo ? { ...sample.tests[0], partId: sample.partId("0143") } : null,
    health: null,
  });
}
