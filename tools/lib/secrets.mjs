// Looks for passwords and keys in the files that Git would save.
import fs from "node:fs";
import path from "node:path";
import { run } from "./shell.mjs";

const patterns = [
  ["private key", /-----BEGIN (?:RSA |EC |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY/],
  ["AWS key", /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  ["GitHub token", /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/],
  ["OpenAI or Anthropic key", /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}\b/],
  ["Google key", /\bAIza[0-9A-Za-z_-]{35}\b/],
  ["Slack token", /\bxox[abprs]-[0-9A-Za-z-]{20,}\b/],
  ["sign-in token", /\beyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\b/],
  [
    "password in plain text",
    /(?:password|passwd|secret|api[_-]?key|client[_-]?secret)["']?\s*[:=]\s*["'](?!\$|<|\{\{|%)[^"'\s]{12,}["']/i,
  ],
  ["password inside an address", /\b[a-z][a-z0-9+.-]*:\/\/[^/\s:@"'`$]+:(?!\$\{|<)[^/\s:@"'`$]{6,}@/i],
];
const forbiddenNames = /(?:^|\/)(?:\.env(?:\.(?!example$)[^/]*)?|[^/]+\.(?:pem|key|pfx|p12|jks|dpapi)|id_(?:rsa|ed25519))$/i;
const binary = /\.(?:png|jpe?g|webp|gif|ico|pdf|zip|gz|jar|mp4|webm|ttf|otf|woff2?|lock)$/i;

/** @returns {{file:string,line:number,what:string}[]} */
export function findSecrets(root, files) {
  const found = [];
  const add = (file, line, what) => found.push({ file, line, what });
  for (const file of files) {
    if (forbiddenNames.test(file)) add(file, 0, "a file that must never be saved in Git");
    if (binary.test(file)) continue;
    const full = path.join(root, file);
    let stat;
    try {
      stat = fs.lstatSync(full);
    } catch {
      continue;
    }
    if (!stat.isFile() || stat.size > 3_000_000) continue;
    const text = fs.readFileSync(full, "utf8");
    if (text.includes("\u0000")) continue;
    const lines = text.split("\n");
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].length > 20_000) continue;
      for (const [what, pattern] of patterns) if (pattern.test(lines[i])) add(file, i + 1, what);
    }
  }
  return found;
}

export function savedFiles(root) {
  const list = run("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: root });
  return list.out.split("\0").filter(Boolean);
}
