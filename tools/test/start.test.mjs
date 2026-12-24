// The parts of "aeris start" that work without Docker. The whole of it is tried by "aeris start --check".
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash, createPrivateKey, createPublicKey, pbkdf2Sync, X509Certificate } from "node:crypto";
import { once } from "node:events";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { makeCertificates } from "../lib/certificates.mjs";
import { called } from "../lib/devices.mjs";
import { demoPeople, openPrivate, realm } from "../lib/private.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const temporary = () => fs.mkdtempSync(path.join(os.tmpdir(), "aeris private-"));

test("Certificates fit their part, end after a year, and nobody can make another one", () => {
  const { ca, parts, ...rest } = makeCertificates({ database: ["database"], "sign-in": ["sign-in", "localhost"] });
  assert.deepEqual(rest, {}, "the key of the certificate office is not handed out");
  const office = new X509Certificate(ca);
  assert.ok(office.ca && office.verify(office.publicKey));
  for (const [name, part] of Object.entries(parts)) {
    const own = new X509Certificate(part.certificate);
    assert.ok(own.checkIssued(office) && own.verify(office.publicKey) && !own.ca);
    assert.ok(own.checkHost(name) && !own.checkHost("example.com"));
    assert.ok(Math.abs(Date.parse(own.validTo) - Date.now() - 365 * 86_400_000) < 60_000);
    const key = createPublicKey(createPrivateKey(part.key));
    assert.equal(key.export({ type: "spki", format: "pem" }), own.publicKey.export({ type: "spki", format: "pem" }));
  }
  assert.ok(new X509Certificate(parts["sign-in"].certificate).checkHost("localhost"));
});

test("The private folder is made once, is closed, and keeps its passwords", () => {
  const folder = path.join(temporary(), "aeris");
  const first = openPrivate(folder, { demo: true });
  assert.ok(first.fresh);
  if (process.platform !== "win32") assert.equal(fs.statSync(folder).mode & 0o777, 0o700);
  const secrets = first.everySecret();
  assert.equal(new Set(secrets.map((s) => s.value)).size, secrets.length, "every secret is different");
  for (const { name, value } of secrets) assert.ok(value.length >= 14, name);
  assert.match(first.secret("website-session"), /^[0-9a-f]{64}$/);
  assert.equal(first.people().length, demoPeople.length);
  const again = openPrivate(folder, { demo: false });
  assert.ok(!again.fresh && again.demo, "the first choice stays");
  assert.deepEqual(again.everySecret(), secrets);
});

test("Certificates that end within a month are replaced, and the programs must read them again", () => {
  const folder = path.join(temporary(), "aeris");
  assert.ok(!openPrivate(folder, { demo: true }).renewed);
  const file = path.join(folder, "certificates", "ca.pem");
  fs.writeFileSync(file, makeCertificates({ database: ["database"] }, { days: 20 }).ca);
  assert.ok(openPrivate(folder, { demo: true }).renewed);
  assert.ok(Date.parse(new X509Certificate(fs.readFileSync(file)).validTo) > Date.now() + 300 * 86_400_000);
});

test("An empty AERIS has no demo people", () => {
  assert.deepEqual(openPrivate(path.join(temporary(), "aeris"), { demo: false }).people(), []);
});

test("A test device is found by its name, or by its number in the list", () => {
  const list = [{ id: "a", name: "Bench 1" }, { id: "b", name: "Bench 2" }, { id: "c", name: "bench 1" }, { id: "d", name: "7" }];
  const ids = (name) => called(list, name).map((d) => d.id).join();
  assert.deepEqual(["bench 2", " Bench 1 ", "2", "7", "5", "0", "Bench"].map(ids), ["b", "a,c", "b", "d", "", "", ""]);
});

