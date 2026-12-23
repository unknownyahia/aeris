"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { Result } from "@/api/result";
import type { FlightNow, FlightOrder, Leg, LegNews } from "@/api/types";
import { text } from "@/text";
import { Button, ButtonLink } from "@/ui/controls";
import { percent } from "@/ui/format";
import { Link } from "@/ui/link";
import { sessionLost } from "@/ui/still-there";
import { Charge, Compass, Height, lineOf, Plan } from "./Dials";
import type { Field } from "./field";
import type { Shown } from "./inspect";
import { chargeAt, chargeEmpty, chargeLimit, placeAt, pointsOf, ServerClock } from "./leg";
import { listen, withFlight, withLeg } from "./live";
import { from, Radio, type Sticks } from "./radio";
import { Stick } from "./Stick";
import { useSticks } from "./use-sticks";

const t = text.flight;
const charges = [100, 50, 25];

function sentence(leg: Leg | null, pilot: string | null, mine: boolean): string {
  if (!leg) return t.doing.NEVER;
  if (leg.why && leg.why !== "PILOT" && leg.doing !== "LANDED") return t.why[leg.why];
  if (leg.doing === "STEERED") return mine ? t.you : pilot ? t.somebody(pilot) : t.doing.STEERED;
  return t.doing[leg.doing];
}

