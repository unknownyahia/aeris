// "aeris start --check --browser": starts a second AERIS, lets a real browser use it like people do, and removes it again.
import { spawn } from "node:child_process";
import path from "node:path";
import { installPackages } from "./checks.mjs";
import { atTheEnd, runLogged, tail } from "./shell.mjs";
import { placeForCheck, readable, system } from "./system.mjs";

/** `only` are names of files in website/browser, such as "flight". Without one, all of them run. */
export async function browserCheck(root, { say = console.log, only = [] } = {}) {
  const website = path.join(root, "website");
  const logs = path.join(root, ".aeris", "logs");
  const packages = await installPackages(root, (command, args, folder, title) =>
    runLogged(command, args, { cwd: path.join(root, folder), title, log: path.join(logs, "browser-packages.log") }),
  );
  if (packages.code) return trouble(say, `The packages of the website could not be installed.\n${tail(packages.text, 20)}`);
  // A program of Node.js and no command, so it is the same on Windows.
  const playwright = (args, env = {}) =>
    new Promise((resolve) => {
      const cli = path.join(website, "node_modules/@playwright/test/cli.js");
      const child = spawn(process.execPath, [cli, ...args], { cwd: website, stdio: "inherit", env: { ...process.env, ...env } });
      const forget = atTheEnd(() => child.kill());
      child.on("error", () => resolve(1));
      child.on("close", (code) => forget() && resolve(code ?? 1));
    });
  // Only the first time, or after an update: about 130 MB.
  if (await playwright(["install", "chromium"])) return trouble(say, "The browser for the tests could not be loaded.");

  const aeris = system(root, { ...(await placeForCheck()), say });
  say("\nStarting a second AERIS, only for this check:");
  try {
    const wrong = await aeris.start();
    if (wrong) return trouble(say, wrong);
    const people = aeris.own.people().map(({ username, password }) => ({ username, password }));
    say("\nPeople use it in a real browser:");
    const failed = await playwright(["test", ...only], { AERIS_URL: aeris.website, AERIS_PEOPLE: JSON.stringify(people) });
    if (failed) say("\nWhat it looked like at that moment:  cd website && npx playwright show-report ../.aeris/reports/browser");
    // Hundreds of pages, people who come and go, and nobody did anything wrong. So no program may have called for help.
    const calls = aeris.logs().split("\n").filter((line) => line.includes('"level":"ERROR"'));
    if (calls.length) say(`\nA program wrote an error into its log ${calls.length} times. The first one:\n${readable(calls[0].replace(/^[^{]*/, ""))}`);
    return failed || calls.length ? 1 : 0;
  } finally {
    if (aeris.own) aeris.remove();
    say("The check system is removed.");
  }
}
function trouble(say, text) {
  say(`\n${text}`);
  return 1;
}
