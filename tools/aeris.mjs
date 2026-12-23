// The one command of AERIS: it starts it, checks it, backs it up and brings out new versions.
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { backup, backupsIn, fill, keyFor, megabytes, open as openBackup, restoreCheck } from "./lib/backup.mjs";
import { browserCheck } from "./lib/browser-check.mjs";
import { allGroups, findJava, runChecks } from "./lib/checks.mjs";
import { called, devices, giveAccount, takeAccount } from "./lib/devices.mjs";
import { currentBranch, git, unsaved } from "./lib/git.mjs";
import { healthOf } from "./lib/health.mjs";
import { verifyHistory } from "./lib/history.mjs";
import { drill } from "./lib/drill.mjs";
import { readDecisions, search, toLookAtAgain } from "./lib/learning.mjs";
import { gotWorse, keepNumbers, measure, readNumbers, thisComputer } from "./lib/measure.mjs";
import { privateFolder, remembered, restorePrivate, typeable } from "./lib/private.mjs";
import { BackupProblem, readKey, written } from "./lib/sealed-file.mjs";
import { clock, run, windows } from "./lib/shell.mjs";
import { helpIn } from "./lib/sign-in-admin.mjs";
import { startCheck } from "./lib/start-check.mjs";
import { dockerProblem, placeForCheck, system } from "./lib/system.mjs";
import { before, beforeLastMigration, closeChapter, filesOf, isNewKind, isVersion, leavesBehind, nameOf, newestFirst, news, releases, toStart } from "./lib/versions.mjs";

