import type { FlightNow, Leg, LegNews } from "@/api/types";

type Heard = {
  /** Everything about the flight, at the beginning of each line. */
  flight?: (now: FlightNow) => void;
  leg?: (news: LegNews) => void;
  /** Something else about the drone is different now, for example its battery. Read it again. */
  changed: () => void;
  /** Nothing has come through for a while. Or it is fine again. */
  lost?: (lost: boolean) => void;
};

/** The backend says something at least every 15 seconds. After this time a silent line counts as broken. */
const SILENCE = 25_000;

/**
 * Listens to a drone, until the function that comes back is called. The line ends every two minutes and when the signal
 * is weak, and then a new one begins. A page that nobody sees does not listen, because a browser has only six lines to
 * one website.
 */
export function listen(drone: string, organisation: string, heard: Heard): () => void {
  let line: EventSource | undefined;
  let again: ReturnType<typeof setTimeout> | undefined;
  let trouble: ReturnType<typeof setTimeout> | undefined;
  let silent: ReturnType<typeof setTimeout> | undefined;
  let first = true;

  const close = () => {
    line?.close();
    clearTimeout(again);
    clearTimeout(trouble);
    clearTimeout(silent);
    trouble = undefined;
  };
  const open = () => {
    close();
    const own = (line = new EventSource(`/drones/${drone}/live?organisation=${organisation}`));
    // A browser does not notice that nothing comes through any more.
    const alive = () => {
      clearTimeout(silent);
      silent = setTimeout(() => {
        heard.lost?.(true);
        open();
      }, SILENCE);
    };
    alive();
    for (const word of ["flight", "leg", "changed", "here"]) own.addEventListener(word, alive);
    own.addEventListener("flight", (event) => {
      clearTimeout(trouble);
      trouble = undefined;
      heard.lost?.(false);
      heard.flight?.(JSON.parse(event.data) as FlightNow);
      // Between two lines something may have happened that nobody told.
      if (!first) heard.changed();
      first = false;
    });
    own.addEventListener("leg", (event) => heard.leg?.(JSON.parse(event.data) as LegNews));
    own.addEventListener("changed", () => heard.changed());
    own.onerror = () => {
      trouble ??= setTimeout(() => heard.lost?.(true), 4000);
      // The browser tries again by itself, but not after an answer such as "nobody is signed in".
      if (own.readyState === EventSource.CLOSED) again = setTimeout(open, 5000);
    };
  };
  const look = () => (document.visibilityState === "visible" ? open() : close());
  document.addEventListener("visibilitychange", look);
  look();
  return () => {
    document.removeEventListener("visibilitychange", look);
    close();
  };
}

/** The flight with a new leg. The same leg often comes twice: as the answer to an order, and over the line. */
export function withLeg(flight: FlightNow, { flightId, pilot, leg }: LegNews): FlightNow {
  if (flight.flightId !== flightId) return { ...flight, flightId, pilot, leg, path: [leg] };
  if (flight.leg && leg.number <= flight.leg.number) return flight;
  return { ...flight, pilot, leg, path: [...flight.path, leg] };
}

/** What a new line says, together with the older legs that this page has seen itself. */
export function withFlight(flight: FlightNow, now: FlightNow): FlightNow {
  if (flight.flightId !== now.flightId) return now;
  const begins = now.path[0]?.number ?? 1;
  const all: Leg[] = [...flight.path.filter((leg) => leg.number < begins), ...now.path];
  const last = now.leg?.number ?? 0;
  const newer = flight.path.filter((leg) => leg.number > last);
  return { ...now, path: [...all, ...newer], leg: newer.at(-1) ?? now.leg };
}
