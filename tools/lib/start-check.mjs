// "aeris start --check": starts a second AERIS under other names and ports, uses it like a person would,
// looks for the mistakes that would hurt most, and removes everything again.
import { randomBytes, randomUUID } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { restoreCheck } from "./backup.mjs";
import { called, devices, giveAccount, takeAccount } from "./devices.mjs";
import { apiAs, entrance } from "./entrance.mjs";
import { verifyHistory } from "./history.mjs";
import { newCustomer } from "./new-customer.mjs";
import { testVirus, withPlace } from "./sample-files.mjs";
import { clock, run } from "./shell.mjs";
import { administration, helpIn, matchSettings } from "./sign-in-admin.mjs";
import { signInCheck } from "./sign-in-check.mjs";
import { placeForCheck, system } from "./system.mjs";
import { visitor } from "./visitor.mjs";

export async function startCheck(root, { say = console.log, more = [] } = {}) {
  const heard = [];
  const speak = (text) => {
    heard.push(text);
    say(text);
  };
  const aeris = system(root, { ...(await placeForCheck()), say: speak });
  speak("\nStarting a second AERIS, only for this check:");
  let failed = 0;
  const step = async (title, work) => {
    const began = Date.now();
    let wrong;
    try {
      wrong = await work();
    } catch (error) {
      wrong = String(error.message ?? error);
    }
    speak(`  ${wrong ? "FAILED" : "ok    "} ${title}, ${clock(Date.now() - began)}`);
    if (wrong) {
      failed++;
      speak(String(wrong).replace(/^/gm, "         "));
    }
    return !wrong;
  };
  try {
    const wrong = await aeris.start();
    if (wrong) {
      speak(wrong);
      return 1;
    }
    const services = aeris.containers();
    const identity = (list) => list.map((c) => `${c.Id} ${c.State.StartedAt}`).sort().join();
    await step("Starting twice changes nothing", async () => {
      const again = await system(root, { project: aeris.project, ports: aeris.ports, say: () => {} }).start();
      return again ?? (identity(aeris.containers()) === identity(services) ? undefined : "Some programs were started again");
    });
    await step("Every program is an ordinary user without special rights", () => {
      const bad = services.flatMap((c) => {
        const { User } = c.Config;
        const { ReadonlyRootfs, CapDrop, SecurityOpt, Memory, Privileged } = c.HostConfig;
        const ok = User && !/^(0|root)(:|$)/.test(User) && ReadonlyRootfs && CapDrop?.includes("ALL") && SecurityOpt?.some((o) => o.startsWith("no-new-privileges")) && Memory > 0 && !Privileged;
        return ok ? [] : [c.Name.slice(1)];
      });
      return bad.length ? `Too many rights: ${bad.join(", ")}` : undefined;
    });
    await step("Only website, sign-in and backend can be reached, and only from this computer", () => {
      const open = services.flatMap((c) => Object.values(c.HostConfig.PortBindings ?? {}).flat().map((b) => ({ name: c.Config.Labels["com.docker.compose.service"], ...b })));
      const names = open.map((o) => o.name).sort().join();
      return names === "backend,backend,sign-in,website" && open.every((o) => o.HostIp === "127.0.0.1") ? undefined : JSON.stringify(open);
    });
    await step("AERIS says that it is ready, and shows numbers without names", async () => {
      const at = `http://127.0.0.1:${aeris.ports.numbers}`;
      const ready = await fetch(`${at}/health/ready`).then((r) => r.text());
      if (ready !== '{"status":"UP"}') return `The backend answered ${ready}`;
      const numbers = await fetch(`${at}/metrics`).then((r) => r.text());
      if (!numbers.includes("aeris_open_alerts")) return "The numbers are missing";
      const other = await fetch(`${at}/env`);
      if (other.status !== 401 && other.status !== 404) return `/env answered ${other.status}`;
    });
    await step("Every demo person signs in, has the right role and sees the drones", async () => {
      for (const person of aeris.own.people()) {
        const browser = visitor();
        await browser.signIn(aeris.website, person.username, person.password);
        const drones = await browser.go(`${aeris.website}/fleet`);
        if (drones.status !== 200) return `${person.username}: the fleet answered ${drones.status}`;
        const { role } = await (await apiAs(aeris, person))("GET", "/me");
        if (role !== person.role) return `${person.username} should be ${person.role}, but is ${role}`;
      }
    });
    await step("A form of the website is saved, once, and a wrong one says why", async () => {
      const { username, password } = aeris.own.people().find((p) => p.role === "OWNER");
      const browser = visitor();
      await browser.signIn(aeris.website, username, password);
      const page = `${aeris.website}/settings/fleets`;
      const key = randomBytes(16).toString("hex");
      const first = await browser.press(page, "add", key, "CHECK", "Fleet of the check");
      if (!first.ok) return `The new fleet was refused: ${first.code}`;
      const again = await browser.press(page, "add", key, "CHECK", "Fleet of the check");
      if (again.value?.id !== first.value.id) return "The same form twice made two fleets";
      const renamed = await browser.press(page, "rename", key, first.value.id, "Another name");
      if (renamed.value?.name !== "Another name") return `The new name was refused: ${renamed.code}`;
      const wrong = await browser.press(page, "add", randomBytes(16).toString("hex"), "check", "Small letters");
      return wrong.ok || wrong.field !== "code" ? `A wrong code should name its field: ${JSON.stringify(wrong)}` : undefined;
    });
    await step("The first page says what is to do, a decision makes work for the next one, and both go by themselves", async () => {
      const noor = aeris.own.people().find((p) => p.username === "noor");
      const browser = visitor();
      const toDos = async () => Number((await browser.go(`${aeris.website}/`)).text.match(/class="a-badge">(\d+)/)?.[1] ?? 0);
      await browser.signIn(aeris.website, noor.username, noor.password);
      const before = await toDos();
      const api = await apiAs(aeris, noor);
      const weak = (await api("GET", "/work-items?kind=DECISION_NEEDED")).items[0];
      const drone = weak?.where?.drone;
      if (!before || !drone) return `The work queue of the demo does not begin with a battery in a drone (${before})`;
      const decision = { route: "RECYCLE", reason: "A decision of the check", assessmentId: weak.health.assessmentId, others: [{ route: "REUSE", whyNot: "It is only a check" }] };
      const page = `${aeris.website}/parts/${weak.part.id}/decide`;
      const saved = await browser.press(page, "save", randomBytes(16).toString("hex"), decision);
      if (!saved.ok) return `The decision was refused: ${saved.code}`;
      const next = (await api("GET", "/work-items?kind=TAKE_OUT")).items.map((item) => item.part.id);
      if (!next.includes(weak.part.id)) return `Nobody is told to take the battery out of ${drone.code}`;
      const { version } = await api("GET", `/drones/${drone.id}`);
      await api("PUT", `/drones/${drone.id}/slots/${drone.slot}`, { partId: null }, { "if-match": `"${version}"` });
      const after = await toDos();
      if (after !== before - 1) return `There were ${before} to-dos, and after a decision and the swap ${after}`;
      const read = await browser.go(`${aeris.website}/decisions/${saved.value.id}`);
      if (!read.text.includes("A decision of the check") || !read.text.includes("It is only a check")) return "The page of the decision does not say why";
      const table = await browser.go(`${aeris.website}/reports/decisions.csv?year=${new Date().getFullYear()}`);
      return table.status === 200 && table.text.includes("A decision of the check") ? undefined : `The table for Excel answered ${table.status}`;
    });
    await step("A new customer gets from nothing to the first result", () => newCustomer(aeris));
    await step("A tester sends its results itself, and can do nothing else", async () => {
      const [bench] = called(devices(aeris), "Bench 2");
      const { clientId, secret } = await giveAccount(aeris, bench);
      const backend = `http://127.0.0.1:${aeris.ports.backend}`;
      const send = (word) =>
        run(process.execPath, [path.join(root, "deploy/examples/send-a-test.mjs"), "BAT-0142", "34.2"], {
          env: { AERIS_SIGN_IN: aeris.signIn, AERIS_BACKEND: backend, AERIS_DEVICE: clientId, AERIS_DEVICE_SECRET: word },
        });
      const sent = send(secret);
      if (sent.code || !sent.out.startsWith("Stored: 34.2 Ah for BAT-0142")) return `The example of docs/devices.md does not work: ${sent.out}${sent.err}`;
      const pass = async (word) => {
        const headers = { authorization: `Basic ${Buffer.from(`${clientId}:${word}`).toString("base64")}` };
        const answer = await fetch(`${aeris.signIn}/realms/aeris/protocol/openid-connect/token`, { method: "POST", headers, body: new URLSearchParams({ grant_type: "client_credentials" }) });
        return (await answer.json()).access_token;
      };
      const token = await pass(secret);
      const look = async (address) => (await fetch(`${backend}/api/v3${address}`, { headers: { authorization: `Bearer ${token}` } })).status;
      for (const address of ["/me", "/parts", "/sources", "/members"]) if ((await look(address)) !== 403) return `The tester can look at ${address}`;
      if (await pass("wrong")) return "A wrong secret opened the door";
      const { secret: next } = await giveAccount(aeris, bench);
      if (await pass(secret)) return "The old secret still works";
      if (send(next).code) return "The new secret does not work";
      await takeAccount(aeris, bench);
      if (await pass(next)) return "The account is gone and still works";
      return (await look("/me")) === 401 ? undefined : "A pass from before is still good";
    });
    const as = async (name) => {
      const { username, password } = aeris.own.people().find((p) => p.username === name);
      const browser = visitor();
      await browser.signIn(aeris.website, username, password);
      return browser;
    };
    const bring = async (browser, name, bytes) => {
      const headers = { origin: aeris.website, "content-type": "application/octet-stream", "x-file-name": name };
      const { status, text } = await browser.go(`${aeris.website}/files`, { method: "POST", headers, text: bytes });
      if (status !== 201) throw new Error(`${name} was answered with ${status}: ${text}`);
      return JSON.parse(text);
    };
    await step("A photo loses the place where it was taken, a virus is stopped, and strangers open nothing", async () => {
      const sami = await as("sami");
      const samples = path.join(root, "backend/src/main/resources/db/demo/files");
      const place = "A field that nobody should know";
      const photo = withPlace(fs.readFileSync(path.join(samples, "0a000021-0000-7000-8000-000000000003.jpg")), place);
      const stored = await bring(sami, "IMG_0001.jpg", photo);
      if (stored.state !== "CLEAN") return `The virus scanner did not look at the photo: ${stored.state}`;
      const back = await sami.go(`${aeris.website}/files/${stored.id}`);
      if (back.status !== 200 || !/^image\//.test(back.headers.get("content-type"))) return `The photo does not open: ${back.status}`;
      if (!photo.includes(place) || back.text.includes(place) || back.text.includes("Exif")) return "The photo still says where it was taken";
      if ((await bring(sami, "invoice.pdf", testVirus())).state !== "BLOCKED") return "The harmless test virus was not stopped";
      const report = `${aeris.website}/files/0a000021-0000-7000-8000-000000000001`;
      const opens = async (browser) => (await browser.go(report)).status;
      const found = [await opens(sami), await opens(await as("hana")), await opens(visitor())].join();
      return found === "200,404,401" ? undefined : `A colleague, another company and a stranger got ${found} instead of 200,404,401`;
    });
    await step("Many tests from one file come in, twice adds nothing, and the wrong file goes back as a whole", async () => {
      const sami = await as("sami");
      const page = `${aeris.website}/parts/import`;
      const table = await sami.go(`${page}/template`);
      if (table.status !== 200 || !table.text.includes("BAT-0160")) return `The table to try answered ${table.status}`;
      const file = await bring(sami, "results.csv", Buffer.from(table.text));
      const [bench] = called(devices(aeris), "Bench 2");
      const about = { fileId: file.id, sourceId: bench.id, protocol: { code: "CAP-DEMO", version: "1.0" }, timeZone: "Asia/Qatar" };
      const press = (address, button, ...content) => sami.press(address, button, randomBytes(16).toString("hex"), ...content);
      const look = async () => {
        const { ok, code, value } = await press(page, "start", about);
        if (!ok) throw new Error(`The file was refused: ${code}`);
        return value;
      };
      const says = ({ added, known, refused }) => `${added} new, ${known} known, ${refused} not added`;
      const first = await look();
      if (says(first) !== "6 new, 1 known, 5 not added") return `The table to try brings something else: ${says(first)}`;
      const one = `${page}/${first.id}`;
      const shown = (await sami.go(one)).text;
      if (!shown.includes("Did you mean 25.3 Ah?") || !shown.includes("Nothing is saved yet")) return "The page of the file does not show what is wrong";
      const added = await press(one, "confirm");
      if (!added.ok) return `Adding the tests was refused: ${added.code}`;
      const again = await look();
      if (says(again) !== "0 new, 7 known, 5 not added") return `The same file once more: ${says(again)}`;
      const back = await press(one, "takeBack", "A file of the check");
      if (!back.ok) return `Taking the file back was refused: ${back.code}`;
      const right = await look();
      return says(right) === says(first) ? undefined : `After the file was taken back, the right one brings ${says(right)}`;
    });
    await step("A label opens its battery for colleagues, strangers read only what the maker says, and a lost one opens nothing", async () => {
      const api = await apiAs(aeris, aeris.own.people().find((p) => p.username === "noor"));
      const { id } = (await api("GET", "/parts?category=BATTERY&search=BAT-0142")).items[0];
      const label = async () => (await api("GET", `/parts/${id}`)).labels[0].token;
      /** In capitals, as the code on the sticker says it. */
      const scan = (browser, token) => browser.go(`${aeris.website}/P/${token}`);
      const lost = await label();
      const sami = await as("sami");
      const colleague = await scan(sami, lost);
      if (!colleague.to?.endsWith(`/parts/${id}`)) return `A colleague came to ${colleague.to} (${colleague.status})`;
      for (const [who, browser] of [["A stranger", visitor()], ["Another company", await as("hana")]]) {
        const { status, text } = await scan(browser, lost);
        if (status !== 200 || !text.includes("This is what the maker says")) return `${who} got ${status}, and not what the maker says`;
        const found = [id, "BAT-0142", "HT-88213", "Doha Agri Drones"].filter((word) => text.includes(word));
        if (found.length) return `${who} reads ${found.join(", ")}`;
      }
      const made = await (await as("noor")).press(`${aeris.website}/parts/${id}/label`, "replace", randomBytes(16).toString("hex"), "It is lost");
      if (!made.ok) return `The new label was refused: ${made.code}`;
      for (const browser of [visitor(), sami]) {
        const { to, text } = await scan(browser, lost);
        if (to || !text.includes("This label is not in use")) return "The lost label still opens something";
      }
      return (await scan(visitor(), await label())).text.includes("This is what the maker says") ? undefined : "The new label does not work";
    });
    await step("The passport of a battery leaves for other programs, the search finds it, and nobody else gets either", async () => {
      const api = await apiAs(aeris, aeris.own.people().find((p) => p.username === "noor"));
      const { id } = (await api("GET", "/parts?category=BATTERY&search=BAT-0142")).items[0];
      const { owner, labels } = await api("GET", `/parts/${id}`);
      const noor = await as("noor");
      const page = await noor.go(`${aeris.website}/parts/${id}/passport`);
      if (page.status !== 200 || !/facts known/.test(page.text)) return `The page answered ${page.status}`;
      const file = `${aeris.website}/parts/${id}/passport/file?form=`;
      const shell = JSON.parse((await noor.go(`${file}AAS`)).text);
      if (shell.assetAdministrationShells?.[0].assetInformation.globalAssetId !== labels[0].url) return "The file is not about this battery";
      const linked = await noor.go(`${file}JSON_LD`);
      if (JSON.parse(linked.text)["@id"] !== labels[0].url || !linked.headers.get("content-disposition")?.includes(".jsonld")) return "The linked data has another name";
      const find = async (browser) => browser.go(`${aeris.website}/find?words=bat0142&organisation=${owner.id}`);
      const found = JSON.parse((await find(noor)).text);
      if (found.parts?.[0]?.id !== id) return `The search found ${found.parts?.map((x) => x.code) ?? found.code}`;
      const hana = await as("hana");
      for (const [what, { status }] of [["opened the page", await hana.go(page.url)], ["saved the file", await hana.go(`${file}AAS`)], ["used the search", await find(hana)]])
        if (status < 400) return `Another company ${what}`;
      const table = await noor.go(`${aeris.website}/reports/tests.csv?year=${new Date().getUTCFullYear()}`);
      return table.text.includes("BAT-0142") ? undefined : `The table of all tests answered ${table.status}`;
    });
    await step("A swap from the phone is stored once, never writes over somebody else, and never goes out under another name", async () => {
      const api = await apiAs(aeris, aeris.own.people().find((p) => p.username === "noor"));
      const { id } = (await api("GET", "/drones?search=AX-07")).items[0];
      const next = (await api("GET", "/parts?category=BATTERY&search=BAT-0144")).items[0];
      const now = async () => {
        const drone = await api("GET", `/drones/${id}`);
        return { ...drone, battery: drone.slots.find((slot) => slot.code === "BATTERY_PRIMARY").part?.code };
      };
      const before = await now();
      const sami = await as("sami");
      const person = JSON.parse((await sami.go(`${aeris.website}/auth/still-here`)).text).who;
      const swap = {
        ...{ kind: "swap", key: randomUUID(), organisation: before.owner.id, person, fileIds: [] },
        to: { drone: id, slot: "BATTERY_PRIMARY", seen: `${before.version}` },
        content: { partId: next.id, at: new Date().toISOString() },
      };
      /** As the outbox of a phone does it. */
      const send = async (browser, change = {}) => {
        const { status, text } = await browser.go(`${aeris.website}/send`, { json: { ...swap, ...change } });
        return { status, ...JSON.parse(text) };
      };
      const [first, again] = [await send(sami), await send(sami)];
      const after = await now();
      if (!first.ok || after.battery !== "BAT-0144") return `The swap was refused: ${first.code}`;
      if (again.value?.id !== first.value.id || after.version !== before.version + 1) return "The same swap, sent twice, was stored twice";
      const late = await send(sami, { key: randomUUID(), content: { partId: null } });
      if (late.status !== 422 || late.code !== "VERSION_CHANGED") return `Whoever has not seen the swap could write over it (${late.status})`;
      for (const [who, browser] of [["Somebody else on this phone", await as("layla")], ["Somebody who is signed out", visitor()]]) {
        const { status } = await send(browser, { key: randomUUID() });
        if (status !== 401) return `${who} sent the swap of Sami and got ${status}`;
      }
      return (await now()).battery === "BAT-0144" ? undefined : "Another battery is in the drone now";
    });
    await step("A simulated drone flies, somebody else sees it at the same moment, and its battery remembers it", async () => {
      const [sami, noor] = [await as("sami"), await as("noor")];
      const api = await apiAs(aeris, aeris.own.people().find((p) => p.username === "noor"));
      const { id } = (await api("GET", "/drones?search=AX-03")).items[0];
      const { owner, slots } = await api("GET", `/drones/${id}`);
      const organisation = owner.id;
      const battery = slots.find((slot) => slot.category === "BATTERY").part;
      const order = async (browser, order, more = {}) => {
        const { status, text } = await browser.go(`${aeris.website}/drones/${id}/flight/orders`, { json: { organisation, order, ...more } });
        return { status, ...JSON.parse(text) };
      };
      const line = await noor.listen(`${aeris.website}/drones/${id}/live?organisation=${organisation}`);
      try {
        const first = await line.next();
        if (first.name !== "flight") return `The line began with ${first.name}`;
        const started = await order(sami, "TAKE_OFF");
        if (!started.ok) return `The drone did not take off: ${started.code} ${started.mistakes?.[0]?.detail ?? ""}`;
        const seen = async (doing) => {
          for (;;) {
            const { name, data } = await line.next();
            if (name === "leg" && data.leg.doing === doing) return data;
          }
        };
        const rising = await seen("RISING");
        if (rising.pilot?.name !== "Sami Haddad") return `Noor should see who flies, and sees ${rising.pilot?.name}`;
        const late = Date.now() - Date.parse(rising.now);
        if (late > 1000) return `The news took ${late} ms`;
        await seen("HOLDING");
        if (!(await order(sami, "STEER", { forward: 1, turn: 0.5 })).ok) return "The pilot could not steer";
        if ((await seen("STEERED")).leg.motion.forward !== 5) return "It flies with another speed";
        const other = await order(noor, "STEER", { forward: 1 });
        if (other.status !== 422 || other.code !== "DRONE_CANNOT") return `Somebody else could steer (${other.status})`;
        if (!(await order(noor, "STOP")).ok) return "Somebody else could not stop it";
        await seen("STOPPED");
        if (!(await order(noor, "LAND")).ok) return "It could not land";
        await seen("LANDED");
      } finally {
        line.close();
      }
      for (let i = 0; i < 20; i++) {
        const { items } = await api("GET", `/parts/${battery.id}/evidence?limit=1`);
        if (items[0]?.kind === "FLIGHT_SUMMARY" && items[0].basis === "SIMULATED") return;
        await new Promise((next) => setTimeout(next, 250));
      }
      return "The battery does not remember the flight";
    });
    await step("A wrong password is refused", async () => {
      const outcome = await visitor().signIn(aeris.website, "khalid", "wrong-password-0").then(() => "signed in", () => "refused");
      return outcome === "refused" ? undefined : "A wrong password opened the door";
    });
    await step("Every answer tells the browser what it may do, and no other website changes anything", async () => {
      const { username, password } = aeris.own.people()[0];
      const browser = visitor();
      const page = await browser.signIn(aeris.website, username, password);
      const [script] = page.text.match(/\/_next\/static\/[^"]+\.js/) ?? [];
      const paths = ["/", "/parts", "/settings/account", "/sign-in", "/join", "/auth/still-here", "/health/ready", "/no/such/page", `/p/${"0".repeat(26)}`, script];
      const login = (await visitor().go(`${aeris.website}/auth/signin`)).to;
      for (const url of [...paths.map((p) => aeris.website + p), login, `http://127.0.0.1:${aeris.ports.backend}/api/v3/me`]) {
        const { headers } = await (url === login ? visitor() : browser).go(url);
        const policy = (headers.get("content-security-policy") ?? "").split("; ");
        for (const rule of ["default-src 'none'", "base-uri 'none'", "object-src 'none'", "frame-ancestors 'none'"])
          if (!policy.includes(rule)) return `${url} does not say ${rule}`;
        if (policy.some((rule) => /^script-src .*'unsafe-(inline|eval)'/.test(rule))) return `${url} lets foreign scripts run`;
        if (headers.get("x-content-type-options") !== "nosniff") return `${url} has no nosniff`;
        if (headers.has("access-control-allow-origin")) return `${url} lets other websites read it`;
        if (!url.includes("/_next/static/") && !/no-store/.test(headers.get("cache-control") ?? "")) return `Browsers may keep ${url}`;
      }
      for (const origin of ["https://evil.example", "null"]) {
        const { status } = await browser.go(`${aeris.website}/auth/signout`, { form: {}, headers: { origin } });
        if (status !== 403) return `A request from ${origin} was answered with ${status}`;
      }
      return (await browser.go(`${aeris.website}/auth/still-here`)).status === 200 ? undefined : "The person was signed out all the same";
    });
    await step("Requests that two programs could read in two ways are refused, and nothing is echoed", async () => {
      const raw = (port, lines) =>
        new Promise((resolve) => {
          let text = "";
          const line = net.connect(port, "127.0.0.1", () => line.end([...lines, "Connection: close", "", "0", "", ""].join("\r\n")));
          line.on("data", (piece) => (text += piece)).on("close", () => resolve(text)).on("error", () => resolve(text));
          line.setTimeout(10_000, () => line.destroy());
        });
      for (const [name, port] of [["website", aeris.ports.website], ["backend", aeris.ports.backend]]) {
        const host = `Host: localhost:${port}`;
        const two = await raw(port, ["POST /auth/signout HTTP/1.1", host, "Content-Length: 5", "Transfer-Encoding: chunked"]);
        if (!/^HTTP\/1\.1 4\d\d/.test(two)) return `The ${name} took a request with two lengths: ${two.split("\r\n")[0] || "no answer"}`;
        const trace = await raw(port, ["TRACE /parts HTTP/1.1", host, "X-Secret: do-not-repeat"]);
        if (/^HTTP\/1\.1 2/.test(trace) || trace.includes("do-not-repeat")) return `The ${name} answers TRACE`;
      }
    });
    await step("Nobody gets past the sign-in service", async () => (await signInCheck(aeris)).join("\n         ") || undefined);
    await step("The 301st request in a minute has to wait, and nobody else", async () => {
      const from = (address) => visitor().go(`${aeris.website}/sign-in`, { headers: { "x-forwarded-for": address } });
      const answers = [];
      for (let i = 0; i < 301; i++) answers.push((await from("198.51.100.7")).status);
      if (answers.slice(0, 300).some((status) => status !== 200)) return `Too early: ${answers.findIndex((s) => s !== 200) + 1}`;
      const late = await from("198.51.100.7");
      const wait = Number(late.headers.get("retry-after"));
      if (answers[300] !== 429 || late.status !== 429 || !(wait >= 1 && wait <= 60)) return `Request 301 was answered with ${answers[300]}, Retry-After ${wait}`;
      return (await from("198.51.100.8")).status === 200 ? undefined : "Somebody else had to wait too";
    });
    await step("The sign-in service follows its settings, and helps whoever forgot the password", async () => {
      const settings = JSON.parse(fs.readFileSync(path.join(aeris.folder, "made", "realm.json"), "utf8"));
      const admin = await administration(aeris);
      const lives = async () => (await admin("GET", "/realms/aeris")).accessTokenLifespan;
      if (!(await matchSettings(aeris, { ...settings, accessTokenLifespan: 240 })) || (await lives()) !== 240) return "A changed setting did not arrive";
      if (await matchSettings(aeris, { ...settings, accessTokenLifespan: 240 })) return "Nothing had changed, and everything was set again";
      const { username, password } = aeris.own.people().at(-1);
      const way = entrance(aeris);
      if (!(await way.enter(username, password)).code) return "After the change people cannot sign in";
      const word = "seven green kites over the sea";
      if (!(await helpIn(aeris, `${username}@demo.invalid`, { password: word }))) return "The person was not found by the e-mail address";
      if ((await way.enter(username, password)).code) return "The forgotten password still works";
      const { code, page, browser } = await way.enter(username, word);
      const next = page.to ? await browser.open(page.to) : page;
      return !code && next.text.includes("kc-passwd-update-form") ? undefined : "The new password should work once, and then ask for an own one";
    });
    await step("Signing out ends the session everywhere, and an old cookie opens nothing", async () => {
      const { username, password } = aeris.own.people()[0];
      const [browser, second] = [visitor(), visitor()];
      for (const one of [browser, second]) await one.signIn(aeris.website, username, password);
      const works = async (one) => (await one.go(`${aeris.website}/auth/still-here`)).status === 200;
      if (!(await works(browser)) || !(await works(second))) return "Signing in did not work";
      const before = visitor(browser.cookies()); // somebody has copied the cookies
      if (!(await works(before))) return "The copy does not work, so this check proves nothing";
      const page = await browser.open(`${aeris.website}/auth/signout`, { form: {} });
      if (!page.text.includes("You are signed out")) return `After signing out: ${page.url} (${page.status})`;
      if (await works(before)) return "The copied cookie still opens AERIS";
      if (!(await works(second))) return "The other device was signed out too";
      // The sign-in service must ask for the password again.
      const again = await browser.open(`${aeris.website}/auth/signin`);
      if (!again.text.includes("kc-form-login")) return "The sign-in service still knew the person";
      // Now the other way round: the person signs out at the sign-in service, and AERIS hears about it.
      await second.leaveAt(aeris.signIn);
      for (let i = 0; i < 20 && (await works(second)); i++) await new Promise((next) => setTimeout(next, 250));
      if (await works(second)) return "Signing out at the sign-in service did not reach AERIS";
    });
    await step("A backup brings everything back into a second, empty AERIS", async () => {
      const copy = system(root, { ...(await placeForCheck()), say: () => {} });
      const { wrong } = await restoreCheck({ aeris, copy, folder: path.join(aeris.folder, "restore-check"), say: () => {} });
      return wrong.join("\n") || undefined;
    });
    await step("A fingerprint of all histories lies outside the database, and it finds a perfect forgery", async () => {
      for (let i = 0; i < 100 && !fs.existsSync(aeris.checkpoints); i++) await new Promise((next) => setTimeout(next, 1000));
      const verify = () => {
        const said = [];
        const code = verifyHistory({ sql: aeris.sql, file: aeris.checkpoints, say: (text) => said.push(text), files: () => aeris.brokenFiles() });
        return { code, text: said.join("\n") };
      };
      const before = verify();
      if (before.code) return before.text;
      // Somebody with all rights removes the last result of a battery, and repairs the chain.
      const forged = aeris.sql(
        `SET session_replication_role = replica;
         CREATE TEMP TABLE cut AS SELECT c.asset_id, c.length, s.record_id FROM history_chain c JOIN history_seal s ON s.asset_id = c.asset_id AND s.position = c.length WHERE s.table_name = 'part_assessment' LIMIT 1;
         DELETE FROM part_assessment_evidence USING cut WHERE assessment_id = cut.record_id;
         DELETE FROM part_assessment USING cut WHERE id = cut.record_id;
         DELETE FROM history_seal s USING cut WHERE s.asset_id = cut.asset_id AND s.position = cut.length;
         UPDATE history_chain c SET length = cut.length - 1, head_sha256 = s.link_sha256 FROM cut, history_seal s WHERE c.asset_id = cut.asset_id AND s.asset_id = cut.asset_id AND s.position = cut.length - 1;
         SELECT count(*) FROM cut;`,
        { as: "postgres" },
      );
      if (forged.code || forged.out.trim() !== "1") return `The forgery itself did not work, so this proves nothing: ${forged.err || forged.out}`;
      const after = verify();
      return after.code === 1 && after.text.includes("does not fit") && after.text.includes("every record fits its seal") ? undefined : `The forgery was not found:\n${after.text}`;
    });
    await step("Starting the website again signs nobody out", async () => {
      const { username, password } = aeris.own.people()[1];
      const browser = visitor();
      await browser.signIn(aeris.website, username, password);
      const wrong = await aeris.again("website");
      if (wrong) return wrong;
      const { status } = await browser.go(`${aeris.website}/fleet`);
      return status === 200 ? undefined : `Afterwards the website answered ${status}`;
    });
    for (const [title, work] of more) await step(title, () => work(aeris));
    await step("Every program gets a new password, and people sign in as before", async () => {
      const { username, password } = aeris.own.people()[1];
      const old = Object.fromEntries(aeris.own.everySecret().map((s) => [s.name, s.value]));
      const wrong = await aeris.renewPasswords();
      if (wrong) return wrong;
      const same = aeris.own.everySecret().filter((s) => old[s.name] === s.value && !/^(password of|backup-key|alert-address|.*\.key)/.test(s.name));
      if (same.length) return `These did not change: ${same.map((s) => s.name).join(", ")}`;
      await visitor().signIn(aeris.website, username, password);
    });
    await step("No password in the settings, the logs or on the screen", () => {
      const seen = { settings: JSON.stringify(aeris.containers()), logs: aeris.logs(), screen: heard.join("\n") };
      const found = [];
      for (const { name, value } of aeris.own.everySecret()) for (const [where, text] of Object.entries(seen)) if (text.includes(value)) found.push(`${name} in the ${where}`);
      return found.length ? found.join("\n") : undefined;
    });
    await step("Stopping leaves nothing running and keeps the data", () => {
      const wrong = aeris.stop();
      if (wrong) return wrong;
      if (aeris.containers().length) return "Something still runs";
      return aeris.hasData() ? undefined : "The data is gone";
    });
  } finally {
    if (aeris.own) aeris.remove();
  }
  const left = run("docker", ["volume", "ls", "--quiet", "--filter", `name=${aeris.project}`]).out.trim();
  if (left) {
    failed++;
    speak(`  FAILED The check left something behind: ${left}`);
  }
  speak(failed ? "\nThis check failed." : "\nEverything works. The check system is removed.");
  return failed ? 1 : 0;
}
