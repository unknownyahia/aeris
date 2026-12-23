import type { DroneModel } from "@/api/types";
import { text } from "@/text";
import { latinDigits } from "@/ui/format";

// What people type about drones, one at a time or as a list from Excel. The backend checks everything again.

/** As it is kept: "ax 13" is AX-13. */
export const tidyCode = (typed: string) => latinDigits(typed).toUpperCase().replace(/\s+/g, "-");
const code = /^[A-Z0-9][A-Z0-9._-]{0,63}$/;
export const wrongCode = (typed: string) =>
  !typed.trim()
    ? text.addDrone.codeMissing
    : code.test(tidyCode(typed.trim()))
      ? null
      : text.addDrone.codeWrong;
/** Dashes alone are no number. */
export const isNumber = (typed: string) => /[\p{L}\p{N}]/u.test(typed);

/** The next code of the row: AX-09 leads to AX-10. Nothing when the code does not end with a number. */
export function nextCode(last: string): string {
  const digits = /\d{1,15}$/.exec(last)?.[0];
  if (!digits) return "";
  return last.slice(0, -digits.length) + String(Number(digits) + 1).padStart(digits.length, "0");
}

/** How many batteries and motors a model may have (docs/api/openapi.yaml). */
export const howMany = { batteries: [1, 8], motors: [0, 16] } as const;
export const placesOf = (model: Pick<DroneModel, "places">, category: "BATTERY" | "MOTOR") =>
  model.places.filter((place) => place.category === category).length;
export const nameOf = (model: Pick<DroneModel, "maker" | "name">) =>
  [model.maker, model.name].filter(Boolean).join(" ");

// ---- A list that somebody copied from a table --------------------------------------------------------------------------

/** As many as the backend takes at once. */
export const most = 500;
export type Row = { line: number; code: string; number: string; columns: number };
export type Rows = { rows: Row[]; heading: boolean };
const headings = { code: /code|drone|name|tail|\bid\b|رمز|طائر|اسم/i, number: /serial|\bs\/?n\b|تسلسل/i };

/** Excel puts a tab between two cells, a file a comma or a semicolon, and a person only some space. */
function cells(line: string, between: string | null): string[] {
  const parts = between ? line.split(between) : (/^\s*(\S+)(?:\s+(.*))?$/.exec(line)?.slice(1) ?? [""]);
  return parts.map((cell) =>
    (cell ?? "")
      .trim()
      .replace(/^"(.*)"$/, "$1")
      .replaceAll('""', '"')
      .trim(),
  );
}

/** The drones in the list. With a line of headings, it finds the two columns by their names, wherever they stand. */
export function rowsIn(typed: string): Rows {
  const lines = typed.split(/\r\n|\r|\n/);
  const between = ["\t", ";", ","].find((sign) => lines.some((line) => line.includes(sign))) ?? null;
  const filled = lines
    .map((line, i) => ({ line: i + 1, cells: cells(line, between) }))
    .filter((row) => row.cells.some(Boolean));
  const first = filled[0]?.cells ?? [];
  const heading =
    !first.some((cell) => /\d/.test(cell)) &&
    first.some((cell) => headings.code.test(cell) || headings.number.test(cell));
  const number = heading ? first.findIndex((cell) => headings.number.test(cell)) : 1;
  const own = heading ? first.findIndex((cell, i) => i !== number && headings.code.test(cell)) : 0;
  const known = heading && number >= 0 && own >= 0;
  const [codeAt, numberAt] = known ? [own, number] : [0, 1];
  return {
    heading,
    rows: filled.slice(heading ? 1 : 0).map((row) => ({
      line: row.line,
      code: tidyCode(row.cells[codeAt] ?? ""),
      number: row.cells[numberAt] ?? "",
      columns: known ? 2 : row.cells.filter(Boolean).length,
    })),
  };
}

export type RowMistake = { line: number; field: "code" | "number"; says: string };
/** What the browser can see by itself. Whether a code is taken, only the backend knows. */
export function mistakesIn(rows: Row[]): RowMistake[] {
  const t = text.manyDrones;
  const codes = new Map<string, number>();
  const numbers = new Map<string, number>();
  const plain = (value: string) => value.replace(/[^\p{L}\p{N}]/gu, "").toUpperCase();
  return rows.flatMap((row): RowMistake[] => {
    if (row.columns > 2) return [{ line: row.line, field: "code", says: t.columns(row.columns) }];
    const found: RowMistake[] = [];
    const say = (field: RowMistake["field"], says: string) => found.push({ line: row.line, field, says });
    const twice = codes.get(row.code);
    if (!row.code) say("code", t.codeMissing);
    else if (!code.test(row.code)) say("code", text.addDrone.codeWrong);
    else if (twice) say("code", t.twice(twice));
    else codes.set(row.code, row.line);
    const same = numbers.get(plain(row.number));
    if (!isNumber(row.number)) say("number", t.numberMissing);
    else if (same) say("number", t.twice(same));
    else numbers.set(plain(row.number), row.line);
    return found;
  });
}
/** "drones.3.serialNumber" is the number in the fourth row. */
export function rowOf(field: string, rows: Row[]): Pick<RowMistake, "line" | "field"> | null {
  const [, n, what] = /^drones\.(\d+)\.(code|serialNumber)$/.exec(field) ?? [];
  const row = n === undefined ? undefined : rows[Number(n)];
  return row ? { line: row.line, field: what === "code" ? "code" : "number" } : null;
}
