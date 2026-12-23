"use client";
import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Icon } from "@/ui/icons";

/** How far a stick is pushed to the right and to the top, from -1 to 1. */
export type Push = { x: number; y: number };
export const middle: Push = { x: 0, y: 0 };
const ways = [
  ["up", 0, 1],
  ["right", 1, 0],
  ["down", 0, -1],
  ["left", -1, 0],
] as const;
export type Ways = Record<(typeof ways)[number][0], string>;

/**
 * A stick as on a remote control. A finger or a mouse pulls it, and each of its four arrows is a button that somebody can
 * hold with a key. `keys` is where the keyboard has pushed it.
 */
export function Stick({
  name,
  hint,
  words,
  keys,
  onPush,
}: {
  name: string;
  hint: string;
  words: Ways;
  keys: Push;
  onPush: (push: Push) => void;
}) {
  const plate = useRef<HTMLDivElement>(null);
  const [pulled, setPulled] = useState<Push | null>(null);
  const at = pulled ?? keys;
  const pull = (push: Push | null) => {
    setPulled(push);
    onPush(push ?? middle);
  };
  const follow = (event: PointerEvent) => {
    const { left, top, width } = plate.current!.getBoundingClientRect();
    const x = ((event.clientX - left) / width) * 2 - 1;
    const y = 1 - ((event.clientY - top) / width) * 2;
    // The whole way of the stick is a little shorter than the plate, and close to the middle it does nothing.
    const far = Math.hypot(x, y) / 0.72;
    const push = far < 0.12 ? 0 : Math.min(1, far) / (far * 0.72);
    pull({ x: Math.round(x * push * 100) / 100, y: Math.round(y * push * 100) / 100 });
  };
  const hold = (push: Push) => ({
    onKeyDown: (event: KeyboardEvent) => {
      if (![" ", "Enter"].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) pull(push);
    },
    onKeyUp: () => pulled && pull(null),
    onBlur: () => pulled && pull(null),
  });
  return (
    <div className="t-stick" role="group" aria-label={name}>
      <div
        ref={plate}
        className="t-plate"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          follow(event);
        }}
        onPointerMove={(event) => event.currentTarget.hasPointerCapture(event.pointerId) && follow(event)}
        onPointerUp={() => pull(null)}
        onPointerCancel={() => pull(null)}
        onLostPointerCapture={() => pulled && pull(null)}
      >
        {ways.map(([way, x, y]) => (
          <button
            key={way}
            type="button"
            className={`t-arrow t-arrow-${way}`}
            aria-label={words[way]}
            title={words[way]}
            {...hold({ x, y })}
          >
            <Icon name="down" size={18} weight={2.4} />
          </button>
        ))}
        <span
          className="t-knob"
          style={{ transform: `translate(${at.x * 90}%, ${at.y * -90}%)` }}
          aria-hidden="true"
        />
      </div>
      <p className="a-note">
        <strong>{name}</strong>
        <span className="t-keys">{hint}</span>
      </p>
    </div>
  );
}
