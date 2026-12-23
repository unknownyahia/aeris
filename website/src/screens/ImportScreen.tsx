import type { Import, ImportRow, NewBatteries, PartType, Permission } from "@/api/types";
import { text } from "@/text";
import {
  Code,
  Columns,
  Empty,
  fileAddress,
  Frame,
  Head,
  HealthBar,
  Icon,
  Message,
  Panel,
  Table,
  Tally,
  TopBar,
  type Save,
  type Who,
} from "@/ui";
import { amount, clock, clockName, longDay, measured, tolerance, shortDay, withUnit } from "@/ui/format";
import { Link } from "@/ui/link";
import { ImportBack } from "./ImportBack";
import { ImportConfirm } from "./ImportConfirm";
import { ImportUnknown } from "./ImportUnknown";

export type ImportData = {
  who: Who;
  now: string;
  may: Permission[];
  /** GET /imports/{id}?result=…&cursor=… */
  load: Import;
  /** Which rows are shown, and whether this is not the first page of them. */
  show?: ImportRow["result"];
  later?: boolean;
  /** The row that somebody came for, from the page of a battery. */
  mark?: number;
  /** The day until which the device is calibrated. */
  calibratedUntil: string | null;
  /** Battery models for the unknown ones, the most frequent first. */
  models: Pick<PartType, "id" | "name">[];
  /** POST /imports/{id}/confirmation */
  confirm: Save<[], Import>;
  /** POST /imports/{id}/withdrawal */
  takeBack: Save<[reason: string], Import>;
  /** POST /imports/{id}/batteries */
  register: Save<[batteries: NewBatteries], Import>;
};
const t = text.loaded;
const signs = { ADD: "plus", KNOWN: "check", REFUSED: "alert" } as const;
const tones = { ADD: "a-good a-tone", KNOWN: "a-note", REFUSED: "a-weak a-tone" };
const units: Record<string, string> = { DISCHARGE_CAPACITY: "Ah", PACK_RESISTANCE: "mΩ" };

const headOf = (load: Import, now: string): { title: string; lead: string } => {
  if (load.takenBack)
    return {
      title: t.backTitle,
      lead: t.backLead(load.takenBack.person.name, longDay(load.takenBack.at, now), load.takenBack.reason),
    };
  if (load.status === "DONE")
    return {
      title: t.doneTitle(load.added),
      lead: t.doneLead(load.finishedBy?.name ?? "", longDay(load.finishedAt!, now)),
    };
  return load.onlyBatteries
    ? { title: t.listTitle(load.unknown.length), lead: t.listLead }
    : { title: t.title(load.added), lead: t.lead };
};
/** Everybody takes the own file back for a day, and whoever corrects tests also those of others. */
const mayTakeBack = (load: Import, who: Who, may: Permission[], now: string) =>
  load.status === "DONE" &&
  (may.includes("EVIDENCE_CORRECT") ||
    (may.includes("EVIDENCE_ADD") &&
      load.finishedBy?.id === who.personId &&
      Date.parse(now) - Date.parse(load.finishedAt!) < 86_400_000));

