import type { Part } from "@/api/types";
import { text } from "@/text";
import { Panel, Steps } from "@/ui";
import { Link } from "@/ui/link";
import { longDay } from "@/ui/format";
import { staySpan } from "./battery-facts";

const t = text.battery;

/** "In drone AX-07 since 3 December", below the name of the part. */
export function PlaceNow({ part, now }: { part: Part; now: string }) {
  const { state, drone, holder, since } = part.where;
  return (
    <p className="a-lead">
      {state === "INSTALLED" && drone ? (
        <>
          {t.inDrone}{" "}
          <Link href={`/drones/${drone.id}`} style={{ color: "var(--on-field)", fontWeight: 650 }}>
            {drone.code}
          </Link>
        </>
      ) : state === "WITH_OTHER_ORGANISATION" && holder ? (
        t.withOther(holder.name)
      ) : state === "RETIRED" ? (
        t.retired
      ) : (
        t.onShelf
      )}{" "}
      {since && t.since(longDay(since, now))}
    </p>
  );
}

/** Every place where the part has been, the newest first. */
export const PlacesBefore = ({ part, now }: { part: Part; now: string }) => (
  <Panel title={t.where}>
    <Steps
      steps={[
        ...part.stays.map((s) => ({
          title: s.drone
            ? t.drone(s.drone.code)
            : s.holder
              ? t.withOther(s.holder.name)
              : s.state === "INSTALLED"
                ? t.otherDrone
                : t.onShelf,
          note: staySpan(s.from, s.until, now),
        })),
        { title: t.registered, note: longDay(part.createdAt, now) },
      ]}
    />
  </Panel>
);