const root = path.resolve(process.env.AERIS_ROOT ?? path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
const me = windows ? ".\\aeris" : "./aeris";
const say = (text = "") => console.log(text);

let reader;
const typed = [];
const waiting = [];
/** Asks one question. Works for a person at the keyboard and for answers that come from a file. */
function ask(question) {
  if (!reader) {
    reader = readline.createInterface({ input: process.stdin });
    reader.on("line", (line) => (waiting.length ? waiting.shift()(line) : typed.push(line)));
    reader.on("close", () => {
      reader = null;
      while (waiting.length) waiting.shift()("");
    });
  }
  process.stdout.write(question);
  return new Promise((resolve) => (typed.length ? resolve(typed.shift()) : waiting.push(resolve))).then((line) => {
    if (!process.stdin.isTTY) say(line);
    return line.trim();
  });
}
const yes = async (question) => /^(y|yes|ok)$/i.test(await ask(`${question} [y/n] `));
const ui = { say, ask };
/** AERIS on this computer, in one version. */
const aerisIn = (version, more = {}) => system(root, { say, files: filesOf(root, version), version: markOf(version), ...more });
const markOf = (version) => (version === "folder" ? "local" : version);
/** The one that runs now, or ran last. */
function running(more) {
  const memory = remembered(privateFolder("aeris"));
  const version = memory?.stay ?? (isVersion(memory?.ran) ? memory.ran : "folder");
  return aerisIn(version, { demo: memory?.demo, signIn: memory?.signIn, ...more });
}
const noWayBack = (now, old) => `There is no way back from ${now} to ${old} with this database, because its first number has changed. The backup from before the update holds everything:  ${me} restore`;
const inWords = (version) => (version === "folder" ? "the version in this folder" : `version ${version}`);

const commands = {
  /**
   * Starts everything on this computer. With --check: starts a second, separate AERIS, tries it out and removes it. With
   * --check --browser, a real browser tries it out (website/browser).
   * Sample data runs on the folder as it is. Your own data runs on the newest release, and a backup comes before each new
   * version. A version that does not start is taken back at once.
   */
  async start(...options) {
    const only = options.filter((option) => !option.startsWith("--"));
    if (options.includes("--check")) return options.includes("--browser") ? browserCheck(root, { say, only }) : startCheck(root, { say });
    const memory = remembered(privateFolder("aeris")) ?? { demo: !options.includes("--empty") };
    const version = toStart(root, { ...memory, fresh: options.includes("--new") });
    if (memory.stay && version === memory.stay) say(`\nAERIS stays in ${inWords(version)}, because you went back to it. For the newest one:  ${me} start --new`);
    const changes = memory.ran && memory.ran !== nameOf(root, version);
    if (changes && !memory.demo) {
      say("\nThis version is new for your data, so a backup comes first.");
      const now = aerisIn(version, { demo: memory.demo, say: () => {} });
      const wrong = (await now.start({ only: "database" })) ?? now.open();
      if (wrong) return problem(wrong);
      if (await commands.backup()) return 1;
    }
    const wrong = await runVersion(version, memory.demo, { stay: options.includes("--new") ? undefined : memory.stay });
    if (!wrong) return;
    if (!changes || memory.demo || !isVersion(memory.ran)) return problem(wrong);
    if (isNewKind(version, memory.ran)) return problem(`${wrong}\n\n${noWayBack(version, memory.ran)}`);
    say(`\n${wrong}\n\nVersion ${version} did not start, so I go back to version ${memory.ran}. Nothing that anybody entered is lost.`);
    const trouble = await runVersion(memory.ran, memory.demo, { stay: memory.ran });
    if (trouble) return problem(trouble);
    say(`\nAERIS works with version ${memory.ran} again, and stays there. Try the newest one again:  ${me} start --new`);
    return 1;
  },

  /** Goes back to the version before. The database stays as it is: a newer database always fits the version before. */
  async rollback(to, ...rest) {
    if (to === "--drill") {
      const old = rest[0] ?? releases(root)[0] ?? beforeLastMigration(root);
      if (!old) return say("\nThere is no older version yet, so there is no way back that could be tried out.");
      if (isVersion(old) && leavesBehind(root, old)) return say(`\nThis version leaves ${old} behind on purpose, so there is no way back that could be tried out.`);
      say(`\nGoing back, tried out on a second AERIS. The old version is ${old}. This takes about 5 minutes:`);
      return drill(root, { old, say });
    }
    const missing = dockerProblem();
    const memory = remembered(privateFolder("aeris"));
    if (missing || !memory) return problem(missing ?? `Start AERIS first:  ${me} start`);
    const now = memory.stay ?? (isVersion(memory.ran) ? memory.ran : "folder");
    const version = to ?? before(root, now, memory.worked);
    if (!version) return problem(now === "folder" ? `There is no release yet, so there is nothing to go back to. Make one:  ${me} release 0.1.0` : `${inWords(now)} is the oldest one.`);
    if (!releases(root).includes(version)) return problem(`There is no version ${version}. These are there: ${releases(root).join(", ") || "none"}`);
    if (now === "folder" ? leavesBehind(root, version) : isNewKind(now, version)) return problem(noWayBack(inWords(now), version));
    say(`\nGoing back from ${inWords(now)} to ${inWords(version)}. Nothing is taken out of the database.`);
    const wrong = await runVersion(version, memory.demo, { stay: version });
    return wrong ? problem(wrong) : say(`\nAERIS stays in version ${version}. For the newest one again:  ${me} start --new`);
  },

  /** Brings out a version: every check, the drill, the chapter in CHANGELOG.md, a tag in Git and the programs. Nothing is uploaded. */
  async release(version) {
    const [last] = releases(root);
    const fresh = news(root);
    if (!version) {
      say(last ? `\nThe newest release is ${last}. Since then:\n` : "\nThere is no release yet. In the first one:\n");
      say(fresh || "Nothing stands under \"Next\" in CHANGELOG.md.");
      const [big, middle] = (last ?? "0.0.0").split(".");
      return say(`\nTo bring it out:  ${me} release ${big}.${Number(middle) + 1}.0`);
    }
    if (!isVersion(version)) return problem("A version has three numbers, for example 1.2.0");
    if (last && newestFirst(version, last) >= 0) return problem(`${version} is not newer than ${last}.`);
    if (currentBranch(root) !== "main" || unsaved(root)) return problem("There are changes that are not in Git yet, or this is not the branch main.");
    if (!fresh) return problem('CHANGELOG.md says nothing under "Next". Write there what is new, so people know why they should take this version.');
    const behind = last && leavesBehind(root, last);
    if (behind && !isNewKind(version, last)) return problem(`The database of this version leaves ${last} behind, so nobody could go back. Such a version needs a new first number: ${Number(last.split(".")[0]) + 1}.0.0`);
    say(`\nVersion ${version}. First every check:`);
    if (await commands.check()) return problem("So there is no release. Nothing was changed.");
    if (await startCheck(root, { say })) return problem("So there is no release. Nothing was changed.");
    if (await browserCheck(root, { say })) return problem("So there is no release. Nothing was changed.");
    if (await commands.rollback("--drill")) return problem("So there is no release. Nothing was changed.");
    const { entry, worse } = await measured(version);
    if (!entry || worse.length) return problem("So there is no release. Nothing was changed.");
    keepNumbers(root, entry);
    closeChapter(root, version, new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Qatar" }));
    git(root, "add", "CHANGELOG.md", "docs/learning");
    git(root, "commit", "--quiet", "-m", `Version ${version}`);
    git(root, "tag", "--annotate", `v${version}`, "-m", `AERIS ${version}`);
    const wrong = await aerisIn(version).build();
    if (wrong) return problem(wrong);
    say(`\nVersion ${version} is ready. CHANGELOG.md says what is new.\nAn AERIS with your own data takes it with the next  ${me} start\nIf something is wrong with it:  ${me} rollback`);
  },

  /** Is everything well? */
  async health() {
    const aeris = running();
    const wrong = aeris.open();
    return wrong ? problem(wrong) : healthOf(aeris, { say });
  },

  /** Makes a backup, by default into the private folder. A folder that is named once is remembered. */
  async backup(where) {
    const aeris = running();
    const wrong = aeris.open();
    if (wrong) return problem(wrong);
    const { own } = aeris;
    if (where === "--key") {
      say(`\nThe key of your backups:\n\n  ${written(own.secret("backup-key"))}\n\nWrite it down, or put it into your password program, and not next to the backups.`);
      return say("Without it, nobody can open a backup, not even you. With it, anybody can.");
    }
    if (where?.startsWith("--")) return commands.help();
    const folder = where ? path.resolve(where) : own.backupFolder;
    const made = await backup(aeris, folder);
    if (where) own.remember("backupFolder", folder);
    say(`\nBackup made: ${made.file}\n  ${megabytes(made.size)}, ${Math.round(made.seconds)}s. ${backupsIn(folder).length} kept in this folder.`);
    if (!where && !own.remembersBackups) {
      own.remember("remembersBackups", true);
      say(`\nIts key lies only on this computer. Write it down once:  ${me} backup --key`);
      say(`And let the backups lie on another disk:  ${me} backup D:\\AERIS-backups`);
    }
  },

  /** Brings back everything from a backup, into an empty AERIS only. With --check: proves that a backup would work. */
  async restore(file, option) {
    if (file === "--check") {
      const aeris = running();
      const wrong = aeris.open();
      if (wrong) return problem(wrong);
      say("\nWould a backup work?");
      const copy = running({ ...(await placeForCheck()), say: () => {} });
      const result = await restoreCheck({ aeris, copy, folder: path.join(root, ".aeris", "restore-check"), say });
      for (const line of result.wrong) say(`  FAILED ${line}`);
      say(result.wrong.length ? "\nThis backup would not bring everything back." : `\nYes. Getting everything back takes ${clock(result.seconds * 1000)}. The copy is removed.`);
      return result.wrong.length ? 1 : 0;
    }
    const aeris = running();
    const missing = dockerProblem();
    if (missing) return problem(missing);
    const old = fs.existsSync(path.join(aeris.folder, "settings.json")) ? fs.readFileSync(path.join(aeris.folder, "secrets", "backup-key"), "utf8") : null;
    if (!file || (option && option !== "--yes")) {
      say(`\nType:  ${me} restore <file>`);
      for (const b of backupsIn(path.join(aeris.folder, "backups")).slice(0, 5)) say(`  ${b.file}`);
      return 1;
    }
    if (aeris.hasData())
      return problem(
        `There is already an AERIS with data on this computer. A backup never goes over it.\nIf you are sure that nobody needs that data any more, remove it yourself:\n  ${me} stop\n  docker volume rm ${aeris.volumes()}`,
      );
    file = path.resolve(file);
    const key = readKey(await keyFor(file, old, ask));
    const { about, secrets } = await openBackup(file, key);
    say(`\nThe backup is complete. It is from ${new Date(about.made).toLocaleString("en-GB", { timeZone: "Asia/Qatar" })}, with ${Object.values(about.records).reduce((a, b) => a + b, 0).toLocaleString("en-GB")} records.`);
    if (isVersion(about.version) && !releases(root).includes(about.version)) return problem(`It was made with version ${about.version} of AERIS, and this folder does not have it yet. Bring the folder up to date first.`);
    // The passwords of a system that is gone fit nothing any more. They are set aside and not deleted.
    if (old) fs.renameSync(aeris.folder, `${aeris.folder}-before-${new Date().toISOString().replace(/[:.]/g, "-")}`);
    restorePrivate(aeris.folder, secrets, { demo: about.demo, key });
    const wrong = await runVersion(toStart(root, { demo: about.demo }), about.demo, { load: (fresh) => fill(fresh, file, key) });
    if (wrong) return problem(wrong);
    say("\nEverything is back. People sign in with the same name and password as before.");
  },

  /** Where to send a message when something is wrong. */
  async alert(what) {
    const aeris = running();
    const wrong = aeris.open();
    if (wrong) return problem(wrong);
    const now = aeris.own.secret("alert-address");
    if (!what) return say(now ? `\nAlerts go to ${new URL(now).host}. Try it:  ${me} alert --test` : `\nAlerts stand only in the log. To get a message:  ${me} alert <web address that takes messages, for example of Slack, Teams or ntfy.sh>`);
    if (what === "--test") {
      if (!now) return problem(`First say where alerts go:  ${me} alert <web address>`);
      const answer = aeris.testAlert();
      return answer === "arrived" ? say("\nThe message has arrived. Look there.") : problem(`The message did not arrive: ${answer}`);
    }
    if (what !== "--off") {
      let url;
      try {
        url = new URL(what);
      } catch {
        return problem("This is not a web address. It begins with https://");
      }
      if (url.protocol !== "https:") return problem("The address has to begin with https://, because the message goes over the internet.");
    }
    aeris.own.setSecret("alert-address", what === "--off" ? "" : what);
    say("\nSaved. The two programs that send alerts start again.");
    for (const service of ["backend", "website"]) {
      const trouble = await aeris.again(service);
      if (trouble) return problem(trouble);
    }
    if (what !== "--off") return commands.alert("--test");
  },

  async stop() {
    const aeris = running();
    const wrong = aeris.stop();
    if (wrong) return problem(wrong);
    say(aeris.hasData() ? `\nAERIS is stopped. Your data is kept for the next  ${me} start` : "\nAERIS is not running.");
  },

  /** The demo people. With a name: a new password for one person who forgot it, or lost the phone with the second step. */
  async password(name, option) {
    const missing = dockerProblem();
    const aeris = running();
    if (name) {
      const wrong = aeris.open();
      if (wrong) return problem(wrong);
      if (option && option !== "--lost-phone") return commands.help();
      say(`\nWhoever gets this password can sign in as ${name}. Be sure that it is really this person who asks: call back on a number that you know.`);
      if (!(await yes("Make a new password?"))) return say("Nothing has changed.");
      const word = typeable();
      const person = await helpIn(aeris, name, { password: word, phone: option === "--lost-phone" });
      if (!person) return problem(`Nobody here is called ${name}. Take the sign-in name or the e-mail address.`);
      say(`\nThe new password for ${[person.firstName, person.lastName].filter(Boolean).join(" ") || person.username}:\n\n  ${word}\n\nIt works once. AERIS then asks for an own one.${option ? " The second step is removed, too." : ""} All open sessions have ended.`);
      return;
    }
    if (missing || !aeris.hasData()) return problem(missing ?? `Start AERIS first:  ${me} start`);
    const people = aeris.people();
    if (!people.length) return problem("This AERIS has no demo people. Everyone makes an own account on the sign-in page.");
    say(`\nSign in at  ${aeris.website}\n`);
    for (const p of people) say(`  ${p.username.padEnd(8)} ${p.password.padEnd(16)} ${p.name}, ${p.role.toLowerCase().replaceAll("_", " ")}${p.at ? ` of ${p.at}` : ""}`);
    say("\nThese people are made up, and so are their drones and batteries.");
  },

  /** An account for a battery tester that sends its results itself. Without a name it shows all testers. */
  async device(name, option) {
    if (option && option !== "--off") return commands.help();
    const aeris = running();
    const wrong = aeris.open();
    if (wrong) return problem(wrong);
    const all = devices(aeris);
    if (!all.length) return say("\nThere is no test device yet. Add one in AERIS, under Settings, Test devices.");
    const line = (d) => `${d.name}, ${d.organisation}${d.active ? "" : ", switched off"}${d.account ? ", sends its results itself" : ""}`;
    if (!name) {
      say();
      all.forEach((d, i) => say(`  ${String(i + 1).padStart(3)}  ${line(d)}`));
      return say(`\nGive one of them an account:  ${me} device "${all[0].name}"\nWhat its program has to do stands in docs/devices.md.`);
    }
    const found = called(all, name);
    if (!found.length) return problem(`There is no test device called ${name}. See all of them:  ${me} device`);
    if (found.length > 1) {
      say(`\nSeveral devices are called ${name}. Take the number in front:`);
      for (const d of found) say(`  ${String(all.indexOf(d) + 1).padStart(3)}  ${line(d)}`);
      return 1;
    }
    const [device] = found;
    if (option === "--off") {
      if (!device.account) return say(`\n${device.name} has no account.`);
      if (!(await yes(`\nFrom now on nothing comes from ${device.name} by itself. What it sent stays. Take its account away?`))) return say("Nothing has changed.");
      await takeAccount(aeris, device);
      return say("Done.");
    }
    if (device.account && !(await yes(`\n${device.name} has an account already. A new secret stops the old one at once. Make a new one?`))) return say("Nothing has changed.");
    const { clientId, secret } = await giveAccount(aeris, device);
    say(`\n${device.name} of ${device.organisation} can send its results itself now. Its program needs these four settings:\n`);
    for (const [setting, value] of [["AERIS_SIGN_IN", aeris.signIn], ["AERIS_BACKEND", aeris.backend], ["AERIS_DEVICE", clientId], ["AERIS_DEVICE_SECRET", secret]]) say(`  ${setting.padEnd(20)} ${value}`);
    say(`\nThe secret is shown only this once. Whoever has it can send tests in the name of this device, and nothing else.\nHow it works, with an example to try:  docs/devices.md`);
  },

  /** New passwords for all programs, for example after somebody left who could open the private folder. */
  async "new-passwords"() {
    const aeris = running();
    const wrong = aeris.open();
    if (wrong) return problem(wrong);
    if (!(await yes("\nEvery program gets a new password. AERIS stops for a minute, and everybody has to sign in again. Do it now?"))) return say("Nothing has changed.");
    const trouble = await aeris.renewPasswords();
    return trouble ? problem(trouble) : say("\nDone. The key of the backups is still the same.");
  },

  /** How good is AERIS, in numbers? A second AERIS with a large fleet is used and removed. With --keep the numbers stay. */
  async measure(option) {
    if (option && option !== "--keep") return commands.help();
    const { entry, worse } = await measured(releases(root)[0] ? `after ${releases(root)[0]}` : "before the first one");
    if (!entry) return 1;
    if (option === "--keep") {
      keepNumbers(root, entry);
      say("\nThe numbers stand in docs/learning/numbers.md, next to all earlier ones.");
    }
    return worse.length ? 1 : 0;
  },

  /** What was learned about something: decisions with their reasons, and mistakes with what stops them. */
  async why(...words) {
    if (words[0] === "--again") {
      const due = toLookAtAgain(readDecisions(root));
      if (!due.length) return say("\nNo decision has to be looked at again today.");
      say("\nThe day of these decisions has come. Do their reasons still hold?");
      for (const d of due) say(`\n  ${d.number}. ${d.title}\n${inLines(`What would change our mind: ${d["What would change our mind."]}`)}\n     ${d.file}`);
      return say(`\nIf a reason still holds, move "look-again" to a later day. If not, write a new decision that takes its place.`);
    }
    if (!words.length) {
      say("\nWhat we decided so far:\n");
      for (const d of readDecisions(root)) say(`  ${String(d.number).padStart(3)}  ${d.title}${d.status === "in force" ? "" : ` (${d.status})`}`);
      return say(`\nThe reasons, and why not the others:  ${me} why 9     or with a word:  ${me} why backup`);
    }
    const { decisions, mistakes } = search(root, words);
    if (!decisions.length && !mistakes.length) return say(`\nNobody wrote anything down about "${words.join(" ")}". All decisions:  ${me} why`);
    for (const d of decisions) {
      say(`\nDecision ${d.number}, ${d.day}: ${d.title}${d.status === "in force" ? "" : ` (${d.status})`}`);
      say(inLines(`We chose: ${d["We chose:"]}`));
      for (const o of d.options) say(inLines(`Not "${o.option}": ${o.whyNot}.`));
    }
    for (const m of mistakes) {
      say(`\nMistake ${m.number}, ${m.day}: ${m.title}`);
      say(inLines(`Why: ${m["Why."]}`));
      say(inLines(`Learned: ${m["What we learned."]}`));
    }
  },

  /** Compares the checkpoints outside the database with the database of today. */
  async "verify-history"(file) {
    const aeris = running();
    const wrong = aeris.open();
    if (wrong) return problem(wrong);
    return verifyHistory({ sql: aeris.sql, file: path.resolve(file ?? aeris.checkpoints), say, files: () => aeris.brokenFiles() });
  },

  async check(...groups) {
    const wrong = groups.filter((g) => !allGroups.includes(g));
    if (wrong.length) return problem(`Choose from: ${allGroups.join(", ")}`);
    say("\nChecking AERIS:");
    const result = await runChecks(root, { groups: groups.length ? ["safety", ...groups] : allGroups, say });
    for (const f of result.failed) say(`\n--- ${f.title} ---\n${f.text}`);
    say(result.passed ? "\nEverything passed." : `\n${result.failed.length} check(s) failed.`);
    return result.passed ? 0 : 1;
  },

  /** Looks whether this computer has everything, and says how to get what is missing. */
  async doctor() {
    say("\nIs this computer ready?\n");
    let bad = 0;
    const line = (good, name, note, fix) => {
      if (!good) bad++;
      say(`  ${good ? "ok     " : "MISSING"} ${name}${note ? ` (${note})` : ""}${good || !fix ? "" : `\n          Type:  ${fix}`}`);
    };
    const node = process.versions.node;
    line(Number(node.split(".")[0]) >= 22, "Node.js 22 or newer", node, "winget install OpenJS.NodeJS.LTS");
    const g = run("git", ["--version"]);
    line(!g.code, "Git", g.out.trim(), "winget install Git.Git");
    const java = findJava();
    line(java.home, "Java 21", java.version, "winget install EclipseAdoptium.Temurin.21.JDK");
    const docker = run("docker", ["info", "--format", "{{.OSType}}"], { timeout: 20_000 });
    line(
      !docker.code || process.env.AERIS_TEST_DATABASE || process.env.AERIS_POSTGRES_BIN,
      "Docker, for the throwaway test database",
      docker.code ? "not running" : "running",
      docker.missing ? "winget install Docker.DockerDesktop" : 'start "Docker Desktop" and wait until it says it is running',
    );
    say(bad ? `\n${bad} thing(s) missing. Install them, open a new window and type ${me} doctor again.` : `\nEverything is ready. Type ${me} start`);
    return bad ? 1 : 0;
  },

  help() {
    say(`
  ${me} start        starts AERIS on this computer and shows its address
  ${me} password     shows the demo people; with a name it helps somebody who forgot the password
  ${me} stop         stops AERIS and keeps the data
  ${me} health       says whether everything is well

  ${me} device       gives a battery tester an account, so it sends its results itself
  ${me} backup       makes an encrypted copy of everything
  ${me} restore      brings everything back; with --check it proves that this works
  ${me} alert        says where a message goes when something is wrong
  ${me} verify-history   proves that nobody changed old records
  ${me} new-passwords    gives every program a new password

  ${me} doctor       looks whether this computer has everything for working on AERIS
  ${me} check        runs every test; add safety, tools, website or backend for one part
  ${me} start --check    starts a second AERIS, uses it like people do, and removes it
  ${me} start --check --browser    the same in a real browser, on every page and in both languages
  ${me} measure      how fast AERIS is with a thousand drones
  ${me} why backup   what was decided and learned about something, and why not something else
  ${me} release      brings out a new version
  ${me} rollback     goes back to the version before; with --drill it proves that this works
`);
  },
};

/** Runs one version of AERIS and remembers it. Returns nothing when it works, or what is wrong. */
async function runVersion(version, demo, { stay, load } = {}) {
  // Whoever goes back keeps the sign-in service of the newer version (tools/lib/system.mjs says why).
  const signIn = (stay && remembered(privateFolder("aeris"))?.signIn) || markOf(version);
  const aeris = aerisIn(version, { demo, signIn });
  say(`\nStarting AERIS${version === "folder" ? "" : ` ${version}`}:`);
  const wrong = await aeris.start({ fill: load && (() => load(aeris)) });
  // As soon as a newer sign-in service has worked on the accounts, an older one cannot read them any more.
  const service = aeris.containers().find((c) => c.Config.Labels["com.docker.compose.service"] === "sign-in");
  if (service?.State.Health?.Status === "healthy") aeris.own.remember("signIn", signIn);
  if (wrong) return wrong;
  aeris.own.remember("ran", nameOf(root, version));
  if (isVersion(version)) aeris.own.remember("worked", [...new Set([...(aeris.own.worked ?? []), version])]);
  aeris.own.remember("stay", stay);
  say(`\nAERIS runs. Open  ${aeris.website}`);
  if (aeris.own.demo) say(`Names and passwords of the demo people:  ${me} password`);
  else if (version === "folder") say(`It runs unfinished work, because there is no release yet:  ${me} release 0.1.0`);
  say(`Stop it with:  ${me} stop`);
  // A computer that is switched off at night still gets a backup every day.
  const [last] = backupsIn(aeris.own.backupFolder);
  if (!aeris.own.demo && !(last && Date.now() - last.made < 20 * 3_600_000)) await commands.backup();
}

/** Measures AERIS under this name. Without an entry it did not work; `worse` names what fell behind its goal. */
async function measured(version) {
  const missing = dockerProblem();
  if (missing) return problem(missing), { worse: [] };
  say("\nHow good is AERIS with 1,000 drones, 1,500 batteries and 15,000 tests? Measured on a second AERIS, in about 5 minutes:");
  const { wrong, numbers } = await measure(root, { say });
  if (wrong) return problem(wrong), { worse: [] };
  const entry = { on: today(), version, computer: thisComputer(), numbers };
  const worse = gotWorse([...readNumbers(root), entry], entry);
  for (const line of worse) say(`\nWorse than before: ${line}`);
  return { entry, worse };
}

/** A text of docs/ for the screen: without links and marks, in short lines. */
function inLines(text, width = 100) {
  const words = text.replaceAll(/\[([^\]]+)\]\([^)]+\)/g, "$1").replaceAll(/[`*]/g, "").split(/\s+/);
  const lines = [""];
  for (const word of words) {
    if (lines.at(-1) && lines.at(-1).length + word.length + 1 > width) lines.push("");
    lines[lines.length - 1] += (lines.at(-1) ? " " : "") + word;
  }
  return lines.map((line, i) => `  ${i ? "  " : ""}${line}`).join("\n");
}

const today = () => new Date().toISOString().slice(0, 10);
function problem(text) {
  say(`\n${text}`);
  return 1;
}

const [name = "help", ...rest] = process.argv.slice(2);
const command = Object.hasOwn(commands, name) ? commands[name] : commands.help;
try {
  const code = await command(...rest);
  process.exitCode = typeof code === "number" ? code : 0;
} catch (error) {
  say(error instanceof BackupProblem ? `\n${error.message}` : `\nSomething went wrong: ${error.message}`);
  if (process.env.AERIS_DEBUG) say(error.stack);
  process.exitCode = 1;
} finally {
  reader?.close();
}
