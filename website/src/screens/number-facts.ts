import type { BatteryUnit, ElectronicsChange, Identifier, Part, Permission } from "@/api/types";
import { text } from "@/text";
import { longDay } from "@/ui/format";

// Small, tested rules about numbers and facts. The backend checks everything again.

export type Wrong = { field: string; says: string };

/** The number still belongs to the battery. */
export const counts = ({ status }: Pick<Identifier, "status">) =>
  status === "ACTIVE" || status === "DISPUTED";

/** The number on the plate, also when two batteries carry it. */
export const plateNumber = (part: Pick<Part, "identifiers">) =>
  part.identifiers.find((i) => i.scheme === "MAKER_SERIAL" && counts(i));

/** Only the owner, and whoever has the battery in hand, may say what it is. */
export const mayChange = (part: Pick<Part, "owner" | "holder">, organisationId: string, may: Permission[]) =>
  may.includes("ASSET_ADD") && [part.owner.id, part.holder.id].includes(organisationId);

/** Spaces and dashes alone are no number. */
export const isNumber = (value: string) => /[\p{L}\p{N}]/u.test(value);

/** What ended, and when: "Replaced until 25 August, New electronics". */
export const ended = (number: Identifier, now: string) =>
  [
    number.scheme === "OWN_CODE" ? null : text.numbers.states[number.status],
    number.endedAt && text.numbers.until(longDay(number.endedAt, now)),
    number.scheme === "OWN_CODE" ? null : number.note,
  ]
    .filter(Boolean)
    .join(", ");

export type TypedFacts = {
  code: string;
  manufacturedMonth: string;
  firstUsedOn: string;
  manufacturedPlace: string;
  batchCode: string;
  euStatus: NonNullable<BatteryUnit["euStatus"]>;
};
export const typedFacts = (code: string, battery: BatteryUnit | undefined): TypedFacts => ({
  code,
  manufacturedMonth: battery?.manufacturedMonth ?? "",
  firstUsedOn: battery?.firstUsedOn ?? "",
  manufacturedPlace: battery?.manufacturedPlace ?? "",
  batchCode: battery?.batchCode ?? "",
  euStatus: battery?.euStatus ?? "ORIGINAL",
});

const code = /^[a-z0-9][a-z0-9._-]{0,63}$/i;
export const isMonth = (value: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
/** The first mistake in the facts, or nothing. `today` is a day like 2026-12-23. */
export function wrongFact(typed: Partial<TypedFacts>, today: string): Wrong | null {
  const t = text.numbers;
  const made = typed.manufacturedMonth?.trim();
  const used = typed.firstUsedOn?.trim();
  if (typed.code?.trim() && !code.test(typed.code.trim())) return { field: "code", says: t.codeWrong };
  if (made && !isMonth(made)) return { field: "manufacturedMonth", says: t.monthWrong };
  if (made && made > today.slice(0, 7)) return { field: "manufacturedMonth", says: t.future };
  if (used && used > today) return { field: "firstUsedOn", says: t.future };
  if (used && made && used.slice(0, 7) < made) return { field: "firstUsedOn", says: t.beforeMade };
  return null;
}
/** What the API wants: only what somebody knows. The code is no fact of the battery. Nothing at all is no answer. */
export function factsFrom(typed: TypedFacts): BatteryUnit | undefined {
  const { manufacturedMonth, firstUsedOn, manufacturedPlace, batchCode, euStatus } = typed;
  const known = Object.fromEntries(
    Object.entries({ manufacturedMonth, firstUsedOn, manufacturedPlace, batchCode })
      .map(([field, value]) => [field, value.trim()])
      .filter(([, value]) => value),
  );
  if (!Object.keys(known).length && euStatus === "ORIGINAL") return undefined;
  return { ...known, euStatus };
}

/** The last number of cycles that anybody knows, for somebody who cannot read the old electronics any more. */
export const knownCycles = (part: Pick<Part, "health" | "electronicsChanges">) =>
  part.health?.cycles ?? part.electronicsChanges[0]?.cyclesBefore ?? null;

/** The cycles that a test on this day has to add, because the electronics are newer than the battery. */
export const cyclesBefore = (changes: ElectronicsChange[], at: string) =>
  changes.find((c) => c.changedAt <= at)?.cyclesBefore ?? null;