/** Steers a simulated drone, or watches how somebody else does it. */
export function Flight({
  first,
  organisation,
  person,
  mayOrder,
  shown,
  preview,
}: {
  first: FlightNow;
  organisation: string;
  /** Who looks at this page. Only the pilot has the sticks. */
  person: string;
  mayOrder: boolean;
  shown: Shown;
  /** Only for /ui: there is no drone behind it. */
  preview?: boolean;
}) {
  const router = useRouter();
  const [flight, setFlight] = useState(first);
  const [lost, setLost] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [charge, setCharge] = useState(100);
  const [busy, setBusy] = useState(false);
  const [clock] = useState(() => {
    const own = new ServerClock();
    own.hear(first.now);
    return own;
  });
  const { leg, pilot, path, batteries, grounded } = flight;
  const flies = leg !== null && leg.doing !== "LANDED";
  const mine = pilot?.id === person;
  const steers = flies && mine && mayOrder && !["LANDING", "STOPPED"].includes(leg.doing);

  // What others do comes over the line, and what I do comes back as an answer. Whatever is first counts.
  const heard = useCallback(
    (answer: Result<LegNews>, order: FlightOrder["order"]) => {
      if (answer.ok) {
        clock.hear(answer.value.now);
        setFlight((before) => withLeg(before, answer.value));
        if (order !== "STEER") setTrouble(null);
      } else {
        if (answer.code === "SIGN_IN_REQUIRED") window.dispatchEvent(new Event(sessionLost));
        setTrouble(answer.mistakes?.[0]?.detail ?? text.errors[answer.code]);
      }
    },
    [clock],
  );
  const [radio] = useState(() => new Radio(from(first.droneId, organisation), heard));
  useEffect(() => () => radio.end(), [radio]);
  useEffect(() => {
    if (preview) return;
    return listen(first.droneId, organisation, {
      flight: (now) => {
        clock.hear(now.now);
        setFlight((before) => withFlight(before, now));
      },
      leg: (news) => {
        clock.hear(news.now);
        setFlight((before) => withLeg(before, news));
      },
      changed: () => router.refresh(),
      lost: setLost,
    });
  }, [first.droneId, organisation, clock, preview, router]);

  const order = useCallback(
    async (what: Exclude<FlightOrder["order"], "STEER">, full?: number) => {
      setBusy(true);
      if (!preview) await radio.order(what, full);
      setBusy(false);
    },
    [radio, preview],
  );
  const steer = useCallback((sticks: Sticks) => preview || radio.steer(sticks), [radio, preview]);
  const stop = useCallback(() => void order("STOP"), [order]);
  const { pushed, pull } = useSticks(steers, steer, flies && mayOrder ? stop : undefined);

  // The picture in space. Where a browser has no 3D, the plan and the numbers say the same.
  const deck = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const field = useRef<Field | null>(null);
  /** An empty place that says what the words leave free (twin.css). */
  const land = useRef<HTMLDivElement>(null);
  const leave = useCallback(() => {
    // The page may be going away in this moment.
    if (!deck.current || !land.current) return;
    const [all, free] = [deck.current, land.current].map((one) => one.getBoundingClientRect());
    field.current?.leave(free.top - all.top, free.bottom - all.top);
  }, []);
  const [ready, setReady] = useState(false);
  const shape = [shown.motors.join(), shown.batteries.join()].join(" ");
  const packs = JSON.stringify(shown.packs);
  useEffect(() => {
    let gone = false;
    void import("./field")
      .then(({ Field }) => {
        if (gone) return;
        field.current = new Field(canvas.current!, shown, clock.now);
        leave();
        setReady(true);
      })
      .catch(() => {});
    return () => {
      gone = true;
      field.current?.end();
      field.current = null;
      setReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shape, clock]);
  useEffect(() => {
    const free = new ResizeObserver(leave);
    free.observe(land.current!);
    return () => free.disconnect();
  }, [leave]);
  useEffect(() => field.current?.show(flight.flightId, path), [flight.flightId, path, ready]);
  useEffect(() => field.current?.fill(JSON.parse(packs) as Shown["packs"]), [packs, ready]);

  // The instruments.
  useEffect(() => {
    let frame = 0;
    let written = 0;
    const draw = (time: number) => {
      const now = clock.now();
      const place = leg ? placeAt(leg, now) : { east: 0, north: 0, height: 0, heading: 0 };
      const full = leg ? chargeAt(leg, now) : 0;
      const { style } = deck.current!;
      style.setProperty("--east", `${place.east}`);
      style.setProperty("--south", `${-place.north}`);
      style.setProperty("--height", `${place.height}`);
      style.setProperty("--heading", `${place.heading}`);
      style.setProperty("--charge", `${full}`);
      deck.current!.querySelector(".t-now")!.setAttribute("d", leg ? lineOf(pointsOf(leg, now)) : "");
      // Digits that change with every picture are only noise.
      if (time - written > 150 || !flies) {
        written = time;
        const speed = leg && flies ? Math.hypot(leg.motion.forward, leg.motion.sideways) : 0;
        const says: Record<string, string> = {
          height: t.metres(place.height),
          speed: t.speed(speed),
          far: t.metres(Math.hypot(place.east, place.north)),
          charge: percent(full),
          left:
            !leg?.drain || leg.doing === "LANDING"
              ? ""
              : full > chargeLimit + 0.01
                ? t.lasts((full - chargeLimit) / leg.drain)
                : t.lands(Math.max(0, full - chargeEmpty) / leg.drain),
        };
        for (const digits of deck.current!.querySelectorAll<HTMLElement>("[data-number]")) {
          const value = says[digits.dataset.number!];
          if (digits.textContent !== value) digits.textContent = value;
        }
      }
      if (flies) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [leg, flies, clock]);
  // The legs that are over. The last one grows with the drone.
  const way = useMemo(
    () => lineOf(path.slice(0, -1).flatMap((one, i) => pointsOf(one, Date.parse(path[i + 1].since)))),
    [path],
  );

  const known = path[0]?.number === 1 && leg?.doing === "LANDED";
  const [battery] = batteries;
  return (
    <section
      ref={deck}
      className={ready ? "a-field t-flight t-ready" : "a-field t-flight"}
      aria-labelledby="flight"
      style={{ "--charge": leg?.charge ?? 0 } as CSSProperties}
    >
      <canvas key={shape} ref={canvas} className="t-canvas" role="img" aria-label={t.scene(flight.code)} />
      <div className="t-says">
        <h1 id="flight" className="a-title">
          {flight.code} <span className="a-simulated t-tag">{text.basis.SIMULATED}</span>
        </h1>
        <p className="a-lead" role="status">
          {lost ? t.lost : sentence(leg, pilot?.name ?? null, mine)}
        </p>
        {steers && <p className="a-soft t-hands">{t.yours}</p>}
        {flies && !mine && (
          <p className="a-soft">{mayOrder ? t.watchAndStop(pilot?.name) : t.watch(pilot?.name)}</p>
        )}
        {flies && (
          <div className="t-full">
            <strong data-number="charge" />
            <Charge />
            <p className="a-soft" data-number="left" />
          </div>
        )}
      </div>
      <div className="t-map">
        <Plan way={way} />
        {flies && (
          <dl className="t-numbers">
            {(["height", "speed", "far"] as const).map((name) => (
              <div key={name}>
                <dt>{t.numbers[name]}</dt>
                <dd data-number={name} />
              </div>
            ))}
          </dl>
        )}
      </div>
      <div ref={land} className="t-land" />
      {flies && <Compass />}
      {flies && <Height />}

      <div className="t-orders">
        {trouble && (
          <p className="t-trouble" role="alert">
            {trouble}
          </p>
        )}
        {flies ? (
          mayOrder && (
            <div className="a-actions">
              {leg.doing === "STOPPED" && leg.why === "PILOT" ? (
                <Button kind="field" large busy={busy} onClick={() => order("GO_ON")}>
                  {t.goOn}
                </Button>
              ) : (
                leg.doing !== "STOPPED" && (
                  <Button kind="field" large onClick={() => order("STOP")}>
                    {t.stop}
                  </Button>
                )
              )}
              {leg.doing !== "LANDING" && (
                <Button kind="field-plain" large onClick={() => order("LAND")}>
                  {t.land}
                </Button>
              )}
            </div>
          )
        ) : known || grounded || mayOrder ? (
          <div className="t-card t-start">
            {known && (
              <p>
                <span className="a-strong">
                  {t.landed(Date.parse(leg.since) - Date.parse(path[0].since), path[0].charge - leg.charge)}
                </span>{" "}
                {battery && (
                  <Link className="a-link" href={`/parts/${battery.id}/history`}>
                    {t.inHistory(battery.code)}
                  </Link>
                )}
              </p>
            )}
            {grounded ? (
              <>
                <p>{t.grounded[grounded](flight.code)}</p>
                <ButtonLink href={`/drones/${flight.droneId}`}>{t.back(flight.code)}</ButtonLink>
              </>
            ) : (
              mayOrder && (
                <>
                  {battery && !known && <p className="a-soft">{t.aboutBattery(batteries)}</p>}
                  <fieldset className="t-choice">
                    <legend>{t.howFull}</legend>
                    {charges.map((full) => (
                      <label key={full}>
                        <input
                          type="radio"
                          name="charge"
                          checked={charge === full}
                          onChange={() => setCharge(full)}
                        />
                        <span>
                          <strong>{percent(full)}</strong>
                          <small>{t.short((full - chargeLimit) / flight.drain)}</small>
                        </span>
                      </label>
                    ))}
                  </fieldset>
                  <Button kind="main" large busy={busy} onClick={() => order("TAKE_OFF", charge)}>
                    {known ? t.again : t.takeOff}
                  </Button>
                </>
              )
            )}
          </div>
        ) : null}
      </div>
      {flies && mine && mayOrder && (
        <div className={steers ? "t-sticks" : "t-sticks t-resting"} inert={!steers}>
          <Stick
            name={t.left.name}
            hint={t.left.keys}
            words={t.left.ways}
            keys={pushed.left}
            onPush={pull("left")}
          />
          <Stick
            name={t.right.name}
            hint={t.right.keys}
            words={t.right.ways}
            keys={pushed.right}
            onPush={pull("right")}
          />
        </div>
      )}
    </section>
  );
}
