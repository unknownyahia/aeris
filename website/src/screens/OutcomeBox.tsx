import type { Decision } from "@/api/types";
import { text } from "@/text";
import { Icon, type IconName } from "@/ui";
import { Link } from "@/ui/link";
import { byRoute, how, type How } from "./decision-facts";

const signs: Record<How, IconName | null> = { good: "check", better: "plus", worse: "close", open: null };
const key = text.reports.key;

/** One decision as a box: a sign and a colour say how it turned out. `named` when no words stand next to it. */
export function Box({ how, small, named }: { how: How; small?: boolean; named?: boolean }) {
  const sign = signs[how];
  return (
    <span
      className={`s-box s-box-${how}${small ? " s-box-small" : ""}`}
      {...(named ? { role: "img", "aria-label": key[how] } : { "aria-hidden": true })}
    >
      {sign && <Icon name={sign} size={small ? 14 : 18} weight={2.6} />}
    </span>
  );
}

/** What the boxes mean. */
export function BoxKey({ only }: { only?: How[] }) {
  return (
    <ul className="s-key">
      {(Object.keys(key) as How[])
        .filter((k) => !only || only.includes(k))
        .map((k) => (
          <li key={k}>
            <Box how={k} small />
            {key[k]}
          </li>
        ))}
    </ul>
  );
}

/** Decisions by what was chosen. Each box leads to its decision. */
export function Boxes({ decisions }: { decisions: Decision[] }) {
  return (
    <ul className="a-lines">
      {byRoute(decisions).map(({ route, list }) => (
        <li className="a-line" key={route}>
          <span className="a-strong s-route">{text.routes[route].name}</span>
          <span className="s-boxes">
            {[...list].reverse().map((d) => (
              <Link
                key={d.id}
                className="s-box-link"
                href={`/decisions/${d.id}`}
                aria-label={text.decide.alikeOne(d.part.code, key[how(d.outcomes)])}
                title={text.decide.alikeOne(d.part.code, key[how(d.outcomes)])}
              >
                <Box how={how(d.outcomes)} small />
              </Link>
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}
