import assert from "node:assert/strict";
import { test } from "node:test";
import { healthOf } from "../lib/health.mjs";
import { readable } from "../lib/system.mjs";

const now = Date.UTC(2027, 2, 5, 9);
const container = (service, state = {}) => ({
  Config: { Labels: { "com.docker.compose.service": service } },
  State: { Running: true, StartedAt: new Date(now - 7_200_000).toISOString(), Health: { Status: "healthy" }, ...state },
});
const all = ["website", "backend", "sign-in", "database"];
function look({ containers = all.map((s) => container(s)), checkpoint = ["30"], copy = ["120 aeris-1.backup, 2.1 MB"], open = [], days = ["05 Mar 100.0 540"], demo = false, version = "0.2.0" } = {}) {
  const said = [];
  const aeris = {
    own: { demo },
    version,
    containers: () => containers,
    ask: (question) => (question.includes("history_checkpoint") ? checkpoint : question.includes("'backup'") ? copy : question.includes("system_alert") ? open : days),
  };
  return { code: healthOf(aeris, { say: (text) => said.push(text), now }), text: said.join("\n") };
}

test("When all is well, it says so and since when", () => {
  const { code, text } = look();
  assert.equal(code, 0);
  assert.match(text, /ok +Website runs since 2 hours/);
  assert.match(text, /ok +Last backup: 2 hours ago \(aeris-1\.backup, 2\.1 MB\)/);
  assert.match(text, /05 Mar +100\.0% +9 hours/);
  assert.match(text, /Everything is well\./);
  assert.match(text, /This is version 0\.2\.0\./);
  assert.match(look({ version: "local" }).text, /This is the version in this folder\./);
});

test("Logs for programs become sentences for people", () => {
  const line = (level, message, more = {}) => JSON.stringify({ "@timestamp": "2027-03-05T09:00:00Z", level, message, ...more });
  const logs = [line("INFO", "Tomcat started"), line("ERROR", "Application run failed", { stack_trace: "A: x\n\tat y\nCaused by: B: one\n\tat z\nCaused by: C: the setting is wrong\n" }), line("ERROR", "Application run failed", { stack_trace: "Caused by: C: the setting is wrong" }), "not json"].join("\n");
  assert.equal(readable(logs), "Application run failed\n    because: C: the setting is wrong\nnot json");
  assert.equal(readable([1, 2, 3, 4, 5, 6].map((n) => line("INFO", `step ${n}`)).join("\n")), "step 2\nstep 3\nstep 4\nstep 5\nstep 6");
});

test("Everything that needs a person is counted and named", () => {
  const { code, text } = look({
    containers: [container("website", { Health: { Status: "unhealthy" } }), container("database"), container("sign-in", { Running: false })],
    checkpoint: ["3000"],
    copy: [],
    open: ["disk-full since 05 Mar 08:12: The disk is 91% full. 20 GB are left."],
  });
  assert.equal(code, 1);
  for (const line of [/LOOK +Website: does not answer/, /LOOK +Backend: is not there/, /LOOK +Sign-in service: has stopped/, /LOOK +Last fingerprint of the history: 2 days ago/, /LOOK +There is no backup yet/, /LOOK +disk-full since/])
    assert.match(text, line);
  assert.match(text, /6 things to look at\./);
});

test("The demo needs no backup, and without a database nobody asks it", () => {
  assert.match(look({ copy: [], demo: true }).text, /ok +No backup\. The sample data needs none/);
  assert.match(look({ containers: [] }).text, /4 things to look at/);
});
