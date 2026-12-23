import type { HistoryEntry, Integrity, Part } from "@/api/types";
import { text } from "@/text";
import { Code, Columns, Facts, Frame, Panel, TopBar, type Who } from "@/ui";
import { Link } from "@/ui/link";
import { longDay } from "@/ui/format";
import { plateNumber } from "./number-facts";
import { Events } from "./HistoryScreen";
import { PlaceNow, PlacesBefore } from "./PartPlaces";

export type PartData = {
  who: Who;
  now: string;
  part: Part;
  /** The newest entries. The whole list has its own page. */
  history: HistoryEntry[];
  integrity: Integrity;
};
const t = text.part;

/** A motor or anything else that is no battery: what it is and what happened to it. There is no method for its health yet. */
export function PartScreen({ who, now, part, history, integrity }: PartData) {
  const serial = plateNumber(part);
  return (
    <Frame active="parts" who={who}>
      <TopBar path={[{ label: text.places.parts, href: "/parts" }, { label: part.code }]} />
      <section className="a-field" aria-labelledby="part">
        <h1 id="part" className="a-title">
          {t.title(part.type.category, part.code)}
        </h1>
        <PlaceNow {...{ part, now, who }} />
        <div className="s-part-facts">
          <Facts
            facts={[
              { label: t.type, value: part.type.name },
              { label: t.maker, value: part.type.maker ?? t.unknown },
              { label: text.drone.serial, value: serial ? <Code>{serial.value}</Code> : t.unknown },
              { label: text.drone.registered, value: longDay(part.createdAt) },
            ]}
          />
          <div>
            <h2 className="a-heading">{t.noNumber}</h2>
            <p className="a-lead">{t.noNumberWhat}</p>
          </div>
        </div>
      </section>
      <Columns>
        <Panel
          title={text.drone.happened}
          right={
            <Link className="a-link a-note" href={`/parts/${part.id}/history`}>
              {text.history.all}
            </Link>
          }
        >
          <Events {...{ history, integrity, now, who }} kind="part" />
        </Panel>
        <aside>
          <PlacesBefore {...{ part, now }} />
        </aside>
      </Columns>
    </Frame>
  );
}
