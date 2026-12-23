import type { Metadata } from "next";
import { Link } from "@/ui/link";
import { health } from "@/screens/samples";
import {
  Button,
  Caliper,
  Chip,
  Code,
  Columns,
  Done,
  Empty,
  Failed,
  Field,
  HealthBar,
  HealthChip,
  Loading,
  Message,
  Pack,
  Panel,
  Slots,
  Source,
} from "@/ui";
import { tongue } from "@/server/tongue";
import { onlyForBuilders } from "./preview";

export const metadata: Metadata = { title: "Building blocks" };

export const dynamic = "force-dynamic";
const screens = {
  "On the computer": [
    "sign-in",
    "sign-in-left",
    "sign-in-service",
    "still-there",
    "still-there-final",
    "still-there-over",
    "work-queue",
    "work-queue-more",
    "work-queue-empty",
    "work-queue-new",
    "to-do",
    "to-do-slip",
    "to-do-read",
    "to-do-given",
    "to-do-done",
    "battery",
    "battery-untested",
    "battery-doubted",
    "battery-twice",
    "battery-passport",
    "part-motor",
    "result",
    "result-old",
    "result-none",
    "history",
    "add-battery",
    "add-battery-no-model",
    "numbers",
    "numbers-read",
    "share",
    "share-first",
    "decide",
    "decide-untested",
    "decision",
    "decision-open",
    "decision-replaced",
    "decision-bought",
    "outcome",
    "lesson",
    "lesson-again",
    "lesson-answered",
    "fleet",
    "fleet-weak",
    "fleet-long",
    "fleet-nothing",
    "fleet-empty",
    "add-drone",
    "add-drone-no-model",
    "add-drones",
    "drone",
    "drone-two",
    "drone-out",
    "flight",
    "flight-ground",
    "flight-watched",
    "flight-stopped",
    "flight-low",
    "flight-landed",
    "flight-real",
    "change-drone",
    "change-drone-out",
    "drone-history",
    "changes",
    "parts",
    "parts-all",
    "parts-all-none",
    "search",
    "search-nothing",
    "load",
    "load-first",
    "import",
    "import-read",
    "import-list",
    "import-added",
    "import-row",
    "import-back",
    "models",
    "models-empty",
    "model",
    "model-shared",
    "model-empty",
    "model-new",
    "model-change",
    "drone-model",
    "drone-model-change",
    "reports",
    "reports-many",
    "reports-empty",
    "people",
    "person",
    "fleets",
    "fleets-empty",
    "devices",
    "protocols",
    "organisation",
    "shared",
    "account",
    "join",
    "invitation",
  ],
  "On the phone": [
    "scan",
    "scan-found",
    "scan-unknown",
    "scan-blocked",
    "scan-type",
    "scan-type-nothing",
    "scan-type-several",
    "phone-battery",
    "phone-battery-shelf",
    "phone-test",
    "test-not-possible",
    "phone-photo",
    "maintenance",
    "phone-drones",
    "phone-shelf",
    "phone-shelf-empty",
    "phone-first-battery",
    "phone-place",
    "phone-swap",
    "phone-swap-moved",
    "phone-swap-stopped",
    "phone-swap-out",
    "phone-waiting",
    "phone-waiting-no",
    "phone-waiting-empty",
    "passport",
    "passport-signed-in",
    "passport-elsewhere",
    "passport-unknown",
    "label",
    "label-replaced",
    "labels",
    "labels-none",
  ],
};
const colours = [
  "field",
  "field-raised",
  "paper",
  "page",
  "mark",
  "ink",
  "ink-2",
  "ink-3",
  "edge",
  "good-fill",
  "worn-fill",
  "weak-fill",
  "none-fill",
  "sim",
];

