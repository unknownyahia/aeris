import type { Part, Permission } from "@/api/types";
import { text } from "@/text";
import { ButtonLink, Caliper, Code, Facts, HealthChip, Line, percentOf, PhonePage, plusMinus } from "@/ui";
import { amount, longDay } from "@/ui/format";
import { Link } from "@/ui/link";
import { nextTest, whereText } from "./battery-facts";

export type PhoneBatteryData = {
  part: Part;
  now: string;
  may: Permission[];
  /** The own organisation. */
  organisationId: string;
};
const t = text.phone;

/** After the scan: which battery it is, how much is left, and what a technician can do with it. */
export function PhoneBatteryScreen({ part, now, may, organisationId }: PhoneBatteryData) {
  const left = percentOf(part.health);
  const { drone, state } = part.where;
  const serial = part.identifiers.find((i) => i.scheme === "MAKER_SERIAL" && i.status === "ACTIVE");
  const due = nextTest(part.nextTestDue, now);
  const battery = part.type.category === "BATTERY";
  const decided = part.latestDecision;
  const open = decided && decided.organisation.id === organisationId && !decided.outcomes.length;
  // One main button: what most people do with a battery in the hand.
  const moves = may.includes("PART_CHANGE") && ["INSTALLED", "IN_STOCK"].includes(state);
  const writes = may.includes("EVIDENCE_ADD");
  return (
    <PhonePage
      title={part.code}
      about={drone ? t.where(drone.code) : whereText(part.where)}
      back="/scan"
      top={
        !battery ? undefined : left == null ? (
          <div style={{ padding: "20px 0 10px" }}>
            <HealthChip health={null} large />
          </div>
        ) : (
          <>
            <div className="s-number" style={{ marginTop: "10px" }}>
              <p className="a-result s-result-phone">
                {Math.round(left)}
                <small>%</small>
              </p>
              <div>
                <HealthChip health={part.health} large />
                <p className="a-soft" style={{ color: "var(--on-field-2)" }}>
                  {plusMinus(part.health)}
                </p>
              </div>
            </div>
            <Caliper health={part.health} small />
          </>
        )
      }
      actions={
        <>
          {moves && (
            <ButtonLink
              kind="main"
              icon="swap"
              large
              wide
              href={drone ? `/drones/${drone.id}/swap?slot=${drone.slot}` : `/parts/${part.id}/swap`}
            >
              {drone ? t.swapIt : t.putIn}
            </ButtonLink>
          )}
          {writes && (
            <div className="a-two">
              {battery && (
                <ButtonLink
                  kind={moves ? undefined : "main"}
                  icon="bench"
                  wide
                  href={`/parts/${part.id}/test`}
                >
                  {text.actions.addTest}
                </ButtonLink>
              )}
              <ButtonLink icon="camera" wide href={`/parts/${part.id}/photo`}>
                {t.photo}
              </ButtonLink>
            </div>
          )}
        </>
      }
    >
      {open && decided.route !== "KEEP" && (
        <ul className="a-lines">
          <Line
            icon="alert"
            tone="weak"
            title={t.decided(text.routes[decided.route].name, longDay(decided.decidedAt, now))}
          >
            {decided.reason}
          </Line>
        </ul>
      )}
      <Facts
        facts={[
          ...(battery
            ? [
                {
                  label: t.measured,
                  value: part.health?.measuredAt ? longDay(part.health.measuredAt, now) : text.health.never,
                },
                { label: t.nextTest, value: due ? longDay(due, now) : text.parts.now },
              ]
            : []),
          ...(part.health?.cycles != null ? [{ label: t.cycles, value: amount(part.health.cycles) }] : []),
          { label: t.serial, value: serial ? <Code>{serial.value}</Code> : text.battery.plate.noSerial },
        ]}
      />
      <p>
        <Link className="a-link" href={`/parts/${part.id}`}>
          {t.everything}
        </Link>
      </p>
    </PhonePage>
  );
}