test("The sign-in service knows only the website, and the demo people", () => {
  const template = JSON.parse(read("deploy/sign-in/realm.json"));
  assert.ok(!template.users && !JSON.stringify(template).includes('"secret"'), "the file in Git holds no person and no password");
  const people = demoPeople.map((p) => ({ ...p, password: `pass-${p.username}` }));
  const made = realm(template, { website: "http://localhost:3206", clientSecret: "client word", people });
  const [client, ...others] = made.clients;
  assert.equal(others.length, 0);
  assert.deepEqual(client.redirectUris, ["http://localhost:3206/auth/callback"]);
  assert.equal(client.attributes["pkce.code.challenge.method"], "S256");
  assert.ok(!client.publicClient && !client.implicitFlowEnabled && !client.directAccessGrantsEnabled && !client.fullScopeAllowed);
  assert.ok(made.bruteForceProtected && made.revokeRefreshToken);
  // Signatures with 128 bits of security, and pages that run no script of their own and stand in no frame.
  assert.equal(made.defaultSignatureAlgorithm, "ES256");
  assert.deepEqual(made.components["org.keycloak.keys.KeyProvider"].map((k) => k.providerId), ["ecdsa-generated", "hmac-generated", "aes-generated"]);
  const policy = made.browserSecurityHeaders.contentSecurityPolicy.split("; ");
  for (const rule of ["default-src 'none'", "base-uri 'none'", "object-src 'none'", "frame-ancestors 'none'", "form-action 'self' http://localhost:3206"])
    assert.ok(policy.includes(rule), rule);
  // Only two scripts may stand in a page. They keep a button from being pressed twice, and Keycloak's forms carry them.
  const word = (text) => `'sha256-${createHash("sha256").update(text).digest("base64")}'`;
  assert.ok(policy.includes(`script-src 'self' 'unsafe-hashes' ${word("login.disabled = true; return true;")} ${word("confirmLogout.disabled = true; return true;")}`));
  // AERIS ends a session after one hour without use and after twelve hours. The sign-in service waits a little longer,
  // so only AERIS decides, and nobody is thrown out early.
  assert.ok(made.ssoSessionIdleTimeout > 3600 && made.ssoSessionIdleTimeout <= 1.5 * 3600);
  assert.ok(made.ssoSessionMaxLifespan > 12 * 3600 && made.ssoSessionMaxLifespan <= 13 * 3600);
  assert.deepEqual([...new Set(demoPeople.map((p) => p.role))].sort(), ["ASSESSOR", "AUDITOR", "FLEET_MANAGER", "OWNER", "TECHNICIAN"]);
  assert.equal(made.users.length, demoPeople.length);
});

test("Passwords that are easy to guess are on the list, also the ones made of our own words", () => {
  const list = path.join(temporary(), "known.txt");
  assert.equal(spawnSync(process.execPath, [path.join(root, "deploy/sign-in/passwords/make-list.mjs"), list]).status, 0);
  const known = new Set(fs.readFileSync(list, "utf8").split("\n"));
  for (const bad of ["123456789012", "qwertyuiop12", "aerisbattery", "aeris-battery-2027", "drone drone 1", "password2026!"]) assert.ok(known.has(bad), bad);
  assert.ok(known.size > 45_000 && ![...known].some((word) => /[A-Z@]/.test(word)));
  assert.match(read("deploy/sign-in/realm.json"), /length\(12\).*maxLength\(128\) and passwordBlacklist\(known\.txt\)/);
  assert.match(read("deploy/sign-in/start.sh"), /blacklists-path=\/aeris\/passwords/);
});

test("Every demo person has the same account, name and role in the sample records", () => {
  const sql = read("backend/src/main/resources/db/demo/R__demo_organisation.sql");
  for (const { id, name, username, role } of demoPeople) {
    const person = sql.match(new RegExp(`\\('([0-9a-f-]{36})', '[^']+', '${id}', '${name}', '${username}@demo\\.invalid'\\)`))?.[1];
    assert.ok(person, name);
    assert.match(sql, new RegExp(`'[0-9a-f-]{36}', '${person}', '${role}'\\)`), name);
  }
});

