// The private folder of AERIS on this computer: passwords, keys and what is made from them.
// It lies outside the AERIS folder, so it never reaches Git, a backup of the code or an agent.
import { randomBytes, X509Certificate } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { makeCertificates } from "./certificates.mjs";
import { newKey } from "./sealed-file.mjs";
import { run, windows } from "./shell.mjs";

export function privateFolder(project) {
  const home = os.homedir();
  const base =
    process.env.AERIS_PRIVATE_FOLDER ??
    (windows
      ? path.join(process.env.LOCALAPPDATA ?? path.join(home, "AppData", "Local"), "AERIS")
      : process.platform === "darwin"
        ? path.join(home, "Library", "Application Support", "AERIS")
        : path.join(process.env.XDG_DATA_HOME ?? path.join(home, ".local", "share"), "aeris"));
  return path.join(base, project);
}

/** Only this user (and Windows itself) may open the folder. */
function closeFolder(folder) {
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
  if (!windows) return fs.chmodSync(folder, 0o700);
  const sid = run("whoami.exe", ["/user", "/fo", "csv", "/nh"]).out.match(/S-1-[\d-]+/)?.[0];
  const done = sid && run("icacls.exe", [folder, "/inheritance:r", "/grant:r", `*${sid}:(OI)(CI)F`, "*S-1-5-18:(OI)(CI)F"]);
  if (!done || done.code) throw new Error(`The folder ${folder} could not be closed for other users of this computer.`);
}

// The folder is closed, so the files inside can be readable for the programs in Docker, which run as other users.
const put = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const next = `${file}.new`;
  fs.writeFileSync(next, text, { mode: 0o644 });
  fs.renameSync(next, file);
};
export const word = () => randomBytes(36).toString("base64url");
/** A password that a person can type: three groups without letters that look alike. About 59 random bits. */
export function typeable() {
  const letters = "abcdefghjkmnpqrstuvwxyz23456789";
  const one = () => {
    for (;;) {
      const byte = randomBytes(1)[0];
      if (byte < letters.length * 8) return letters[byte % letters.length];
    }
  };
  return Array.from({ length: 3 }, () => Array.from({ length: 4 }, one).join("")).join("-");
}

const secrets = {
  "database-admin": word,
  "database-owner": word,
  "database-app": word,
  "database-web": word,
  "database-retention": word,
  "sign-in-database": word,
  "sign-in-admin": word,
  "website-client": word,
  "website-session": () => randomBytes(32).toString("hex"),
  "backup-key": newKey,
  // Where alerts go. It can hold a password of a chat program, so it is kept like one. Empty means: only into the log.
  "alert-address": () => "",
};
/** Without these two, the accounts of the sign-in service would not fit a restored system. */
const inBackup = ["sign-in-admin", "website-client"];

/** Prepares the private folder of a new computer with what a backup holds. Everything else is made new later. */
export function restorePrivate(folder, { secrets: old, people, checkpoints }, { demo, key }) {
  if (fs.existsSync(path.join(folder, "settings.json"))) throw new Error("There is already a private folder");
  closeFolder(folder);
  for (const name of inBackup) put(path.join(folder, "secrets", name), old[name]);
  put(path.join(folder, "secrets", "backup-key"), key);
  if (demo) put(path.join(folder, "people.json"), JSON.stringify(people, null, 2));
  if (checkpoints) put(path.join(folder, "checkpoints", "history-checkpoints.jsonl"), checkpoints);
}
/** One made-up person per role, and the owner of a repair shop, who sees only what the others share. */
export const demoPeople = [
  { role: "OWNER", name: "Khalid Al-Marri", username: "khalid", id: "0a000000-0000-4000-8000-0000000000a1" },
  { role: "FLEET_MANAGER", name: "Noor Al-Ali", username: "noor", id: "0a000000-0000-4000-8000-0000000000a2" },
  { role: "TECHNICIAN", name: "Sami Haddad", username: "sami", id: "0a000000-0000-4000-8000-0000000000a3" },
  { role: "ASSESSOR", name: "Layla Mansour", username: "layla", id: "0a000000-0000-4000-8000-0000000000a4" },
  { role: "AUDITOR", name: "Omar Farouk", username: "omar", id: "0a000000-0000-4000-8000-0000000000a5" },
  { role: "OWNER", name: "Hana Saleh", username: "hana", id: "0a000000-0000-4000-8000-0000000000a6", at: "Al Wakra Drone Repair" },
];

/** What the private folder remembers, or nothing when AERIS never ran on this computer. */
export function remembered(folder) {
  const file = path.join(folder, "settings.json");
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
}

