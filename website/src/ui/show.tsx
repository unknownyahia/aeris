import type { CSSProperties, ReactNode } from "react";
import { Link } from "./link";
import encodeQR from "qr";
import type { Basis, Health } from "@/api/types";
import { text } from "@/text";
import { amount, measured, percent as asPercent, points, withUnit } from "./format";
import { limits, percentOf, ruler, stateOf, type State } from "./health";
import { Icon, type IconName } from "./icons";

const signs: Record<State, IconName> = { good: "check", worn: "clock", weak: "alert", none: "ask" };
/** Values that move something, as CSS variables. */
const at = (values: Record<string, string | number>) => values as CSSProperties;
const share = (part: number, whole: number) =>
  `${Math.min(100, Math.max(0, (part / whole) * 100)).toFixed(2)}%`;

/** Good, Worn, Weak or "Not enough data": a sign and a word. A made-up result says so. */
export function HealthChip({ health, large }: { health: Health | null | undefined; large?: boolean }) {
  const state = stateOf(percentOf(health));
  return (
    <>
      <Chip tone={state} large={large}>
        {text.health[state]}
      </Chip>
      {health?.simulated && <Source basis="SIMULATED" />}
    </>
  );
}
export function Chip({
  tone,
  large,
  icon,
  children,
}: {
  tone: State;
  large?: boolean;
  icon?: IconName;
  children: ReactNode;
}) {
  return (
    <span className={`a-chip a-${tone}${large ? " a-chip-large" : ""}`}>
      <Icon name={icon ?? signs[tone]} size={large ? 17 : 15} weight={2.4} />
      <span>{children}</span>
    </span>
  );
}

/** What is left, small, for lists. A made-up result has a striped bar and says so. */
export function HealthBar({
  health,
  width,
}: {
  health: Pick<Health, "status" | "retentionPercent" | "simulated"> | null | undefined;
  width?: number;
}) {
  const percent = percentOf(health);
  const state = stateOf(percent);
  const style = at({ "--at": `${percent ?? 0}%`, ...(width ? { "--width": `${width}px` } : {}) });
  const more = percent == null ? " a-health-none" : health?.simulated ? " a-health-made-up" : "";
  return (
    <span className={`a-health a-${state}${more}`} style={style}>
      <span className="a-health-bar" aria-hidden="true" />
      {percent == null ? (
        text.health.never
      ) : (
        <span>
          {asPercent(percent)}
          <span className="a-only-read"> {text.health[state]}</span>
          {health?.simulated && <small> {text.basis.SIMULATED.toLowerCase()}</small>}
        </span>
      )}
    </span>
  );
}

/**
 * What is left of a battery, read off with a caliper. The jaws are as far apart as the test is uncertain.
 * Shows nothing without a valid result, because AERIS never guesses.
 */
