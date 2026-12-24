// Runs other programs the same way on Windows, Linux and macOS.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const windows = process.platform === "win32";

const last = new Set();
/** What has to happen when this program ends, also when somebody presses Ctrl and C. Gives a way to call it off. */
export function atTheEnd(work) {
  last.add(work);
  return () => last.delete(work);
}
process.on("exit", () => [...last].reverse().forEach((work) => work()));
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => process.exit(130));

/** On Windows, .cmd files such as npm.cmd need a shell. Real programs such as git never go through one. */
function prepare(command, args) {
  if (!windows || !/\.(?:cmd|bat)$/i.test(command)) return { command, args, shell: false };
  const quote = (text) => (/^[\w.:\\/=,@+-]+$/.test(text) ? text : `"${String(text).replace(/"/g, '\\"')}"`);
  return { command: [command, ...args].map(quote).join(" "), args: [], shell: true };
}

/** Waits for a short command. Never throws: look at `code`. */
export function run(command, args = [], options = {}) {
  const p = prepare(command, args);
  const result = spawnSync(p.command, p.args, {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    windowsHide: true,
    ...options,
    shell: p.shell,
    env: { ...process.env, ...options.env },
  });
  const missing = result.error?.code === "ENOENT";
  return {
    code: result.status ?? 1,
    out: result.stdout ?? "",
    err: result.stderr ?? (result.error ? String(result.error.message) : ""),
    missing,
  };
}

/** Runs a long command, writes everything to a log file and shows one moving line. */
export function runLogged(command, args, { log, input, title, minutes = 30, cwd, env, quiet }) {
  return new Promise((resolve) => {
    fs.mkdirSync(path.dirname(log), { recursive: true });
    const file = fs.createWriteStream(log, { flags: "w" });
    const p = prepare(command, args);
    const started = Date.now();
    let text = "";
    let done = false;
    const child = spawn(p.command, p.args, {
      cwd,
      env: { ...process.env, ...env },
      shell: p.shell,
      windowsHide: true,
      detached: !windows,
    });
    const forget = atTheEnd(() => stopTree(child));
    const show = () => {
      if (quiet || !process.stdout.isTTY) return;
      process.stdout.write(`\r  ${title} ... ${clock(Date.now() - started)}   `);
    };
    const ticker = setInterval(show, 1000);
    const timer = setTimeout(() => stopTree(child), minutes * 60_000);
    const finish = (code, problem) => {
      if (done) return;
      done = true;
      forget();
      clearInterval(ticker);
      clearTimeout(timer);
      if (!quiet && process.stdout.isTTY) process.stdout.write("\r" + " ".repeat(title.length + 24) + "\r");
      if (problem) text += "\n" + problem;
      file.end(problem ? "\n" + problem : "", () => resolve({ code, text, ms: Date.now() - started }));
    };
    const collect = (data) => {
      const piece = data.toString("utf8");
      text = (text + piece).slice(-2_000_000);
      file.write(piece);
    };
    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    child.stdin.on("error", () => {});
    child.on("error", (error) => finish(1, error.code === "ENOENT" ? `${command} was not found` : String(error)));
    child.on("close", (code, signal) => finish(code ?? 1, signal ? `Stopped after ${minutes} minutes` : ""));
    if (input !== undefined) child.stdin.write(input);
    child.stdin.end();
    show();
  });
}

/** Stops one program that this tool started, with everything it started itself. */
export function stopTree(child) {
  if (!child.pid || child.exitCode !== null) return;
  if (windows) spawnSync("taskkill.exe", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
  else {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      child.kill("SIGKILL");
    }
  }
}

export function clock(ms) {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}

const plain = (text) => text.replace(/\u001b\[[0-9;]*m/g, "").trimEnd();
/** The end of a log is usually the useful part. */
export function tail(text, lines = 60) {
  return plain(text).split(/\r?\n/).slice(-lines).join("\n");
}
/** What somebody has to see of a check that failed: the tests that did not pass, and without any such test the end. */
export function why(text, lines = 80) {
  const failed = plain(text).match(/^ *not ok \d+ - [\s\S]*?^ *\.\.\.$/gm);
  return failed ? failed.join("\n").split(/\r?\n/).slice(0, lines).join("\n") : tail(text, lines);
}
