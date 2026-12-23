import type { Permission, Source } from "@/api/types";
import { text } from "@/text";
import {
  Chip,
  Code,
  Columns,
  Empty,
  Frame,
  Head,
  Panel,
  Table,
  Tabs,
  type Save,
  type State,
  type Who,
} from "@/ui";
import { daysBetween, longDay } from "@/ui/format";
import { AddDevice, ChangeDevice } from "./DeviceForms";
import { settingsTabs } from "./PeopleScreen";

export type NewDevice = {
  kind: Exclude<Source["kind"], "SIMULATOR">;
  name: string;
  maker?: string;
  model?: string;
  serialNumber?: string;
  calibrationReference?: string;
  calibratedUntil?: string;
};
export type DeviceChange = { calibrationReference?: string; calibratedUntil?: string; active?: boolean };
export type DevicesData = {
  who: Who;
  now: string;
  may: Permission[];
  sources: Source[];
  add: Save<[NewDevice], Source>;
  change: Save<[sourceId: string, change: DeviceChange], Source>;
};
const t = text.devices;

/** Is the certificate valid today? Thirty days before the end it says so. */
export function calibration(source: Source, now: string): { tone: State; says: string } | null {
  if (!source.active) return { tone: "none", says: t.off };
  if (source.kind !== "BENCH_TESTER") return null;
  const until = source.calibratedUntil;
  if (!until) return { tone: "weak", says: t.never };
  const days = daysBetween(now, `${until}T12:00:00Z`);
  if (days < 0) return { tone: "weak", says: t.ended(longDay(until, now)) };
  return days <= 30
    ? { tone: "worn", says: t.soon(longDay(until, now)) }
    : { tone: "good", says: t.until(longDay(until, now)) };
}

/** Where the values come from, and whether they can be trusted. */
export function DevicesScreen({ who, now, may, sources, add, change }: DevicesData) {
  const manage = may.includes("SETUP");
  return (
    <Frame active="settings" who={who}>
      <Head title={t.title} lead={t.lead} />
      <Tabs label={text.people.settings} tabs={settingsTabs("devices", who.preview)} />
      <Columns main={manage ? 2.2 : 0}>
        <Panel>
          {sources.length === 0 ? (
            <Empty title={t.none} level={2}>
              {t.noneWhat}
            </Empty>
          ) : (
            <Table
              label={t.title}
              columns={[
                { label: t.head.name, width: "42%" },
                { label: t.head.kind, width: "20%", extra: true },
                { label: t.head.calibrated },
                { label: text.actions.change, hidden: true, end: true },
              ]}
            >
              {sources.map((s) => {
                const state = calibration(s, now);
                return (
                  <tr key={s.id}>
                    <th scope="row">
                      {s.name}
                      <span className="a-note" style={{ display: "block", fontWeight: 400 }}>
                        {[s.maker, s.model].filter(Boolean).join(" ")}{" "}
                        {s.serialNumber && <Code plain>{s.serialNumber}</Code>}
                        {s.sendsItself && <span style={{ display: "block" }}>{t.itself}</span>}
                      </span>
                    </th>
                    <td className="a-extra">{t.kinds[s.kind]}</td>
                    <td>{state && <Chip tone={state.tone}>{state.says}</Chip>}</td>
                    <td className="a-end">
                      {manage && s.kind !== "SIMULATOR" && <ChangeDevice source={s} change={change} />}
                    </td>
                  </tr>
                );
              })}
            </Table>
          )}
        </Panel>
        {manage && (
          <aside>
            <Panel title={t.add}>
              <AddDevice add={add} />
            </Panel>
            <Panel title={t.cable}>
              <p className="a-note">{t.cableWhat}</p>
            </Panel>
          </aside>
        )}
      </Columns>
    </Frame>
  );
}
