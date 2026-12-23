import { Link } from "@/ui/link";
import type { Assessment, BatteryModel, Evidence, Integrity, Part, Permission } from "@/api/types";
import { text } from "@/text";
import {
  ButtonLink,
  Caliper,
  Code,
  Columns,
  Empty,
  fileAddress,
  Frame,
  HealthChip,
  HealthOverTime,
  Icon,
  isPhoto,
  Line,
  Panel,
  percentOf,
  Photos,
  plusMinus,
  QrCode,
  Source,
  Table,
  TopBar,
  TypePlate,
  type Who,
} from "@/ui";
import { amount, duration, longDay, longMonth, shortDay, withUnit } from "@/ui/format";
import {
  brokenHistory,
  chemistry,
  healthPoints,
  mainValue,
  nextTest,
  rowAddress,
  testedBy,
  valid,
} from "./battery-facts";
import { chains, mayCorrect, type Chain } from "./correction-facts";
import { mayDecide } from "./decision-facts";
import { doubts, HowSure } from "./HowSure";
import { plateNumber } from "./number-facts";
import { PlaceNow, PlacesBefore } from "./PartPlaces";

export type BatteryData = {
  who: Who;
  now: string;
  may: Permission[];
  part: Part;
  model: BatteryModel | null;
  /** GET /parts/{id}/evidence without flights, newest first */
  tests: Evidence[];
  /** GET /parts/{id}/assessments */
  results: Assessment[];
  /** GET /parts/{id}/integrity */
  integrity: Integrity;
};
const t = text.battery;

