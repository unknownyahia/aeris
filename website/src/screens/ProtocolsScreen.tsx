import type { Permission, Protocol } from "@/api/types";
import { text } from "@/text";
import { Chip, Code, Columns, Frame, Head, Panel, Tabs, type Save, type State, type Who } from "@/ui";
import { longDay } from "@/ui/format";
import { settingsTabs } from "./PeopleScreen";
import { SignProtocol } from "./ProtocolForm";

export type ProtocolsData = {
  who: Who;
  now: string;
  may: Permission[];
  protocols: Protocol[];
  activate: Save<[protocolId: string, reviewedBy: string, reviewedOn: string], Protocol>;
};
/** The parts of a protocol that people want to read. See docs/battery-test-protocol.md. */
type Body = {
  dischargeRate?: number;
  dischargeRateTolerance?: number;
  startTemperatureC?: { minimum: number; maximum: number };
  requires?: string[];
  asksFor?: string[];
  demoOnly?: boolean;
};
const t = text.protocols;
const tones: Record<Protocol["status"], State> = { ACTIVE: "good", DRAFT: "worn", RETIRED: "none" };

/** The written methods, and who has checked them. */
export function ProtocolsScreen({ who, now, may, protocols, activate }: ProtocolsData) {
  return (
    <Frame active="settings" who={who}>
      <Head title={t.title} lead={t.lead} />
      <Tabs label={text.people.settings} tabs={settingsTabs("protocols")} />
      {protocols.map((p) => {
        const body = p.body as Body;
        const sign = p.status === "DRAFT" && may.includes("SETUP");
        const values = [...(body.requires ?? []), ...(body.asksFor ?? [])];
        return (
          <Columns key={`${p.code} ${p.version}`} main={sign ? 2.2 : 0}>
            <Panel
              title={p.title}
              right={
                <Chip tone={tones[p.status]} large>
                  {t.status[p.status]}
                </Chip>
              }
            >
              <p style={{ marginBlock: "var(--space-2) var(--space-5)" }}>
                <Code plain>{`${p.code} ${p.version}`}</Code>
                {body.demoOnly && <span className="a-soft">{text.comma + t.demo.toLowerCase()}</span>}
              </p>
              {p.status === "DRAFT" && <p style={{ marginBottom: "var(--space-5)" }}>{t.draft}</p>}
              <dl className="a-lines">
                {values.length > 0 && (
                  <div>
                    <dt className="a-note">{t.needs}</dt>
                    <dd className="a-strong">{text.listed(...values.map((v) => text.properties[v] ?? v))}</dd>
                  </div>
                )}
                {body.startTemperatureC && (
                  <div>
                    <dt className="a-note">{t.start}</dt>
                    <dd className="a-strong">
                      {t.range(body.startTemperatureC.minimum, body.startTemperatureC.maximum)}
                    </dd>
                  </div>
                )}
                {body.dischargeRate != null && (
                  <div>
                    <dt className="a-note">{t.current}</dt>
                    <dd>
                      <strong className="a-strong">
                        {t.share(body.dischargeRate, body.dischargeRateTolerance)}
                      </strong>
                      <span className="a-soft">{text.comma + t.example(41, body.dischargeRate)}</span>
                    </dd>
                  </div>
                )}
              </dl>
              {p.reviewedBy && p.reviewedOn && (
                <p style={{ marginTop: "var(--space-4)" }}>
                  {t.reviewed(p.reviewedBy, longDay(p.reviewedOn, now))}
                </p>
              )}
            </Panel>
            {sign && (
              <aside>
                <Panel title={t.sign}>
                  <SignProtocol id={`${p.code}:${p.version}`} today={now.slice(0, 10)} activate={activate} />
                </Panel>
              </aside>
            )}
          </Columns>
        );
      })}
    </Frame>
  );
}