test("Every program in compose.yaml is careful", () => {
  const text = read("deploy/compose.yaml");
  const services = text.slice(text.indexOf("\nservices:"), text.indexOf("\nnetworks:")).split(/\n(?=  [a-z-]+:\n)/).slice(1);
  assert.deepEqual(services.map((s) => s.match(/^ {2}([a-z-]+):/)[1]), ["database", "sign-in", "scanner", "backend", "website"]);
  for (const s of services) {
    assert.match(s, /<<: \*careful/);
    assert.match(s, /mem_limit/);
    assert.match(s, /healthcheck/);
    if (!s.includes("build:")) assert.match(s, /image: \S+@sha256:[0-9a-f]{64}/);
    for (const port of s.matchAll(/"([^"]+)"\]?$/gm)) if (/ports:/.test(s) && /:\d+$/.test(port[1])) assert.match(port[1], /^127\.0\.0\.1:/);
  }
  for (const rule of ["read_only: true", "cap_drop: [ALL]", "no-new-privileges:true"]) assert.ok(text.includes(rule), rule);
  for (const [, name] of text.matchAll(/^ {6}([A-Z_]*(?:PASSWORD|SECRET|KEY)[A-Z_]*):/gm)) assert.match(name, /_FILE$/, `${name} belongs into a file`);
  // The scanner opens what strangers send. It never stands in a network with the database.
  const scanner = services.find((s) => s.startsWith("  scanner:"));
  assert.match(scanner, /networks: \[scanning\]/);
  assert.deepEqual(services.filter((s) => /networks: \[[^\]]*scanning/.test(s)).map((s) => s.match(/^ {2}([a-z-]+):/)[1]), ["scanner", "backend"]);
  for (const file of ["deploy/backend/Dockerfile", "deploy/website/Dockerfile", "deploy/sign-in/Dockerfile"])
    for (const [line] of read(file).matchAll(/^FROM .*$/gm)) assert.match(line, /@sha256:[0-9a-f]{64}/, `${file}: ${line}`);
});

test("the backend is built with the same Maven and the same Java, in Docker and outside of it", () => {
  const [, inside, java] = read("deploy/backend/Dockerfile").match(/^FROM maven:([\d.]+)-eclipse-temurin-(\d+)-/m);
  const [, outside] = read("backend/.mvn/wrapper/maven-wrapper.properties").match(/apache-maven-([\d.]+)-bin/);
  assert.equal(inside, outside);
  assert.equal(java, read("backend/pom.xml").match(/<java\.version>(\d+)</)[1]);
  assert.match(read("deploy/backend/Dockerfile"), new RegExp(`^FROM eclipse-temurin:${java}-`, "m"));
});

test("Every program gets its own passwords and no others", () => {
  const text = read("deploy/compose.yaml");
  const services = text.slice(text.indexOf("\nservices:"), text.indexOf("\nnetworks:")).split(/\n(?=  [a-z-]+:\n)/).slice(1);
  const known = ["database-admin", "database-owner", "database-app", "database-web", "database-retention", "sign-in-database", "sign-in-admin", "website-client", "website-session", "alert-address"];
  const gets = Object.fromEntries(
    services.map((s) => {
      const list = s.slice(s.search(/^ {4}secrets:/m)).split(/^ {4}(?=networks:)/m)[0];
      return [s.match(/^ {2}([a-z-]+):/)[1], known.filter((name) => new RegExp(`\\b${name}\\b(?!\\.)`).test(list))];
    }),
  );
  assert.deepEqual(gets, {
    database: ["database-admin"],
    scanner: [],
    "sign-in": ["sign-in-database", "sign-in-admin"],
    backend: ["database-owner", "database-app", "database-retention", "alert-address"],
    website: ["database-web", "website-client", "website-session", "alert-address"],
  });
  // The realm holds the secret of the website, because the sign-in service must know it too.
  assert.match(services[1], /realm\.json/);
});

