// The few things that AERIS asks Git.
import { run } from "./shell.mjs";

export function git(root, ...args) {
  const r = run("git", args, { cwd: root });
  if (r.code) throw new Error(`git ${args[0]}: ${(r.err || r.out).trim()}`);
  return r.out;
}
export const currentBranch = (root) => git(root, "rev-parse", "--abbrev-ref", "HEAD").trim();
export const unsaved = (root) => git(root, "status", "--porcelain").trim();
