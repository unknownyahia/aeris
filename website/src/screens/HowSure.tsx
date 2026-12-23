import type { ReactNode } from "react";
import type { Evidence, Finding, Part } from "@/api/types";
import { text } from "@/text";
import { fileAddress, Line, Panel, percentOf, type IconName } from "@/ui";
import { Link } from "@/ui/link";
import { longDay, measured, percent, withUnit } from "@/ui/format";
import { rowAddress, testedBy } from "./battery-facts";

const t = text.sure;
type About = {
  part: Pick<Part, "id" | "health">;
  tests: Evidence[];
  organisationId: string;
  now: string;
};
type Said = { title: ReactNode; note?: ReactNode };

/** One finding in words. The rules behind it are in the backend (HowSure.java), so everybody hears the same. */
function says(finding: Finding, { part, tests, organisationId, now }: About): Said {
  const test = tests.find((x) => x.id === finding.evidenceId);
  const who = test ? testedBy(test, organisationId, "in a sentence") : "";
  const day = finding.at ? longDay(finding.at, now) : "";
  const days = finding.days ?? 0;
  const other =
    finding.capacityAh == null
      ? ""
      : t.other(
          withUnit(measured(finding.capacityAh, finding.capacityUncertaintyAh ?? 0).both, "Ah"),
          days,
          who,
        );
  const then = finding.retentionPercent == null ? "" : percent(finding.retentionPercent);
  switch (finding.code) {
    case "SIMULATED":
      return { title: t.madeUp, note: t.madeUpWhat };
    case "NUMBER_ON_TWO":
      return { title: <Link href={`/parts/${part.id}/number`}>{t.twice}</Link>, note: t.twiceWhat };
    case "SECOND_TEST_DIFFERS":
      return { title: t.differs, note: `${other} ${t.third}` };
    case "FELL_FAST": {
      const lost = Math.round((finding.retentionPercent ?? 0) - (percentOf(part.health) ?? 0));
      return { title: t.fell(lost, days), note: t.fellWhat };
    }
    case "BETTER_THAN_BEFORE":
      return { title: t.better, note: t.betterWhat(then, day) };
    case "ABOVE_RATED_CAPACITY":
      return { title: t.above, note: t.aboveWhat };
    case "CYCLES_DO_NOT_FIT":
      return { title: t.cycles, note: t.cyclesWhat };
    case "TEST_TOO_OLD":
      return { title: days < 180 ? t.worked : t.old(days), note: t.oldWhat };
    case "REMARK":
      return {
        title: finding.text ? text.quoted(finding.text) : t.photo,
        note: t.said(test?.person?.name ?? test?.organisation.name ?? "", day),
      };
    case "SECOND_TEST_AGREES":
      return { title: t.agrees, note: other };
    case "CONDITIONS_MET":
      return { title: t.conditions, note: t.conditionsWhat };
    case "FITS_TEST_BEFORE":
      return { title: t.fits, note: t.before(then, day) };
    case "SENT_BY_DEVICE":
      return { title: t.itself, note: t.itselfWhat };
    case "FILE_ATTACHED": {
      const file = test?.files.find((f) => f.name === finding.text);
      return {
        title: t.file,
        note: file ? <a href={fileAddress(file.id)}>{file.name}</a> : finding.text,
      };
    }
    case "FROM_FILE":
      return {
        title: t.table,
        note: test?.fromFile ? (
          <Link href={rowAddress(test.fromFile)}>
            {t.tableRow(test.fromFile.fileName, test.fromFile.row)}
          </Link>
        ) : (
          finding.text
        ),
      };
    case "NOT_REPEATED":
      return { title: t.once, note: day ? t.onceUntil(day) : t.onceLater };
    case "NO_FILE":
      return { title: t.noFile, note: t.noFileWhat };
    case "NO_CYCLES":
      return { title: t.noCycles, note: t.noCyclesWhat };
  }
}

const count = (part: Pick<Part, "findings">, says: Finding["says"]) =>
  part.findings.filter((f) => f.says === says).length;
/** For the line next to the number: the doubts, or else that somebody wrote something. */
export function doubts(part: Pick<Part, "findings">): { says: string; icon: IconName } | null {
  const [against, said] = [count(part, "AGAINST"), count(part, "SAID")];
  if (against) return { says: t.doubts(against), icon: "alert" };
  return said ? { says: t.toRead(said), icon: "edit" } : null;
}

/**
 * The three lists: what supports a result, what could speak against it, and what would make it surer. `short` leaves out
 * what supports it: whoever is about to decide needs the doubts.
 */
export function Findings({ findings, short, ...about }: About & { findings: Finding[]; short?: boolean }) {
  const side = (says: Finding["says"]) => findings.filter((f) => f.says === says);
  const lines = (list: Finding[], icon: IconName, tone?: "good" | "weak") => (
    <ul className="a-lines">
      {list.map((f) => {
        const said = says(f, about);
        return (
          <Line key={f.code + (f.evidenceId ?? "")} icon={icon} tone={tone} title={said.title}>
            {said.note}
          </Line>
        );
      })}
    </ul>
  );
  const [supports, against, missing, said] = [side("FOR"), side("AGAINST"), side("MISSING"), side("SAID")];
  /** What is missing stands below the shorter list, so both sides are read at one glance. */
  const left = supports.length < against.length + said.length;
  return (
    <div className={short ? "s-sure s-sure-short" : left ? "s-sure s-sure-left" : "s-sure"}>
      {!short && (
        <section>
          <h3>{t.for}</h3>
          {lines(supports, "check", "good")}
        </section>
      )}
      <section>
        <h3>{t.against}</h3>
        {against.length ? (
          lines(against, "alert", "weak")
        ) : (
          <ul className="a-lines">
            <Line icon="search" title={t.nothing}>
              {t.nothingWhat}
            </Line>
          </ul>
        )}
        {said.length > 0 && (
          <>
            <h3>{t.since}</h3>
            {lines(said, "edit")}
          </>
        )}
      </section>
      {missing.length > 0 && (
        <section>
          <h3>{t.missing}</h3>
          {lines(missing, "ask")}
        </section>
      )}
    </div>
  );
}

/** Next to every result: how sure it is. */
export function HowSure({
  part,
  resultHref,
  short,
  ...about
}: Omit<About, "part"> & { part: Pick<Part, "id" | "health" | "findings"> } & {
  resultHref?: string;
  short?: boolean;
}) {
  if (!part.findings.length) return null;
  return (
    <div id="sure" className="s-anchor">
      <Panel
        title={t.title}
        right={
          resultHref && (
            <Link className="a-link a-note" href={resultHref}>
              {t.how}
            </Link>
          )
        }
      >
        <Findings {...{ part, short, ...about }} findings={part.findings} />
      </Panel>
    </div>
  );
}