/** All building blocks and all screens, for people who build AERIS. */
export default async function Blocks() {
  onlyForBuilders();
  await tongue();
  return (
    <main id="content">
      <div className="a-head">
        <div>
          <h1 className="a-title">Building blocks</h1>
          <p className="a-lead">
            Pages are put together from these. Import them from <Code plain>@/ui</Code>. New colours, sizes
            and distances do not belong into a page.
          </p>
        </div>
      </div>
      <Columns main={1.4}>
        <div>
          {Object.entries(screens).map(([group, names]) => (
            <Panel key={group} title={group}>
              <p className="a-actions" style={{ gap: "8px 20px" }}>
                {names.map((name) => (
                  <Link key={name} href={`/ui/${name}`}>
                    {name}
                  </Link>
                ))}
              </p>
            </Panel>
          ))}
          <Panel title="What is left">
            <Caliper health={health(29.7, "2026-12-09", 0.9)} />
            <p className="a-line" style={{ marginBlock: "24px 14px" }}>
              {[96, 72, 56, null].map((p) => (
                <HealthBar key={p} health={health(p && p * 0.41)} />
              ))}
            </p>
            <p className="a-line">
              {[96, 72, 56, null].map((p) => (
                <HealthChip key={p} health={health(p && p * 0.41)} />
              ))}
              <Slots done={2} of={5} label="2 of 5" />
              {[96, 72, 56, null].map((p) => (
                <Pack key={p} percent={p} />
              ))}
            </p>
          </Panel>
          <Panel title="Where a value comes from">
            <p className="a-line">
              {(["MEASURED", "ESTIMATED", "DECLARED", "SIMULATED"] as const).map((b) => (
                <Source key={b} basis={b} />
              ))}
            </p>
          </Panel>
          <Panel title="Messages">
            <div style={{ display: "grid", gap: "10px" }}>
              <Message tone="good" title="Test saved">
                BAT-0142 has 83% left.
              </Message>
              <Message tone="worn" title="Somebody was faster">
                Sami changed this battery two minutes ago. Your text is still here.
              </Message>
              <Message tone="weak" title="Not saved: no connection to AERIS">
                Nothing is lost. Check the network, then try again.
              </Message>
            </div>
          </Panel>
        </div>
        <aside>
          <Panel title="Buttons">
            <p className="a-actions">
              <Button kind="main">Save decision</Button>
              <Button icon="bench">Add a test</Button>
              <Button kind="quiet" icon="share">
                Share
              </Button>
              <Button disabled>Not possible now</Button>
              <Button kind="main" busy>
                Save
              </Button>
            </p>
          </Panel>
          <Panel title="Inputs">
            <div style={{ display: "grid", gap: "16px" }}>
              <Field
                id="a"
                label="Capacity"
                unit="Ah"
                defaultValue="34.1"
                hint="The unit is always visible."
              />
              <Field
                id="b"
                label="Capacity"
                unit="Ah"
                defaultValue="34100"
                error="Is that in mAh? Then it is 34.1 Ah."
              />
              <Field
                id="c"
                label="Protocol"
                defaultValue="CAP-TEST 1.0"
                disabled
                hint="Set by the test device."
              />
            </div>
          </Panel>
          <Panel title="Four states of a list">
            <Loading rows={2} />
            <Empty title="No batteries yet" actions={<Button kind="main">Add a battery</Button>}>
              Add the first one by hand, or load a list from Excel.
            </Empty>
            <Failed number="7F3A-91" retry={<Button>Try again</Button>} />
            <Done title="All done">The next test is due on 4 January.</Done>
          </Panel>
          <Panel title="Colours">
            <p className="a-actions">
              {colours.map((c) => (
                <span key={c} style={{ display: "grid", gap: "4px" }}>
                  <span
                    style={{
                      width: "72px",
                      height: "40px",
                      borderRadius: "3px",
                      border: "1px solid var(--line)",
                      background: `var(--${c})`,
                    }}
                  />
                  <span className="a-note">{c}</span>
                </span>
              ))}
            </p>
            <Chip tone="none">Follows the setting of the device, light or dark</Chip>
          </Panel>
        </aside>
      </Columns>
    </main>
  );
}