/** One battery: what is left, how that was measured, where it was, and what comes next. */
export function BatteryScreen({ who, now, may, part, model, tests, results, integrity }: BatteryData) {
  const left = percentOf(part.health);
  const points = healthPoints(results);
  const serial = plateNumber(part);
  const twice = part.identifiers.find((i) => i.status === "DISPUTED" || i.alsoOn || i.alsoElsewhere);
  const [electronics] = part.electronicsChanges;
  const label = part.labels.find((l) => !l.voidedAt);
  const newest = valid(tests).find((x) => x.kind === "CAPACITY_TEST");
  const second = part.findings.find((f) => f.code === "SECOND_TEST_AGREES");
  const doubt = doubts(part);
  const due = nextTest(part.nextTestDue, now);
  const base = `/parts/${part.id}`;
  const lost = points.length > 1 ? points.map((p) => p.percent) : null;
  const order = [...points].sort((a, b) => a.on.localeCompare(b.on));
  const months = lost
    ? Math.max(
        1,
        Math.round((Date.parse(order[order.length - 1].on) - Date.parse(order[0].on)) / 2_629_800_000),
      )
    : 0;
  const drop = lost ? Math.round(order[0].percent) - Math.round(order[order.length - 1].percent) : 0;
  return (
    <Frame active="parts" who={who}>
      <TopBar path={[{ label: text.places.parts, href: "/parts" }, { label: part.code }]}>
        {may.includes("SHARE") && (
          <ButtonLink kind="quiet" icon="share" href={`${base}/share`}>
            {text.actions.share}
          </ButtonLink>
        )}
        <ButtonLink icon="print" href={`${base}/label`}>
          {text.actions.print}
        </ButtonLink>
        {may.includes("EVIDENCE_ADD") && (
          <ButtonLink icon="bench" href={`${base}/test`}>
            {text.actions.addTest}
          </ButtonLink>
        )}
        {mayDecide(part, who.organisationId, may) && (
          <ButtonLink kind="main" href={`${base}/decide`}>
            {text.actions.decide}
          </ButtonLink>
        )}
      </TopBar>

      <section className="a-field" aria-labelledby="battery">
        <div className="s-battery">
          <TypePlate
            maker={part.type.maker ?? part.type.name}
            what={t.plate.what}
            facts={[
              {
                label: t.plate.model,
                value: <Link href={`/models/${part.type.id}`}>{part.type.code}</Link>,
              },
              ...(model
                ? [
                    { label: t.plate.capacity, value: withUnit(amount(model.ratedCapacityAh), "Ah") },
                    { label: t.plate.voltage, value: withUnit(amount(model.nominalVoltageV), "V") },
                    // What the maker does not say has no field on the plate.
                    ...(model.ratedEnergyWh
                      ? [{ label: t.plate.energy, value: withUnit(amount(model.ratedEnergyWh), "Wh") }]
                      : []),
                    ...(model.massKg
                      ? [{ label: t.plate.weight, value: withUnit(amount(model.massKg), "kg") }]
                      : []),
                    ...(model.chemistry || model.cellsInSeries
                      ? [
                          {
                            label: t.plate.chemistry,
                            value: text.listed(
                              model.chemistry && chemistry[model.chemistry],
                              model.cellsInSeries ? t.cells(model.cellsInSeries) : null,
                            ),
                          },
                        ]
                      : []),
                  ]
                : []),
            ]}
            foot={[
              {
                label: t.plate.serial,
                value: (
                  <>
                    <Link href={`${base}/number`} title={t.numbers}>
                      {serial ? <Code>{serial.value}</Code> : t.plate.noSerial}
                    </Link>
                    {serial?.status === "DISPUTED" && ` ${t.plate.twice}`}
                  </>
                ),
              },
              ...(part.battery?.manufacturedMonth
                ? [{ label: t.plate.made, value: longMonth(part.battery.manufacturedMonth) }]
                : []),
            ]}
            corner={
              label && <QrCode value={label.url} size={92} label={`${text.actions.print}: ${label.url}`} />
            }
          />
          <div className="s-battery-result">
            <div>
              <h1 id="battery" className="a-subtitle">
                {t.title(part.code)}
              </h1>
              <PlaceNow {...{ part, now }} />
            </div>
            {left == null ? (
              <div>
                <HealthChip health={null} large />
                <ul className="s-reasons">
                  {(part.health?.reasons ?? ["NO_MEASURED_CAPACITY" as const]).map((r) => (
                    <li key={r}>{text.reasons[r]}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="s-number">
                <p className="a-result">
                  {Math.round(left)}
                  <small>%</small>
                </p>
                <div>
                  <p className="a-strong a-soft">{plusMinus(part.health)}</p>
                  <HealthChip health={part.health} large />
                </div>
              </div>
            )}
            {left != null && newest && (
              <div>
                <p className="a-lead" style={{ maxWidth: "44ch", fontSize: "var(--text-l)" }}>
                  {t.of}{" "}
                  {t.measured(
                    longDay(newest.observedAt),
                    testedBy(newest, who.organisationId, "in a sentence"),
                  )}{" "}
                  {part.health?.reasons.includes("TEST_TOO_OLD")
                    ? t.old
                    : second && t.agrees(second.days ?? 0)}
                </p>
                {doubt && (
                  <p className="s-doubt">
                    <Icon name={doubt.icon} size={19} weight={2.2} />
                    <a href="#sure">{doubt.says}</a>
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
        <Caliper health={part.health} />
      </section>

      <Columns>
        <div>
          <HowSure
            {...{ part, tests, now }}
            organisationId={who.organisationId}
            resultHref={part.health ? `${base}/results/${part.health.assessmentId}` : undefined}
          />
          {points.length > 0 && (
            <Panel title={points.length === 1 ? t.oneTest : t.lost(drop, months)}>
              <HealthOverTime points={points} now={now} />
            </Panel>
          )}
          <Panel
            title={t.tests}
            right={
              may.includes("EVIDENCE_ADD") && (
                <Link className="a-link a-note" href={`${base}/remark`}>
                  {t.addRemark}
                </Link>
              )
            }
          >
            {tests.length === 0 ? (
              <Empty
                title={t.noTests}
                actions={
                  may.includes("EVIDENCE_ADD") && (
                    <ButtonLink kind="main" icon="bench" href={`${base}/test`}>
                      {text.actions.addTest}
                    </ButtonLink>
                  )
                }
              >
                {t.noTestsWhat}
              </Empty>
            ) : (
              <Table
                label={t.tests}
                columns={[
                  { label: t.head.date, width: "16%" },
                  { label: t.head.what, width: "13%" },
                  { label: t.head.result, width: "19%" },
                  { label: t.head.by, extra: true },
                  { label: t.head.kind, width: "16%", extra: true },
                  { label: text.actions.report, width: "11%", hidden: true, end: true },
                ]}
              >
                {chains(tests).map((chain) => (
                  <TestRows
                    key={chain.test.id}
                    {...chain}
                    {...{ who, now, may, base }}
                    // The list starts with the newest result of a test.
                    result={results.find((r) => r.evidenceIds.includes(chain.test.id))?.id}
                  />
                ))}
              </Table>
            )}
          </Panel>
        </div>
        <aside>
          <PlacesBefore {...{ part, now }} />
          {part.flights && (
            <Panel title={t.flights}>
              <p className="a-strong">
                {t.flightCount(part.flights.count, part.flights.minutes && duration(part.flights.minutes))}
              </p>
              <p className="a-note">{t.lastFlight(longDay(part.flights.last, now))}</p>
              {part.flights.simulated && (
                <p style={{ marginTop: "8px" }}>
                  <Source basis="SIMULATED" />
                </p>
              )}
            </Panel>
          )}
          <Panel title={t.next}>
            <ul className="a-lines">
              {twice && (
                <Line
                  icon="alert"
                  tone="weak"
                  title={<Link href={`${base}/number`}>{t.twice(twice.value)}</Link>}
                >
                  {twice.alsoOn?.length ? t.twiceWith(twice.alsoOn[0].code) : t.twiceElsewhere}
                </Line>
              )}
              {part.where.state !== "RETIRED" && (
                <Line icon="clock" title={due ? t.nextTest(longDay(due)) : t.nextTestNow}>
                  {due && t.orCycles(part.health?.cycles ?? null)}
                </Line>
              )}
              {part.latestDecision ? (
                <Line
                  icon="queue"
                  title={
                    <Link href={`/decisions/${part.latestDecision.id}`}>
                      {t.decided(text.routes[part.latestDecision.route].name)}
                    </Link>
                  }
                >
                  {t.decidedBy(
                    part.latestDecision.person?.name ?? part.latestDecision.organisation.name,
                    longDay(part.latestDecision.decidedAt, now),
                  )}
                </Line>
              ) : left != null && Math.round(left) < 80 ? (
                <Line icon="queue" title={t.decisionNeeded} />
              ) : (
                <Line icon="queue" title={t.noDecision}>
                  {t.asksBelow}
                </Line>
              )}
              {electronics && (
                <Line icon="swap" title={t.newElectronics(longDay(electronics.changedAt, now))}>
                  {t.cyclesBefore(electronics.cyclesBefore, electronics.exact)}
                </Line>
              )}
              <Line icon="file" title={<Link href={`${base}/passport`}>{text.passport.link}</Link>}>
                {text.passport.linkWhat}
              </Line>
              {integrity.intact ? (
                <Line icon="seal" title={<Link href={`${base}/history`}>{t.intact}</Link>}>
                  {t.records(integrity.records, longDay(integrity.checkedAt, now))}
                </Line>
              ) : (
                <Line icon="alert" tone="weak" title={<Link href={`${base}/history`}>{t.broken}</Link>}>
                  {brokenHistory(integrity)}
                </Line>
              )}
            </ul>
          </Panel>
        </aside>
      </Columns>
    </Frame>
  );
}
/** One test. Below it stands what was there before somebody put it right, or why it was taken back. */
function TestRows({
  test,
  before,
  who,
  now,
  may,
  base,
  result,
}: Chain & Pick<BatteryData, "who" | "now" | "may"> & { base: string; result?: string }) {
  const main = mainValue(test);
  const gone = test.withdrawn;
  const photos = test.files.filter((f) => isPhoto(f) && f.state !== "BLOCKED");
  const reports = test.files.filter((f) => !isPhoto(f) && f.state !== "BLOCKED");
  const odd = test.files.filter((f) => f.state !== "CLEAN");
  const more = gone || test.note || before.length || photos.length || odd.length;
  const day = shortDay(test.observedAt, now);
  const other = test.organisation.id !== who.organisationId;
  const line = [test, ...before];
  return (
    <>
      <tr className={more ? "s-has-was" : undefined} style={gone ? { color: "var(--ink-3)" } : undefined}>
        <td style={{ whiteSpace: "nowrap", fontWeight: 600 }}>{day}</td>
        <td>{t.kinds[test.kind]}</td>
        <td className={main ? "a-number" : undefined}>
          {gone && main ? (
            <s>{main.value}</s>
          ) : (
            main && (
              <>
                {result ? (
                  <Link
                    href={`${base}/results/${result}`}
                    title={text.sure.how}
                    aria-label={`${main.value} ${main.exact}: ${t.how(day)}`}
                  >
                    <strong>{main.value}</strong>
                  </Link>
                ) : (
                  <strong>{main.value}</strong>
                )}{" "}
                {main.exact}
              </>
            )
          )}
        </td>
        <td className="a-extra a-soft">{testedBy(test, who.organisationId)}</td>
        <td className="a-extra">
          {gone ? <span className="a-note">{t.takenBack}</span> : <Source basis={test.basis} />}
        </td>
        <td className="a-end">
          <span className="s-row-links">
            {reports.map((report) => (
              <a
                key={report.id}
                className="a-link a-note"
                href={fileAddress(report.id)}
                title={report.name}
                aria-label={`${text.listed(text.actions.report, day)}: ${report.name}`}
              >
                <Icon name="file" size={17} />
                {text.actions.report}
              </a>
            ))}
            {test.fromFile && (
              <Link
                className="a-link a-note"
                href={rowAddress(test.fromFile)}
                title={text.sure.tableRow(test.fromFile.fileName, test.fromFile.row)}
                aria-label={`${text.listed(t.file, day)}: ${text.sure.tableRow(test.fromFile.fileName, test.fromFile.row)}`}
              >
                <Icon name="upload" size={17} />
                {t.file}
              </Link>
            )}
            {mayCorrect(test, who, may, now) && (
              <Link
                className="a-link a-note"
                href={`${base}/tests/${test.id}/correct`}
                aria-label={t.correctIt(day)}
              >
                {t.correct}
              </Link>
            )}
            {other && may.includes("EVIDENCE_ADD") && !gone && (
              <Link
                className="a-link a-note"
                href={`${base}/remark?about=${test.id}`}
                aria-label={t.remarkOn(day)}
              >
                {t.remark}
              </Link>
            )}
          </span>
        </td>
      </tr>
      {test.note && (
        <tr className="s-was">
          <td />
          <td colSpan={5}>{gone ? <s>{test.note}</s> : <span className="s-note">{test.note}</span>}</td>
        </tr>
      )}
      {photos.length > 0 && (
        <tr className="s-was">
          <td />
          <td colSpan={5}>
            <Photos photos={photos} about={text.listed(t.kinds[test.kind], longDay(test.observedAt, now))} />
          </td>
        </tr>
      )}
      {odd.map((file) => (
        <tr className="s-was" key={file.id}>
          <td />
          <td colSpan={5}>
            {file.state === "BLOCKED" ? text.files.blocked(file.name) : text.files.waits(file.name)}
          </td>
        </tr>
      ))}
      {gone && (
        <tr className="s-was">
          <td />
          <td colSpan={5}>
            {t.takenBackBy(gone.reason, gone.person?.name ?? test.organisation.name, longDay(gone.at, now))}{" "}
            {gone.movedTo && (
              <>
                {t.belongsTo} <Link href={`/parts/${gone.movedTo.id}`}>{gone.movedTo.code}</Link>.
              </>
            )}
          </td>
        </tr>
      )}
      {before.map((wrong, i) => (
        <tr className="s-was" key={wrong.id}>
          <td />
          <td colSpan={5}>
            <s>{mainValue(wrong)?.value ?? wrong.note}</s>{" "}
            {t.correctedBy(
              line[i].correctionReason ?? "",
              line[i].person?.name ?? line[i].organisation.name,
              longDay(line[i].recordedAt, now),
            )}
          </td>
        </tr>
      ))}
    </>
  );
}
