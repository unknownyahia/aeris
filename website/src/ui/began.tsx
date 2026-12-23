import { text } from "@/text";
import { clock, longDay } from "./format";

const t = text.typed;

/** What stands in this form comes from before: the phone was locked, or the browser closed. */
export function Began({ since, now, onFresh }: { since: number | null; now: string; onFresh: () => void }) {
  if (!since) return null;
  const at = new Date(since).toISOString();
  return (
    <p className="a-began" role="status">
      {longDay(at) === longDay(now) ? t.since(clock(at)) : t.sinceDay(longDay(at, now))}
      <button type="button" className="a-link" onClick={onFresh}>
        {t.fresh}
      </button>
    </p>
  );
}