/** Opens the private folder. The first time it makes everything, later it only adds what is missing. */
export function openPrivate(folder, { demo }) {
  const at = (...parts) => path.join(folder, ...parts);
  const read = (file) => fs.readFileSync(at(file), "utf8");
  const fresh = !fs.existsSync(at("settings.json"));
  closeFolder(folder);
  if (fresh) put(at("settings.json"), JSON.stringify({ owner: randomBytes(12).toString("hex"), demo, made: new Date().toISOString() }, null, 2));
  const settings = JSON.parse(read("settings.json"));
  for (const [name, make] of Object.entries(secrets)) if (!fs.existsSync(at("secrets", name))) put(at("secrets", name), make());
  if (settings.demo && !fs.existsSync(at("people.json"))) put(at("people.json"), JSON.stringify(demoPeople.map((p) => ({ ...p, password: typeable() })), null, 2));
  // Every night the backend writes here, and it runs as another user. Nobody else gets into the closed folder around it.
  fs.mkdirSync(at("checkpoints"), { recursive: true });
  if (!windows) fs.chmodSync(at("checkpoints"), 0o777);
  const renewed = renewCertificates(at, put) && !fresh;
  return {
    folder,
    fresh,
    renewed,
    ...settings,
    secret: (name) => read(path.join("secrets", name)),
    people: () => (settings.demo ? JSON.parse(read("people.json")) : []),
    write: (file, text) => put(at("made", file), text),
    setSecret: (name, value) => put(at("secrets", name), value),
    /** Every program gets a new password. The key of the backups stays, or nobody could open the old ones. */
    renewSecrets() {
      for (const [name, make] of Object.entries(secrets)) if (!["backup-key", "alert-address", "sign-in-admin"].includes(name)) put(at("secrets", name), make());
    },
    /** Remembers a choice of the person, for example the folder for backups. */
    remember(name, value) {
      settings[name] = value;
      put(at("settings.json"), JSON.stringify(settings, null, 2));
    },
    backupFolder: settings.backupFolder ?? at("backups"),
    remembersBackups: !!settings.remembersBackups,
    /** What a new computer needs besides the databases. It goes only into the encrypted file. */
    forBackup: () => ({
      secrets: Object.fromEntries(inBackup.map((name) => [name, read(path.join("secrets", name))])),
      people: settings.demo ? JSON.parse(read("people.json")) : [],
      checkpoints: fs.existsSync(at("checkpoints", "history-checkpoints.jsonl")) ? read(path.join("checkpoints", "history-checkpoints.jsonl")) : "",
    }),
    /** Every value that must never show up anywhere else. */
    everySecret() {
      const keys = fs.readdirSync(at("certificates")).filter((name) => name.endsWith(".key"));
      return [
        ...Object.keys(secrets).map((name) => ({ name, value: read(path.join("secrets", name)) })).filter((s) => s.value),
        ...this.people().map((p) => ({ name: `password of ${p.username}`, value: p.password })),
        ...keys.map((name) => ({ name, value: read(path.join("certificates", name)).split("\n")[1] })),
      ];
    },
  };
}

/** The certificates last a year. "aeris start" makes new ones when less than a month is left. */
function renewCertificates(at, write) {
  const file = at("certificates", "ca.pem");
  if (fs.existsSync(file) && Date.parse(new X509Certificate(fs.readFileSync(file)).validTo) > Date.now() + 30 * 86_400_000) return false;
  const { ca, parts } = makeCertificates({ database: ["database"], "sign-in": ["sign-in"] });
  for (const [name, part] of Object.entries(parts)) {
    write(at("certificates", `${name}.pem`), part.certificate);
    write(at("certificates", `${name}.key`), part.key);
  }
  write(file, ca);
  return true;
}

/** The settings of the sign-in service: the file in deploy/ plus the addresses and passwords of this computer. */
export function realm(template, { website, clientSecret, people, name = "aeris" }) {
  const made = structuredClone(template);
  made.realm = name;
  const client = made.clients.find((c) => c.clientId === "aeris-website");
  client.secret = clientSecret;
  client.redirectUris = [`${website}/auth/callback`];
  client.webOrigins = [website];
  client.attributes["post.logout.redirect.uris"] = `${website}/*`;
  // Browsers also check where a form leads in the end, and signing in leads back to the website.
  const headers = made.browserSecurityHeaders; // versions before 0.1.0 have none
  if (headers) headers.contentSecurityPolicy = headers.contentSecurityPolicy.replace("form-action 'self'", `form-action 'self' ${website}`);
  made.users = people.map((p) => ({
    id: p.id,
    username: p.username,
    enabled: true,
    firstName: p.name.split(" ")[0],
    lastName: p.name.split(" ").slice(1).join(" "),
    email: `${p.username}@demo.invalid`,
    emailVerified: true,
    credentials: [{ type: "password", value: p.password, temporary: false }],
  }));
  return made;
}
