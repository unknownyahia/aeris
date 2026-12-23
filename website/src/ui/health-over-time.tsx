import { text } from "@/text";
import { monthOf, percent, shortDay } from "./format";
import { limits } from "./health";

export type HealthPoint = { on: string; percent: number; uncertainty: number };

const [width, height, left, right, top, bottom] = [760, 268, 48, 744, 26, 226];

/** The health of one battery over time: one line, its uncertainty as a band, and the two limits. */
export function HealthOverTime({ points, now }: { points: HealthPoint[]; now: string }) {
  const sorted = [...points].sort((a, b) => a.on.localeCompare(b.on));
  const first = new Date(sorted[0].on);
  const last = new Date(sorted[sorted.length - 1].on);
  const from = Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 1);
  const months = Math.max(
    3,
    (last.getUTCFullYear() - first.getUTCFullYear()) * 12 + last.getUTCMonth() - first.getUTCMonth() + 1,
  );
  const until = Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + months, 1);
  const low = Math.min(
    50,
    Math.floor((Math.min(...sorted.map((p) => p.percent - p.uncertainty)) - 2) / 10) * 10,
  );
  const x = (at: number) => left + ((at - from) / (until - from)) * (right - left);
  const y = (value: number) => bottom - ((Math.min(105, value) - low) / (100 - low)) * (bottom - top);
  const spot = (p: HealthPoint) => [x(Date.parse(p.on)), y(p.percent)] as const;
  const line = sorted
    .map((p) =>
      spot(p)
        .map((n) => n.toFixed(1))
        .join(","),
    )
    .join(" ");
  const edge = (sign: 1 | -1) =>
    sorted.map((p) => `${x(Date.parse(p.on)).toFixed(1)},${y(p.percent + sign * p.uncertainty).toFixed(1)}`);
  const step = Math.ceil(months / 6);
  const names = Array.from({ length: Math.ceil(months / step) }, (_, i) =>
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + i * step, 15),
  );
  // Numbers at the points, but not where two points nearly touch: the later one wins.
  const named = sorted.filter(
    (p, i) => i === sorted.length - 1 || x(Date.parse(sorted[i + 1].on)) - x(Date.parse(p.on)) > 60,
  );
  const newest = sorted[sorted.length - 1];
  const before = sorted[sorted.length - 2];
  /** The line usually leaves room above a point. Not above the first one, and not when it drops steeply to the last. */
  const below = (p: HealthPoint) =>
    p === newest
      ? !!before && spot(newest)[0] - spot(before)[0] < 60 && before.percent - newest.percent > 2
      : p === sorted[0] && p.percent > 90;
  /** The words of a limit stand on the left, or on the right when a point lies there. */
  const words = (at: number) =>
    sorted.some((p) => spot(p)[0] < left + 150 && Math.abs(spot(p)[1] - at) < 26)
      ? { x: right - 8, y: at, textAnchor: "end" as const }
      : { x: left + 8, y: at };
  return (
    <svg
      className="a-chart"
      role="img"
      aria-label={text.health.over(
        text.listed(...sorted.map((p) => `${percent(p.percent)} (${shortDay(p.on, now)})`)),
      )}
      viewBox={`0 0 ${width} ${height}`}
      fontSize="13"
      fill="var(--ink-2)"
    >
      {[100, limits.good, limits.worn, low].map((v) => (
        <g key={v}>
          <line
            x1={left}
            x2={right}
            y1={y(v)}
            y2={y(v)}
            stroke={v === 100 ? "var(--line)" : "var(--edge)"}
            strokeDasharray={v === limits.good || v === limits.worn ? "2 5" : undefined}
          />
          <text x={left - 10} y={y(v) + 4.5} textAnchor="end">
            {v}%
          </text>
        </g>
      ))}
      <text {...words(y(limits.good) - 8)}>{text.health.goodAbove}</text>
      <text {...words(y(limits.worn) + 18)}>{text.health.weakBelow}</text>
      {names.map((at) => (
        <text key={at} x={x(at)} y={bottom + 24} textAnchor="middle">
          {monthOf(at)}
        </text>
      ))}
      <polygon
        points={[...edge(1), ...edge(-1).reverse()].join(" ")}
        fill="var(--good-fill)"
        fillOpacity="0.2"
      />
      <polyline points={line} fill="none" stroke="var(--ink)" strokeWidth="2.5" strokeLinejoin="round" />
      {sorted.map((p) => {
        const [cx, cy] = spot(p);
        return (
          <circle
            key={p.on}
            cx={cx}
            cy={cy}
            r={p === newest ? 7.5 : 5}
            fill={p === newest ? "var(--mark)" : "var(--paper)"}
            stroke="var(--ink)"
            strokeWidth="2.5"
          />
        );
      })}
      <g fill="var(--ink)" fontWeight="700">
        {named.map((p) => {
          const [cx, cy] = spot(p);
          return (
            <text
              key={p.on}
              x={Math.min(cx, right - 14)}
              y={below(p) ? cy + (p === newest ? 30 : 24) : cy - 16}
              textAnchor="middle"
              fontSize={p === newest ? 19 : 15}
            >
              {percent(p.percent)}
            </text>
          );
        })}
      </g>
    </svg>
  );
}
