import type { PartSummary } from "@/api/types";
import { Code, HealthBar } from "@/ui";
import { whereText } from "./battery-facts";

/** The battery that somebody means, or does not mean: its code, what is left, and where it is. */
export function OtherBattery({ part, number }: { part: PartSummary; number?: string }) {
  return (
    <div className="s-other">
      <p>
        <Code>{part.code}</Code>
        {number && <span className="a-note">{number}</span>}
      </p>
      <HealthBar health={part.health} width={92} />
      <p className="a-note">{whereText(part.where)}</p>
    </div>
  );
}
