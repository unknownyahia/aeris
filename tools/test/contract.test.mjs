// The API file and the database must offer exactly the same choices.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const api = fs.readFileSync(path.join(root, "docs/api/openapi.yaml"), "utf8");
const folder = path.join(root, "backend/src/main/resources/db/migration");
const order = (name) => Number(name.match(/^V(\d+)/)[1]);
const files = fs.readdirSync(folder).filter((name) => name.startsWith("V")).sort((a, b) => order(a) - order(b));
const sql = files.map((name) => fs.readFileSync(path.join(folder, name), "utf8")).join("\n");

/** All allowed values of a column: from the table as it was made, or from the last migration that gave it a new list. */
function inDatabase(table, column) {
  const check = `CHECK \\(${column} IN \\(([^)]*)\\)`;
  const body = sql.match(new RegExp(`CREATE TABLE ${table} \\(([\\s\\S]*?)\\n\\);`))?.[1] ?? "";
  const later = [...sql.matchAll(new RegExp(`ADD CONSTRAINT ${table}_${column}_check\\s+${check}`, "g"))].at(-1);
  const list = (later ?? body.match(new RegExp(check)))?.[1];
  assert.ok(list, `${table}.${column} has no list of values`);
  return [...list.matchAll(/'([^']*)'/g)].map((m) => m[1]).sort();
}
/** All values of an enum in the API file: a schema, or a property of a schema. */
function inApi(schema, property) {
  const block = api.match(new RegExp(`\\n    ${schema}:\\n((?:      .*\\n)+)`))?.[1];
  assert.ok(block, `${schema} is missing in the API file`);
  const part = property ? block.match(new RegExp(`\\n        ${property}:\\n((?:          .*\\n)+)`))?.[1] : block;
  assert.ok(part, `${schema}.${property} is missing in the API file`);
  const list = part.match(/enum:\n((?:\s+- .*\n)+)/)?.[1];
  assert.ok(list, `${schema}.${property ?? ""} has no list of values`);
  return [...list.matchAll(/- (?!null)(\S+)/g)].map((m) => m[1]).sort();
}

const pairs = [
  ["organisation", "kind", "Organisation", "kind"],
  ["organisation", "status", "Organisation", "status"],
  ["membership", "role", "Role"],
  ["evidence", "kind", "EvidenceKind"],
  ["evidence", "basis", "Basis"],
  ["evidence", "place", "Place"],
  ["evidence_source", "kind", "Source", "kind"],
  ["test_protocol", "status", "Protocol", "status"],
  ["part_assessment", "status", "Health", "status"],
  ["part_assessment", "kind", "Health", "kind"],
  ["battery_model", "chemistry", "BatteryFacts", "chemistry"],
  ["battery_model", "eu_battery_class", "BatteryClass"],
  ["battery_unit", "eu_status", "BatteryUnit", "euStatus"],
  ["part_identifier", "scheme", "Identifier", "scheme"],
  ["part_identifier", "status", "Identifier", "status"],
  ["stored_file", "media_type", "File", "mediaType"],
  ["stored_file", "scan_status", "File", "state"],
  ["import_batch", "status", "Import", "status"],
  ["decision", "route", "Route"],
  ["decision_outcome", "outcome", "Outcome", "outcome"],
  ["work_item", "kind", "WorkItem", "kind"],
  ["work_item", "status", "WorkItem", "status"],
];
for (const [table, column, schema, property] of pairs)
  test(`${table}.${column} is the same in the API`, () => assert.deepEqual(inApi(schema, property), inDatabase(table, column)));

test("the permissions of the API are those of the access table", () => {
  const table = fs.readFileSync(path.join(root, "docs/access.md"), "utf8");
  const named = [...table.matchAll(/\(`([A-Z_]+)`\)/g)].map((m) => m[1]).sort();
  assert.deepEqual(inApi("Permission"), named);
});
