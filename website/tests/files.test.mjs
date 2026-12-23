// Photos and reports on the page: how they are shown, and what the form sends.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import React from "react";
import { frontend, load, show } from "./load.mjs";

const sample = load("screens/samples.ts");
const { text } = load("text/index.ts");
const { who, now, may, part, model, correctedTests, stored } = sample;
const nothing = async () => ({ ok: true, value: undefined });

test("a battery shows its photos small, and links to its reports", () => {
  const { BatteryScreen } = load("screens/BatteryScreen.tsx");
  const { html, text: said } = show(BatteryScreen, {
    ...{ who, now, may, part, model },
    tests: correctedTests,
    results: [],
    integrity: sample.integrity,
  });
  const dent = correctedTests[3].files[0];
  assert.ok(html.includes(`href="/files/${dent.id}"`), "the large one is a link, also without scripts");
  assert.ok(html.includes(`src="/files/${dent.id}?size=small"`));
  assert.match(html, /aria-label="Photo 1 of 3, Inspection, 11 December"/);
  assert.match(html, /aria-label="Report, 12 Dec: report.pdf"/);
  assert.match(said, /shop report\.pdf waits for the virus check/);
  assert.match(said, /invoice\.pdf was stopped by the virus check/);
  assert.ok(!html.includes(`/files/${stored(6, "invoice.pdf").id}`), "a stopped file has no link");
});

test("a corrected test keeps its files, except one that the virus check stopped", () => {
  const { rightTest } = load("screens/correction-facts.ts");
  const wrong = {
    ...correctedTests[2],
    files: [stored(1, "a.pdf"), stored(2, "b.pdf", "BLOCKED"), stored(3, "c.jpg")],
  };
  const right = rightTest(wrong, { DISCHARGE_CAPACITY: "34" }, { when: "", sourceId: wrong.source.id });
  assert.deepEqual(right.fileIds, [wrong.files[0].id, wrong.files[2].id]);
  assert.ok(
    !("fileIds" in rightTest({ ...wrong, files: [wrong.files[1]] }, {}, { when: "", sourceId: "s" })),
  );
});

test("the documents of a model say who may open them, and only their owner takes them away", () => {
  const { ModelScreen } = load("screens/ModelScreen.tsx");
  const props = {
    who,
    now,
    may,
    type: sample.type,
    documents: sample.documents,
    addDocument: nothing,
    removeDocument: nothing,
  };
  const mine = show(ModelScreen, props);
  assert.match(mine.text, /EU declaration of conformity HX-41 declaration\.pdf Everybody who scans a label/);
  assert.match(
    mine.text,
    /Test report for authorities UN 38\.3 report\.pdf Only you, for when an authority asks/,
  );
  assert.match(mine.html, /aria-label="Remove HX-41 declaration\.pdf"/);
  assert.ok(mine.text.includes("Add a document"));
  const guest = show(ModelScreen, {
    ...props,
    type: { ...sample.type, whose: "OTHER" },
    documents: sample.documents.slice(0, 2),
  });
  assert.ok(
    guest.text.includes("How to take it apart") && !/Add a document|aria-label="Remove/.test(guest.html),
  );
  const empty = show(ModelScreen, { ...props, may: ["READ"], documents: [] });
  assert.ok(!empty.text.includes("Documents"), "nothing to show and nothing to add");
  // The kinds are those of the API, and the page promises the same readers as the backend.
  const { AddDocument } = load("screens/DocumentForms.tsx");
  assert.ok(AddDocument);
  const java = fs.readFileSync(
    path.join(frontend, "../backend/src/main/java/aeris/evidence/api/ModelDocument.java"),
    "utf8",
  );
  const forms = fs.readFileSync(path.join(frontend, "src/screens/DocumentForms.tsx"), "utf8");
  const said = [...java.matchAll(/^\s+([A-Z_]+)\(Access\.([A-Z_]+)\)/gm)].map(
    ([, kind, access]) => `${kind}: ${access}`,
  );
  assert.equal(said.length, 8);
  for (const line of said) assert.ok(forms.includes(line.replace(": ", ': "') + '"'), line);
  assert.deepEqual(Object.keys(text.model.kinds).sort(), said.map((line) => line.split(":")[0]).sort());
});

test("sizes are short", () => {
  const { fileSize } = load("ui/format.ts");
  assert.deepEqual([12, 48_300, 999_499, 1_240_000, 24_800_000].map(fileSize), [
    "1 KB",
    "48 KB",
    "999 KB",
    "1.2 MB",
    "25 MB",
  ]);
});

test("the form takes photos with the camera and reports from the disk", () => {
  const { FileField, useFiles } = load("ui/files.tsx");
  const Form = () =>
    React.createElement(FileField, {
      id: "files",
      files: useFiles("org"),
      label: "Photos",
      hint: "Optional",
    });
  const { html } = show(Form);
  assert.match(html, /<div role="group" aria-labelledby="files-label"/);
  assert.match(html, /type="file" accept="image\/jpeg,image\/png,image\/webp" capture="environment"/);
  assert.match(html, /id="files" type="file" accept="[^"]*application\/pdf[^"]*"[^>]* multiple/);
});

test("what cannot work is said before the file leaves", () => {
  const { wrongWith } = load("ui/files.tsx");
  const says = (name, size, table) => wrongWith({ name, size }, table);
  assert.equal(says("results.csv", 0, true), text.files.empty);
  assert.equal(says("film.pdf", 26 * 1024 * 1024), text.errors.FILE_TOO_LARGE);
  for (const name of ["results.xlsx", "OLD.XLS", "table.ods", "Results.numbers"])
    assert.equal(says(name, 9000, true), text.files.workbook, name);
  for (const name of ["results.csv", "xlsx.csv", "no ending"])
    assert.equal(says(name, 9000, true), undefined);
  assert.equal(says("report.xlsx", 9000), undefined, "elsewhere the backend looks inside the file");
});
test("another try is offered only where the same file can get another answer", () => {
  const { FileField } = load("ui/files.tsx");
  const row = (more) => ({
    key: "a",
    file: { name: "a.jpg", size: 9 },
    share: 1,
    trouble: "Something",
    ...more,
  });
  const page = (more) =>
    show(FileField, {
      id: "files",
      label: "Photos",
      files: { list: [row(more)], add() {}, again() {}, remove() {} },
    }).text;
  assert.ok(page({ worthATry: true }).includes("Try again"));
  assert.ok(!page({}).includes("Try again"));
  const java = fs.readFileSync(
    path.join(frontend, "../backend/src/main/java/aeris/shared/ErrorCode.java"),
    "utf8",
  );
  const code = fs.readFileSync(path.join(frontend, "src/ui/files.tsx"), "utf8");
  const [, list] = code.match(/staysWrong = \[([^\]]+)\]/);
  for (const [, name] of list.matchAll(/"(\w+)"/g)) assert.match(java, new RegExp(`\\b${name}\\(4\\d\\d,`));
});
