"use client";
import { useState } from "react";
import { text } from "@/text";
import { ButtonLink, Code, Pack, stateOf, type State } from "@/ui";
import { amount, percent as asPercent } from "@/ui/format";

type Cell = { id: string; code: string; percent: number | null; left: string; where: string };
type Counts = Record<"good" | "worn" | "weak" | "none", number>;
const t = text.parts;
const groups: State[] = ["good", "worn", "weak", "none"];

/** The battery that needs somebody most: the weakest one, or simply the first when none is tested. */
const weakest = (cells: Cell[]) =>
  cells.reduce<Cell | undefined>(
    (low, c) => (c.percent != null && c.percent < (low?.percent ?? Infinity) ? c : low),
    undefined,
  ) ?? cells[0];

/** The rack. A click on a cell shows which battery it is and where, a second step opens it. */
export function PartsRack({ cells, counts }: { cells: Cell[]; counts: Counts }) {
  const [chosen, setChosen] = useState(weakest(cells)?.id);
  const one = cells.find((c) => c.id === chosen);
  return (
    <>
      <div className="s-rack">
        {groups.map((state) => {
          const list = cells
            .filter((c) => stateOf(c.percent) === state)
            .sort((a, b) => (b.percent ?? 0) - (a.percent ?? 0));
          if (!counts[state]) return null;
          return (
            <section
              key={state}
              style={{
                flexGrow: Math.max(4, list.length),
                flexBasis: `${Math.min(list.length, 14) * 50 + 20}px`,
              }}
            >
              <h2>
                <span className="a-count">{amount(counts[state])}</span> {text.health[state]}
                <span className="a-soft">{text.comma + t.groups[state]}</span>
              </h2>
              <div className="a-rack">
                {list.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="a-cell"
                    aria-pressed={c.id === chosen}
                    aria-label={text.listed(
                      c.code,
                      c.percent == null
                        ? text.health.never
                        : text.health.read(asPercent(c.percent), text.health[state]),
                    )}
                    onClick={() => setChosen(c.id)}
                  >
                    <Pack percent={c.percent} />
                    {c.percent == null ? "?" : Math.round(c.percent)}
                  </button>
                ))}
                {counts[state] > list.length && (
                  <span className="a-note">{t.more(counts[state] - list.length)}</span>
                )}
              </div>
            </section>
          );
        })}
      </div>
      {one && (
        <div className="s-chosen" aria-live="polite">
          <Code>{one.code}</Code>
          <span>
            {one.percent != null && <strong>{asPercent(one.percent)} </strong>}
            {one.left}
          </span>
          <span>{one.where}</span>
          <ButtonLink kind="field" href={`/parts/${one.id}`}>
            {text.actions.open}
          </ButtonLink>
        </div>
      )}
    </>
  );
}