export function Caliper({ health, small }: { health: Health | null; small?: boolean }) {
  const left = percentOf(health);
  if (!health || left == null || health.capacityAh == null || !health.ratedCapacityAh) return null;
  const { capacityAh: value, ratedCapacityAh: rated } = health;
  const off = health.capacityUncertaintyAh ?? 0;
  const state = stateOf(left);
  const { marks, numbers } = ruler(rated);
  const read = measured(value, off);
  const exact = withUnit(read.both, "Ah");
  const lost = rated - value;
  return (
    <div
      className={`a-caliper a-${state}${small ? " a-caliper-small" : ""}`}
      role="img"
      aria-label={text.health.caliper(read.value, read.exact!, amount(rated), text.health[state])}
      style={at({
        "--at": share(value, rated),
        "--from": share(value - off, rated),
        "--span": share(2 * off, rated),
        "--to": share(value + off, rated),
        "--shift": `-${share(value, rated)}`,
      })}
    >
      <div className="a-caliper-bar">
        <span className="a-caliper-fill" />
        <span className="a-caliper-limit" style={{ left: `${limits.worn}%` }} />
        <span className="a-caliper-limit" style={{ left: `${limits.good}%` }} />
        {lost / rated > (small ? 0.25 : 0.12) && (
          <span className="a-caliper-lost">
            <span>{text.health.lost(amount(lost, lost % 1 > 0.05 ? 1 : 0))}</span>
          </span>
        )}
        <span className="a-caliper-jaws" />
        <span className="a-caliper-tag">{exact}</span>
      </div>
      <div className="a-caliper-ruler">
        <svg viewBox={`0 0 ${rated} 12`} preserveAspectRatio="none" stroke="var(--number)">
          {marks.map((m) => (
            <line
              key={m.at}
              x1={m.at}
              x2={m.at}
              y1="0"
              y2={m.long ? 12 : 6}
              stroke={m.long ? undefined : "var(--fine)"}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        {numbers.map((n) => (
          <span
            key={n.at}
            className={n.optional && !small ? "a-optional" : undefined}
            hidden={small && n.optional}
            style={{ left: share(n.at, rated) }}
          >
            {amount(n.at)}
          </span>
        ))}
        <strong>{text.health.whenNew(amount(rated))}</strong>
      </div>
      <div
        className="a-caliper-words"
        style={{
          gridTemplateColumns: `${limits.worn}fr ${limits.good - limits.worn}fr ${100 - limits.good}fr`,
        }}
      >
        <span>{text.health.weak}</span>
        <span>{text.health.worn}</span>
        <span>{text.health.good}</span>
      </div>
    </div>
  );
}
/** "± 1 point" */
export const plusMinus = (health: Health | null) =>
  health?.uncertaintyPercent == null ? null : text.health.points(points(health.uncertaintyPercent));

/** One battery as a cell, filled to what is left. */
export function Pack({ percent, size }: { percent: number | null; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className={`a-pack a-${stateOf(percent)}${percent == null ? " a-pack-none" : ""}`}
      style={at({ "--at": `${percent ?? 0}%`, ...(size ? { "--pack": `${size}px` } : {}) })}
    />
  );
}

/** Where a value comes from. Only simulated values are loud, so nobody takes them for real. */
export function Source({ basis }: { basis: Basis }) {
  if (basis === "SIMULATED") return <span className="a-source a-simulated">{text.basis.SIMULATED}</span>;
  const drawing = {
    MEASURED: <path className="a-source-mark" d="M2.5 15V2.5h9V15" stroke="currentColor" strokeWidth="3.5" />,
    ESTIMATED: (
      <path
        d="M1.5 9.5c2-4 4-4 5.5-1.5s3.5 2.5 5.5-1.5"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    ),
    DECLARED: <path d="M2 1.5h10v13H2zM4.5 5.5h5M4.5 8.5h5" stroke="currentColor" strokeWidth="1.6" />,
  }[basis];
  return (
    <span className="a-source">
      <svg className="a-icon" aria-hidden="true" width="14" height="16" viewBox="0 0 14 16" fill="none">
        {drawing}
      </svg>
      <span>{text.basis[basis]}</span>
    </span>
  );
}

/** A code that people compare letter by letter. */
export function Code({ children, href, plain }: { children: string; href?: string; plain?: boolean }) {
  const name = plain ? "a-code a-code-plain" : "a-code";
  return href ? (
    <Link className={name} href={href}>
      {children}
    </Link>
  ) : (
    <span className={name}>{children}</span>
  );
}

/** A sentence in which a code like BAT-0142 never breaks at its dash. */
export function Sentence({ children }: { children: string }) {
  return children.split(/([A-Z]{2,}-\d+)/).map((piece, i) =>
    i % 2 ? (
      <span key={i} className="a-whole">
        {piece}
      </span>
    ) : (
      piece
    ),
  );
}

/** The type plate, like the one riveted on the real battery. */
export function TypePlate({
  maker,
  what,
  facts,
  foot,
  corner,
  small,
}: {
  maker: string;
  what: string;
  facts: { label: string; value: ReactNode }[];
  foot?: { label: string; value: ReactNode }[];
  corner?: ReactNode;
  small?: boolean;
}) {
  const edge = small ? 7 : 10;
  return (
    <div className={small ? "a-plate a-plate-small" : "a-plate"}>
      {(["left", "right"] as const).map((x) =>
        (["top", "bottom"] as const).map((y) => (
          <span key={x + y} className="a-rivet" aria-hidden="true" style={{ [x]: edge, [y]: edge }} />
        )),
      )}
      <div className="a-plate-head">
        <div>
          <p className="a-plate-maker" lang="en">
            {maker}
          </p>
          <small>{what}</small>
        </div>
        {corner}
      </div>
      <dl className="a-plate-facts">
        {facts.map((f) => (
          <div key={f.label}>
            <dt>{f.label}</dt>
            <dd>{f.value}</dd>
          </div>
        ))}
      </dl>
      {foot && (
        <dl className="a-plate-foot">
          {foot.map((f) => (
            <div key={f.label}>
              <dt>{f.label}</dt>
              <dd>{f.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

/**
 * A QR code for an address. It is written in capitals, because those need less room: the squares get larger, and a phone
 * finds the code from further away. An address means the same in capitals, and `src/proxy.ts` sees to it that ours does.
 * Of the levels against damage, it takes the strongest that needs no smaller squares (docs/decisions/0044).
 */
export function QrCode({
  value,
  size,
  label,
  color = "currentColor",
}: {
  value: string;
  size: number | string;
  label: string;
  color?: string;
}) {
  // The library draws a white frame of at least one square around it. Ours is the frame of the picture below.
  const [good, best] = (["quartile", "high"] as const).map((ecc) =>
    encodeQR(value.toUpperCase(), "raw", { ecc, border: 1 }),
  );
  const code = best.length === good.length ? best : good;
  const n = code.length - 2;
  let path = "";
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      let run = 0;
      while (x + run < n && code[y + 1][x + run + 1]) run++;
      if (run) path += `M${x} ${y}h${run}v1h-${run}z`;
      x += run;
    }
  return (
    <svg
      className="a-qr"
      role={label ? "img" : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
      width={size}
      height={size}
      viewBox={`-1 -1 ${n + 2} ${n + 2}`}
      shapeRendering="crispEdges"
    >
      <path d={path} fill={color} />
    </svg>
  );
}

/** How many of each kind, as one divided bar. With an address, a kind can be chosen, and `current` is the chosen one. */
export function Tally({
  parts,
}: {
  parts: { tone: State; count: number; label: string; dashed?: boolean; href?: string; current?: boolean }[];
}) {
  return (
    <div className="a-tally">
      {parts
        .filter((p) => p.count > 0)
        .map((p) => (
          <div
            key={p.label}
            className={`a-${p.tone}${p.dashed ? " a-dashed" : ""}`}
            style={at({ "--share": p.count })}
          >
            <strong className="a-count">{amount(p.count)}</strong>
            <span>
              {p.href ? (
                <Link className="a-link" href={p.href} aria-current={p.current ? "true" : undefined}>
                  {p.label}
                </Link>
              ) : (
                p.label
              )}
            </span>
          </div>
        ))}
    </div>
  );
}
/** Small boxes: filled ones are done. Without a label they are decoration for a sentence next to them. */
export function Slots({
  done,
  of,
  label,
  large,
}: {
  done: number;
  of: number;
  label?: string;
  large?: boolean;
}) {
  return (
    <span
      className={large ? "a-slots a-slots-large" : "a-slots"}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      {Array.from({ length: of }, (_, i) => (
        <i key={i} className={i < done ? "a-full" : undefined} />
      ))}
    </span>
  );
}

/** What happened one after the other, newest first. */
export function Steps({ steps }: { steps: { title: ReactNode; note: ReactNode }[] }) {
  return (
    <ol className="a-steps">
      {steps.map((s, i) => (
        <li key={i}>
          <strong>{s.title}</strong>
          <span className="a-note">{s.note}</span>
        </li>
      ))}
    </ol>
  );
}
export function Facts({ facts }: { facts: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="a-facts">
      {facts.map((f) => (
        <div key={f.label}>
          <dt>{f.label}</dt>
          <dd>{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}
