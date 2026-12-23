import { Fragment } from "react";
import type { HistoryEntry, Integrity } from "@/api/types";
import { text } from "@/text";
import {
  ButtonLink,
  Columns,
  Empty,
  Frame,
  Head,
  Icon,
  Line,
  Panel,
  Table,
  Tabs,
  TopBar,
  type Who,
} from "@/ui";
import { Link } from "@/ui/link";
import { amount, clock, longDay, shortDay } from "@/ui/format";
import { brokenHistory } from "./battery-facts";
import { settingsTabs } from "./PeopleScreen";

export type HistoryData = {
  who: Who;
  now: string;
  /** The battery, the drone, or the organisation around them. */
  of: { kind: "part" | "drone"; id: string; code: string } | { kind: "organisation" };
  entries: HistoryEntry[];
  /** Where the older ones start, when there are more. */
  next: string | null;
  /** This is not the first page. */
  older: boolean;
  /** Only batteries and drones have seals. */
  integrity?: Integrity;
};
const t = text.history;

/**
 * Everything that ever happened to one battery or one drone, with who did it and its place in the sealed history. Or what
 * changed in the organisation.
 */
export function HistoryScreen({ who, now, of, entries, next, older, integrity }: HistoryData) {
  const own = of.kind === "organisation";
  const place = own ? "settings" : of.kind === "part" ? "parts" : "fleet";
  const base = own ? "/settings/changes" : `/${of.kind}s/${of.id}`;
  const address = own ? base : `${base}/history`;
  return (
    <Frame active={place} who={who}>
      {own ? (
        <>
          <Head title={t.ofOrganisation} lead={t.ofOrganisationLead} />
          <Tabs label={text.people.settings} tabs={settingsTabs("changes")} />
        </>
      ) : (
        <>
          <TopBar
            path={[
              { label: text.places[place], href: `/${place}` },
              { label: of.code, href: base },
              { label: t.path },
            ]}
          />
          <Head title={t.title(of.code)} lead={t.lead} />
        </>
      )}
      <Columns main={0}>
        <Panel>
          {integrity && (
            <ul className="a-lines">
              <Line
                icon={integrity.intact ? "seal" : "alert"}
                tone={integrity.intact ? undefined : "weak"}
                title={integrity.intact ? text.battery.intact : text.battery.broken}
              >
                {integrity.intact
                  ? text.battery.records(integrity.records, longDay(integrity.checkedAt, now))
                  : brokenHistory(integrity)}
              </Line>
            </ul>
          )}
          {entries.length === 0 ? (
            <Empty title={t.empty} />
          ) : (
            <Table
              label={own ? t.ofOrganisation : t.all}
              columns={[
                { label: t.head.when, width: "17%" },
                { label: t.head.what },
                { label: t.head.who, width: "24%", extra: !own },
                ...(integrity ? [{ label: t.head.seal, width: "10%", end: true, extra: true }] : []),
              ]}
            >
              {entries.map((e) => (
                <tr key={e.id}>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <strong>{shortDay(e.at, now)}</strong> <span className="a-soft">{clock(e.at)}</span>
                  </td>
                  <td>
                    <Happened entry={e} kind={of.kind} />
                  </td>
                  <td className={own ? "a-soft" : "a-extra a-soft"}>{doneBy(e, who.organisationId)}</td>
                  {integrity && (
                    <td
                      className="a-extra a-end a-soft a-number"
                      title={e.sealPosition == null ? t.noSeal : t.seal(e.sealPosition)}
                    >
                      {e.sealPosition != null && amount(e.sealPosition)}
                    </td>
                  )}
                </tr>
              ))}
            </Table>
          )}
          {(next || older) && (
            <div className="a-actions" style={{ paddingBlock: "20px 8px" }}>
              {next && (
                <ButtonLink icon="down" href={`${address}?from=${encodeURIComponent(next)}`}>
                  {t.earlier}
                </ButtonLink>
              )}
              {older && (
                <ButtonLink kind="quiet" href={address}>
                  {t.newest}
                </ButtonLink>
              )}
            </div>
          )}
        </Panel>
      </Columns>
    </Frame>
  );
}

/** The newest entries, small, on the page of a drone or a part. Below them: whether anybody changed something. */
export function Events({
  history,
  integrity,
  now,
  who,
  kind,
}: Pick<HistoryData, "now" | "who"> & {
  history: HistoryEntry[];
  integrity: Integrity;
  kind: "part" | "drone";
}) {
  return (
    <ol className="a-lines">
      {history.map((h) => (
        <li className="s-event" key={h.id}>
          <strong className="a-number">{shortDay(h.at, now)}</strong>
          <div>
            <p>
              <Happened entry={h} kind={kind} />
            </p>
            <p className="a-note">{doneBy(h, who.organisationId)}</p>
          </div>
        </li>
      ))}
      <li className="a-line-icon a-note" style={{ alignItems: "center" }}>
        <Icon name={integrity.intact ? "seal" : "alert"} size={19} />
        <span>
          {integrity.intact
            ? text.drone.intact(longDay(integrity.checkedAt, now))
            : `${text.battery.broken}. ${brokenHistory(integrity)}`}
        </span>
      </li>
    </ol>
  );
}

/** The person of the own organisation, the name of another one, or nobody we may name. */
const doneBy = (entry: HistoryEntry, organisationId: string) =>
  entry.organisation?.id === organisationId
    ? (entry.person?.name ?? entry.organisation.name)
    : (entry.organisation?.name ?? text.history.before);

/**
 * One entry in words. In the history of a drone, the code of the battery leads to the battery, and the other way round. A
 * code never breaks at its dash.
 */
function Happened({ entry, kind }: { entry: HistoryEntry; kind: HistoryData["of"]["kind"] }) {
  const other = kind === "drone" ? entry.part : entry.drone;
  const link = other && (
    <Link href={`/${kind === "drone" ? "parts" : "drones"}/${other.id}`}>
      <span className="a-whole">{other.code}</span>
    </Link>
  );
  const pieces = entry.text.split(/([A-Z]{2,}-\d+)/);
  return (
    <>
      {pieces.map((piece, i) =>
        i % 2 === 0 ? (
          piece
        ) : piece === other?.code ? (
          <Fragment key={i}>{link}</Fragment>
        ) : (
          <span key={i} className="a-whole">
            {piece}
          </span>
        ),
      )}
      {link && !pieces.includes(other.code) && (
        <>
          {t.inside} {link}
        </>
      )}
      {entry.type === "DECIDED" && (
        <>
          {" "}
          <Link href={`/decisions/${entry.id}`}>{t.whole}</Link>
        </>
      )}
    </>
  );
}