/** What is in a file, row by row: before anything is saved, and afterwards what came of it. */
export function ImportScreen(data: ImportData) {
  const { who, now, may, load, show, later, mark, calibratedUntil, models } = data;
  const base = `/parts/import/${load.id}`;
  const preview = load.status === "PREVIEW";
  const { title, lead } = headOf(load, now);
  const { reading } = load;
  return (
    <Frame active="parts" who={who}>
      <TopBar
        path={[
          { label: text.places.parts, href: "/parts" },
          { label: text.load.title, href: "/parts/import" },
          { label: load.fileName },
        ]}
      />
      <Head title={title} lead={lead} />
      <div className="s-below-head">
        <Tally
          parts={[
            {
              tone: load.takenBack ? "none" : "good",
              dashed: !!load.takenBack,
              count: load.added,
              label: load.takenBack ? t.counts.gone : preview ? t.counts.add : t.counts.added,
              href: `${base}?show=ADD`,
            },
            { tone: "none", count: load.known, label: t.counts.known, href: `${base}?show=KNOWN` },
            { tone: "weak", count: load.refused, label: t.counts.refused, href: `${base}?show=REFUSED` },
          ]}
        />
      </div>
      <Columns main={2.6}>
        <Panel
          title={show ? (show === "ADD" && !preview ? t.ADDED : t[show]) : t.rows}
          right={show && <Link href={base}>{t.all(load.read)}</Link>}
        >
          {load.rows.length === 0 ? (
            <Empty title={t.noRows} />
          ) : (
            <Table
              label={load.fileName}
              columns={[
                { label: t.head.row, width: "6%", extra: true },
                { label: t.head.battery, width: "14%" },
                ...(load.onlyBatteries
                  ? []
                  : [
                      { label: t.head.tested, width: "14%", extra: true },
                      { label: t.head.result, width: "15%" },
                      { label: t.head.left, width: "19%", extra: true },
                    ]),
                { label: t.head.here },
              ]}
            >
              {load.rows.map((row) => (
                <Row
                  key={row.row}
                  {...{ row, now, preview }}
                  marked={row.row === mark}
                  sample={who.sample}
                  list={load.onlyBatteries}
                />
              ))}
            </Table>
          )}
          {(load.next || later) && (
            <p className="s-pages s-after-lines">
              {later && (
                <Link className="a-link" href={show ? `${base}?show=${show}` : base}>
                  {t.first}
                </Link>
              )}
              {load.next && (
                <Link
                  className="a-link a-strong"
                  href={`${base}?${new URLSearchParams({ ...(show ? { show } : {}), after: load.next })}`}
                >
                  {t.more}
                </Link>
              )}
            </p>
          )}
        </Panel>
        <aside>
          {may.includes("EVIDENCE_ADD") && !load.onlyBatteries && !load.takenBack && (
            <ImportConfirm
              key="confirm"
              preview={preview}
              confirm={data.confirm}
              count={load.added}
              batteries={load.batteries}
            />
          )}
          {load.takenBack && load.takenBack.kept > 0 && (
            <Message tone="worn" title={t.kept(load.takenBack.kept)} />
          )}
          {preview && load.unknown.length > 0 && (
            <ImportUnknown
              key="unknown"
              models={models}
              register={data.register}
              unknown={load.unknown}
              list={load.onlyBatteries}
              mayRegister={may.includes("ASSET_ADD")}
            />
          )}
          <Panel title={t.file}>
            <dl className="s-file">
              {(
                [
                  [
                    t.name,
                    <a key="file" className="a-link" href={fileAddress(load.fileId)}>
                      {load.fileName}
                    </a>,
                  ],
                  load.source && [
                    t.device,
                    calibratedUntil && calibratedUntil >= now.slice(0, 10)
                      ? t.calibrated(load.source.name, longDay(calibratedUntil))
                      : t.notCalibrated(load.source.name),
                  ],
                  load.protocol && [t.protocol, `${load.protocol.code} ${load.protocol.version}`],
                  reading.uncertaintyAh != null && [t.exact, tolerance(amount(reading.uncertaintyAh), "Ah")],
                  load.source && reading.timeZone && [t.clock, clockName(reading.timeZone)],
                  load.ignored.length > 0 && [
                    t.ignored,
                    <span key="ignored">
                      {text.listed(...load.ignored)}
                      <small className="a-note">{t.ignoredWhat}</small>
                    </span>,
                  ],
                ].filter(Boolean) as [string, React.ReactNode][]
              ).map(([name, value]) => (
                <div key={name}>
                  <dt className="a-note">{name}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </Panel>
          {(mayTakeBack(load, who, may, now) || load.takenBack) && (
            <ImportBack key="back" done={!!load.takenBack} count={load.added} takeBack={data.takeBack} />
          )}
        </aside>
      </Columns>
    </Frame>
  );
}

function Row({
  row,
  now,
  preview,
  marked,
  sample,
  list,
}: {
  row: ImportRow;
  now: string;
  preview: boolean;
  marked: boolean;
  sample: boolean;
  list: boolean;
}) {
  const refused = row.result === "REFUSED";
  const main = row.values.find((v) => v.property === "DISCHARGE_CAPACITY") ?? row.values[0];
  const unit = main && (units[main.property] ?? main.unit);
  return (
    <tr id={`row-${row.row}`} aria-current={marked || undefined}>
      <td className="a-extra a-number a-note">{row.row}</td>
      <th scope="row">
        {row.part ? (
          <Code href={`/parts/${row.part.id}`}>{row.part.code}</Code>
        ) : (
          <span className="s-unknown">{row.text}</span>
        )}
      </th>
      {!list && (
        <>
          <td className="a-extra a-number">
            {row.observedAt && (
              <>
                <span className="a-whole">{shortDay(row.observedAt, now)}</span>
                <span className="a-note s-clock">{clock(row.observedAt)}</span>
              </>
            )}
          </td>
          <td className="a-number">
            {main && (
              <span className={refused ? "a-note" : undefined}>
                <strong className="a-whole">
                  {withUnit(
                    main.value > 1000 ? amount(main.value, 0) : measured(main.value, main.uncertainty).value,
                    unit,
                  )}
                </strong>{" "}
                {main.uncertainty != null && !refused && (
                  <span className="a-whole">{tolerance(measured(main.value, main.uncertainty).exact!)}</span>
                )}
              </span>
            )}
          </td>
          <td className="a-extra">
            {row.retentionPercent != null && !refused && (
              <HealthBar
                health={{ status: "VALID", retentionPercent: row.retentionPercent, simulated: sample }}
                width={64}
              />
            )}
          </td>
        </>
      )}
      <td>
        <span className={`s-sign ${tones[row.result]}`}>
          <Icon name={signs[row.result]} size={17} weight={2.2} />
          {row.result === "ADD" && !preview ? t.ADDED : t[row.result]}
        </span>
        {row.code && <p className="a-note">{text.because(row.code, row.detail)}</p>}
        {row.warnings.map((warning) => (
          <p className="s-odd" key={warning}>
            {t.warnings[warning]}
          </p>
        ))}
      </td>
    </tr>
  );
}
