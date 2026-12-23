"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Slot } from "@/api/types";
import { text } from "@/text";
import { ButtonLink, Button } from "@/ui/controls";
import type { Pack } from "./drone";
import type { Inspect } from "./inspect";

/** One place in a drone, in words: what the model in space shows, somebody else hears. */
export type TwinPlace = {
  code: string;
  name: string;
  category: Slot["category"];
  part: { code: string; href: string } | null;
  /** "83% left, good" or "Not assessed yet". Empty when nothing is in it. */
  health: string;
  /** The number alone, as it stands over the part, and whether it is made up. */
  number: string | null;
  simulated: boolean;
  since: string | null;
  swap: string | null;
  pack: Pack;
};

/**
 * The drone in space, over its drawing. The drawing is there from the beginning and stays where a browser has no 3D. What
 * the model shows also stands in the list next to it, so nobody needs it.
 */
export function Twin({ code, places, children }: { code: string; places: TwinPlace[]; children: ReactNode }) {
  const t = text.twin;
  const canvas = useRef<HTMLCanvasElement>(null);
  const pins = useRef(new Map<string, HTMLElement>());
  const view = useRef<Inspect | null>(null);
  const [ready, setReady] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const seen = places.filter((place) => ["BATTERY", "MOTOR"].includes(place.category));
  const batteries = seen.filter((place) => place.category === "BATTERY");
  const shape = seen.map((place) => place.code).join();
  const packs = JSON.stringify(batteries.map((place) => place.pack));

  useEffect(() => {
    const place = canvas.current!;
    let gone = false;
    // The library for this is larger than all the rest of the page. It comes when the page is there.
    void import("./inspect")
      .then(({ Inspect }) => {
        if (gone) return;
        const of = (category: Slot["category"]) =>
          seen.filter((place) => place.category === category).map((place) => place.code);
        view.current = new Inspect(
          place,
          { motors: of("MOTOR"), batteries: of("BATTERY"), packs: JSON.parse(packs) as Pack[] },
          {
            pin: (code, at) => {
              const pin = pins.current.get(code);
              if (!pin) return;
              pin.style.visibility = at ? "visible" : "hidden";
              if (at) pin.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
            },
            choose: setChosen,
          },
        );
        setReady(true);
      })
      .catch(() => {}); // without WebGL the drawing stays
    return () => {
      gone = true;
      view.current?.end();
      view.current = null;
      setReady(false);
    };
    // Another kind of drone is another model. Other batteries only change what the model shows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shape]);
  useEffect(() => view.current?.fill(JSON.parse(packs) as Pack[]), [packs]);
  useEffect(() => view.current?.choose(chosen), [chosen, ready]);

  const open = seen.find((place) => place.code === chosen);
  return (
    <div className={ready ? "t-twin t-ready" : "t-twin"}>
      <div className="t-drawing">{children}</div>
      <canvas
        key={shape}
        ref={canvas}
        className="t-canvas"
        role="img"
        aria-label={t.model(code)}
        aria-hidden={!ready || undefined}
      />
      {ready && (
        <>
          <ul className={batteries.length > 1 ? "t-pins t-many" : "t-pins"} aria-label={t.places(code)}>
            {seen.map((place) => (
              <li
                key={place.code}
                ref={(pin) => {
                  if (pin) pins.current.set(place.code, pin);
                  else pins.current.delete(place.code);
                }}
              >
                <button
                  type="button"
                  className={place.category === "BATTERY" ? "t-pin t-pin-battery" : "t-pin"}
                  aria-pressed={place.code === chosen}
                  onClick={() => setChosen(place.code === chosen ? null : place.code)}
                >
                  {place.number ? (
                    <span className="t-flag" aria-hidden="true">
                      {place.number}
                      {place.simulated && <small>{text.basis.SIMULATED.toLowerCase()}</small>}
                    </span>
                  ) : (
                    <span className="t-dot" aria-hidden="true" />
                  )}
                  <span className="a-only-read">
                    {[place.name, place.part?.code ?? text.drone.empty, place.health]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <div className="t-about" role="status">
            {open ? (
              <div className="t-card">
                <div>
                  <p className="a-strong">{open.name}</p>
                  <p className="a-soft">
                    {open.part
                      ? [open.part.code, open.health, open.since].filter(Boolean).join(", ")
                      : text.drone.empty}
                  </p>
                </div>
                <div className="a-actions">
                  {open.part && <ButtonLink href={open.part.href}>{t.open}</ButtonLink>}
                  {open.swap && (
                    <ButtonLink href={open.swap} icon={open.part ? "swap" : "plus"}>
                      {open.part ? text.actions.swap : text.drone.putIn}
                    </ButtonLink>
                  )}
                  <Button onClick={() => setChosen(null)}>{t.close}</Button>
                </div>
              </div>
            ) : (
              <p className="t-hint">{t.hint}</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
