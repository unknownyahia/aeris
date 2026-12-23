import { text } from "@/text";
import { percent } from "@/ui/format";
import { stateOf } from "@/ui/health";
import { around, blades, inside, outline } from "@/twin/shape";

/** A place for a battery: `null` is empty, and `left: null` is a battery without a result. */
export type Cell = { left: number | null; simulated?: boolean } | null;

const words = (cell: Cell) => {
  if (!cell) return text.drone.noBattery;
  if (cell.left == null) return text.health.never;
  const says = text.health.read(percent(cell.left), text.health[stateOf(cell.left)]);
  return cell.simulated ? `${says}, ${text.basis.SIMULATED.toLowerCase()}` : says;
};

/**
 * A drone from above, with as many arms as it has motors. The batteries in the middle are filled to what is left.
 * Without `code` it is a model: the places are there, and nothing is in them.
 */
export function DroneDrawing({
  code,
  motors,
  batteries,
}: {
  code?: string;
  motors: number;
  batteries: Cell[];
}) {
  // A drone whose motors AERIS does not follow gets four plain arms. Without any, nobody would see a drone in it.
  const { reach, spots } = around(motors || 4);
  const { cell, top, bottom, at } = inside(batteries.length);
  const size = Math.round(cell.width / 3.05);
  const madeUp = batteries.some((b) => b?.left != null && b.simulated);
  const t = text.droneModels;
  const label = code
    ? text.drone.picture(code, motors, batteries.map(words))
    : motors
      ? t.picture(motors, batteries.length)
      : t.pictureNoMotors(batteries.length);
  return (
    <svg role="img" aria-label={label} viewBox="0 0 600 500" className="a-chart">
      {spots.map(([x, y]) => (
        <g key={`${x} ${y}`} strokeLinecap="round">
          <path d={`M300 250L${x} ${y}`} stroke="var(--field-line)" strokeWidth="26" />
          <path d={`M300 250L${x} ${y}`} stroke="var(--field-raised)" strokeWidth="20" />
        </g>
      ))}
      {spots.map(([x, y], i) => (
        <g key={`${x} ${y}`} transform={`translate(${x} ${y}) scale(${reach / 92})`}>
          <circle
            r="92"
            fill="var(--field-raised)"
            fillOpacity="0.55"
            stroke="var(--field-line)"
            strokeWidth="1.5"
            strokeDasharray="3 7"
          />
          {motors > 0 && (
            <>
              <path d={blades} transform={i % 2 ? "scale(1 -1)" : undefined} fill="var(--on-field-2)" />
              <circle r="21" fill="var(--field)" stroke="var(--on-field)" strokeWidth="2.5" />
              <circle r="7" fill="var(--on-field)" />
            </>
          )}
        </g>
      ))}
      <g stroke="var(--on-field)" strokeWidth="2.5" strokeLinejoin="round">
        <path
          d={`M${outline(batteries.length)
            .map((point) => point.join(" "))
            .join("L")}Z`}
          fill="var(--field)"
        />
        <path d={`M285 ${top - 32}l15-20 15 20`} fill="none" />
      </g>
      {batteries.map((battery, i) => {
        const { x, y } = at(i);
        const { width, height } = cell;
        const known = battery?.left ?? null;
        const full = ((height - 4) * (known ?? 0)) / 100;
        const level = y + height - 2 - full;
        return (
          <g key={i}>
            <rect
              {...{ x, y, width, height }}
              rx="4"
              fill="var(--field-raised)"
              stroke={battery ? "var(--on-field)" : "var(--on-field-2)"}
              strokeWidth="2.5"
              strokeDasharray={known == null ? "5 5" : undefined}
            />
            {known != null && (
              <g className={`a-${stateOf(known)}`}>
                <rect x={x + 2} y={level} width={width - 4} height={full} fill="var(--tone-fill)" />
                <path
                  d={`M${x - 4} ${level - 4.5}v9M${x + width + 4} ${level - 4.5}v9M${x - 4} ${level}h${width + 8}`}
                  stroke="var(--mark-on-field)"
                  strokeWidth="4"
                />
              </g>
            )}
            {battery && (
              <text
                x={x + width / 2}
                y={y + height / 2 + size * 0.88}
                textAnchor="middle"
                fontSize={size}
                fontWeight="760"
                fill="var(--on-field)"
              >
                {known == null ? "?" : percent(known)}
              </text>
            )}
          </g>
        );
      })}
      {madeUp && (
        <text
          x="300"
          y={batteries.length === 1 ? 293 : bottom + 20}
          textAnchor="middle"
          fontSize="13"
          fontWeight="600"
          fill="var(--on-field)"
        >
          {text.basis.SIMULATED.toLowerCase()}
        </text>
      )}
    </svg>
  );
}