test("No program setting in Git holds a password", () => {
  const settings = read("backend/src/main/resources/application.properties");
  assert.ok(!/password|datasource\.(?:url|username)/i.test(settings.replace(/^#.*$/gm, "")));
});

/** Runs the real command with a stand-in for Docker. */
function aeris(mode, ...args) {
  const docker = mode === "missing" ? ["aeris-no-such-program"] : [process.execPath, path.join(here, "fake-docker.mjs"), mode];
  const env = { ...process.env, AERIS_DOCKER: JSON.stringify(docker), AERIS_PRIVATE_FOLDER: temporary(), NODE_TEST_CONTEXT: undefined };
  const r = spawnSync(process.execPath, [path.join(root, "tools/aeris.mjs"), ...args], { encoding: "utf8", env });
  return { code: r.status, out: r.stdout + r.stderr };
}
for (const [mode, expected] of [
  ["missing", /needs Docker Desktop[\s\S]*winget install/],
  ["stopped", /Docker Desktop is not running/],
  ["windows", /Switch to Linux containers/],
  ["stranger", /did not make/],
  ["lost", /earlier AERIS is still there/],
])
  test(`aeris start with Docker "${mode}" says what to do`, () => {
    const r = aeris(mode, "start");
    assert.equal(r.code, 1);
    assert.match(r.out, expected);
  });

test("Whoever stops a check in the middle keeps no second AERIS", { skip: process.platform === "win32" }, async () => {
  const [folder, lines] = [temporary(), path.join(temporary(), "lines")];
  const env = { ...process.env, AERIS_DOCKER: JSON.stringify([process.execPath, path.join(here, "fake-docker.mjs"), "slow"]), AERIS_DOCKER_LINES: lines, AERIS_PRIVATE_FOLDER: folder, NODE_TEST_CONTEXT: undefined };
  const child = spawn(process.execPath, [path.join(root, "tools/aeris.mjs"), "start", "--check"], { env });
  const ended = once(child, "close");
  const said = () => (fs.existsSync(lines) ? fs.readFileSync(lines, "utf8") : "");
  while (!/ build$/m.test(said()) && child.exitCode === null) await new Promise((next) => setTimeout(next, 50));
  assert.deepEqual(fs.readdirSync(folder).map((name) => name.replace(/-[0-9a-f]+$/, "")), ["aeris-check"]);
  child.kill("SIGINT");
  assert.deepEqual(await ended, [130, null]);
  assert.match(said(), /--project-name aeris-check-[0-9a-f]+ down --volumes/);
  assert.deepEqual(fs.readdirSync(folder), [], "its passwords are gone, too");
});

test("A port that is already used is named", async (t) => {
  const server = net.createServer();
  const free = await new Promise((next) => server.once("error", () => next(false)).listen(3206, "127.0.0.1", () => next(true)));
  if (free) t.after(() => server.close());
  const r = aeris("empty", "start");
  assert.equal(r.code, 1);
  assert.match(r.out, /Port 3206 is already used by another program, and the website/);
});

test("Stopping and asking for passwords before the first start does no harm", () => {
  assert.match(aeris("empty", "stop").out, /not running/);
  const r = aeris("empty", "password");
  assert.equal(r.code, 1);
  assert.match(r.out, /Start AERIS first/);
});

test("A backup never goes over an AERIS that has data", () => {
  const r = aeris("lost", "restore", "some.backup");
  assert.equal(r.code, 1);
  assert.match(r.out, /already an AERIS with data[\s\S]*Nothing|already an AERIS with data[\s\S]*remove it yourself/);
  assert.match(aeris("empty", "restore").out, /Type:.*restore <file>/);
  assert.match(aeris("empty", "backup").out, /Start AERIS first/);
  assert.match(aeris("empty", "health").out, /Start AERIS first/);
});

test("Every alert has its place in docs/operations.md", () => {
  const page = read("docs/operations.md");
  const rules = [...read("backend/src/main/java/aeris/operations/application/Rules.java").matchAll(/rule\(\s*"([a-z-]+)"|return "([a-z-]+)";/g)].map((m) => m[1] ?? m[2]);
  rules.push(read("website/src/server/watch.ts").match(/const rule = "([a-z-]+)"/)[1]);
  assert.ok(rules.length >= 7, rules.join());
  for (const rule of rules) assert.match(page, new RegExp(`^### ${rule}$`, "m"));
});
