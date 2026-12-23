import { chargeLimit, edge, top, type Place } from "./leg";

// The instruments of a flight. `Flight` writes where the drone is into CSS variables, for every picture, and the styles
// move the marks (twin.css). What they show also stands there in words and numbers.

const letters = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
/** Points for one degree on the band of the compass. */
const step = 2.2;

/** Where the nose points to. The band goes round, so it is drawn a little more than once. */
export function Compass() {
  const marks = Array.from({ length: 49 }, (_, i) => (i - 6) * 10);
  return (
    <svg className="t-compass" viewBox="-130 0 260 44" aria-hidden="true">
      <g className="t-band">
        {marks.map((degrees) => (
          <path key={degrees} d={`M${degrees * step} 0v${degrees % 30 ? 6 : 11}`} />
        ))}
        {marks
          .map((degrees) => degrees * 4.5)
          .filter((degrees) => degrees >= -90 && degrees <= 450)
          .map((degrees) => (
            <text key={degrees} x={degrees * step} y="27">
              {letters[(((degrees / 45) % 8) + 8) % 8]}
            </text>
          ))}
      </g>
      <path className="t-hand" d="M0 0v13" />
    </svg>
  );
}

/** How high it is, on a rule from the ground to where the simulation ends. */
export function Height() {
  return (
    <svg className="t-height" viewBox="0 0 74 268" aria-hidden="true">
      {Array.from({ length: top + 1 }, (_, i) => {
        const y = 260 - i * 21;
        return (
          <g key={i}>
            <path d={`M70 ${y}h${i % 4 ? -9 : -18}`} />
            {i % 4 === 0 && (
              <text x="44" y={y + 4.5}>
                {i}
              </text>
            )}
          </g>
        );
      })}
      <path d="M70 8v252" />
      <path className="t-hand" d="M74 260h-26" />
    </svg>
  );
}

/** Places as a line on the plan. North is at the top. */
export const lineOf = (places: Place[]) =>
  places.map(({ east, north }, i) => `${i ? "L" : "M"}${east.toFixed(2)} ${(-north).toFixed(2)}`).join("");

/** The field from above, with the way of the drone. `Flight` draws the end of the way, up to where the drone is now. */
export function Plan({ way }: { way: string }) {
  return (
    <svg
      className="t-plan"
      viewBox={`${-edge - 2} ${-edge - 2} ${2 * edge + 4} ${2 * edge + 4}`}
      aria-hidden="true"
    >
      <rect x={-edge} y={-edge} width={2 * edge} height={2 * edge} />
      {[5, 10, 15, 20].map((r) => (
        <circle key={r} r={r} />
      ))}
      <path className="t-pad" d="M0 0V-1.8A1.8 1.8 0 0 1 1.8 0H-1.8A1.8 1.8 0 0 0 0 1.8Z" />
      <path className="t-way" d={way} />
      <path className="t-way t-now" />
      <path className="t-craft" d="M0 -2.2L1.7 1.7L0 .8L-1.7 1.7Z" />
    </svg>
  );
}

/** What is left in the battery, with the mark where the drone stops by itself. */
export function Charge() {
  return (
    <div className="t-charge" aria-hidden="true">
      <i />
      <b style={{ insetInlineStart: `${chargeLimit}%` }} />
    </div>
  );
}
