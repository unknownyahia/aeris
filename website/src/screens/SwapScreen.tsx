"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Drone, NewContent, Part, PlaceChange, Slot } from "@/api/types";
import { text } from "@/text";
import {
  Button,
  ButtonLink,
  Code,
  Icon,
  Line,
  Message,
  Pack,
  percentOf,
  PhonePage,
  Source,
  useClock,
  useSend,
} from "@/ui";
import { clock, fromDayAndTime, percent } from "@/ui/format";
import { checksOf, type Volts } from "./swap-facts";
import { WaitingScreen } from "./WaitingScreen";
import { When } from "./When";

export type SwapData = {
  now: string;
  organisationId: string;
  drone: Pick<Drone, "id" | "code" | "fleet" | "version">;
  /** The place in the drone, with the part that is in it now. */
  slot: Slot;
  out: Part | null;
  /** What goes in. Without it, the old one only comes out. */
  next: Part | null;
  volts: Volts;
};
const t = text.swap;
type Done = { change: PlaceChange; undone?: boolean };

/** The number stands in the filled part, or above it when that is too low for a number. */
function PackWithNumber({ left }: { left: number | null }) {
  const above = left != null && left < 65;
  return (
    <span className="s-pack">
      <Pack percent={left} size={112} />
      <strong
        className={above || left == null ? "a-subtitle s-pack-above" : "a-subtitle"}
        style={above ? { insetBlockStart: `${Math.max(12, (100 - left) / 2)}%` } : undefined}
      >
        {left == null ? "?" : percent(left)}
      </strong>
    </span>
  );
}

/** Out comes the old battery, in goes the new one: one tap after the scan. */
export function SwapScreen({ now, organisationId, drone, slot, out, next, volts }: SwapData) {
  const router = useRouter();
  const [done, setDone] = useState<Done | null>(null);
  const [when, setWhen] = useState("");
  const [why, setWhy] = useState<string | null>(null);
  const { send, busy, waits, trouble } = useSend<PlaceChange>(organisationId);
  const time = useClock(now);
  const changed = trouble?.code === "VERSION_CHANGED";
  // Somebody else was faster. The page loads what is true now, and what was chosen stays.
  useEffect(() => {
    if (changed) router.refresh();
  }, [changed, router]);

  const battery = slot.category === "BATTERY";
  const page = `/drones/${drone.id}/swap?slot=${slot.code}`;
  const checks = next
    ? checksOf({ now, droneId: drone.id, slot, out, next, volts, mine: organisationId })
    : [];
  const stopped = checks.some((check) => check.stops);
  const from = next?.where.drone;
  const head = {
    title: (next ? (slot.part ? t.title : t.titleIn) : t.titleOut)(battery),
    about: t.about(drone.code, drone.fleet?.name ?? null),
    back: `/drones/${drone.id}`,
  };
  type Named = { id: string; code: string } | null;
  const parcel = (seen: number, content: Omit<NewContent, "partId">, goesIn: Named, comesOut: Named) => ({
    kind: "swap" as const,
    icon: "swap" as const,
    title: goesIn ? t.short(goesIn.code, drone.code) : t.shortOut(comesOut?.code ?? "", drone.code),
    page: goesIn ? `${page}&in=${goesIn.id}` : page,
    about: `swap ${drone.id} ${slot.code}`,
    to: { drone: drone.id, slot: slot.code, seen: `${seen}` },
    content: { ...content, partId: goesIn?.id ?? null },
  });

  async function save() {
    const content = {
      at: when ? fromDayAndTime(when) : time(),
      ...(from ? { takeFrom: from.id } : {}),
      ...(why ? { reason: why } : {}),
    };
    const answer = await send(parcel(drone.version, content, next, slot.part ?? null));
    if (answer) setDone({ change: answer.value });
  }
  /** Puts it back as it was, as a new entry. The first one stays in the history. */
  async function undo({ change }: Done) {
    const content = { at: time(), reason: t.undoneWhy };
    const answer = await send(parcel(change.version, content, change.out ?? null, change.in ?? null));
    if (answer) setDone({ change: answer.value, undone: true });
  }

  if (waits) return <WaitingScreen />;
  if (done) {
    const { change, undone } = done;
    const said = change.in ? t.done(change.in.code, drone.code) : t.doneOut(change.out!.code, drone.code);
    return (
      <PhonePage
        {...head}
        actions={
          <>
            <ButtonLink kind="main" icon="scan" wide href="/scan">
              {t.next}
            </ButtonLink>
            {!undone && !change.cameFrom && (
              <Button wide busy={busy} onClick={() => undo(done)}>
                {t.undo}
              </Button>
            )}
          </>
        }
      >
        <div role="status" className="s-swapped">
          <span className="a-done">
            <Icon name="check" size={72} weight={2.4} />
          </span>
          <h2 className="a-subtitle">{undone ? t.undone : said}</h2>
          <p className="a-lead">
            {[
              t.doneWhat(clock(change.at)),
              undone && t.undoneWhat,
              change.cameFrom && t.cameFrom(change.cameFrom.code),
              !undone && change.out && t.shelf(change.out.code),
            ]
              .filter(Boolean)
              .join(" ")}
          </p>
        </div>
        {trouble && <Message tone="weak" title={trouble.says} />}
      </PhonePage>
    );
  }
  const pack = (health: Part["health"], code: string, says: string, leaving: boolean) => {
    const left = percentOf(health);
    return (
      <div className={leaving ? "s-leaving" : undefined}>
        {battery && <PackWithNumber left={left} />}
        <Code>{code}</Code>
        <span className="a-soft">{says}</span>
        {health?.simulated && <Source basis="SIMULATED" />}
      </div>
    );
  };
  return (
    <PhonePage
      {...head}
      actions={
        <>
          <Button kind="main" icon="check" wide busy={busy} disabled={stopped} onClick={save}>
            {stopped ? t.notNow : next ? (slot.part ? t.save : t.saveIn) : t.saveOut}
          </Button>
          <ButtonLink wide href={next ? page : `/parts/${slot.part?.id}`}>
            {next ? (battery ? t.another : t.anotherPart) : text.actions.cancel}
          </ButtonLink>
        </>
      }
    >
      {changed && (
        <Message tone="worn" title={t.changed}>
          {t.changedWhat}
        </Message>
      )}
      <div className="s-swap">
        {slot.part && pack(slot.health, slot.part.code, t.out, true)}
        {slot.part && next && <Icon name="next" size={40} weight={2.4} />}
        {next && pack(next.health, next.code, t.in, false)}
      </div>
      {next && (
        <ul className="a-lines">
          {checks.map(({ icon, tone, title, about }) => (
            <Line key={title} icon={icon} tone={tone} title={title}>
              {about}
            </Line>
          ))}
        </ul>
      )}
      {!next && (
        <fieldset className="s-whys">
          <legend className="a-label">{t.why}</legend>
          {t.whys.map((reason) => (
            <label key={reason} className="a-choice">
              <input
                type="checkbox"
                checked={why === reason}
                onChange={() => setWhy(why === reason ? null : reason)}
              />
              <span>
                <strong>{reason}</strong>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {!stopped && <When value={when} onChange={setWhen} />}
      {trouble && !changed && <Message tone="weak" title={trouble.mistakes?.[0]?.detail ?? trouble.says} />}
    </PhonePage>
  );
}
