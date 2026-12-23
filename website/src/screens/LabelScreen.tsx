import type { Label, Part, Permission } from "@/api/types";
import { text } from "@/text";
import { Columns, Empty, Frame, Head, Panel, TopBar, type Save, type Who } from "@/ui";
import { longDay } from "@/ui/format";
import { LabelLost } from "./LabelLost";
import { LabelPrint } from "./LabelPrint";
import { LabelSticker, stickerOf } from "./LabelSticker";

export type LabelData = {
  who: Who;
  now: string;
  may: Permission[];
  part: Pick<Part, "id" | "code" | "type" | "identifiers" | "labels" | "holder" | "owner">;
  /** This AERIS has no address that a phone could open. */
  onThisComputer: boolean;
  /** POST /parts/{id}/labels */
  replace: Save<[reason: string], Label>;
};
const t = text.label;

/** The sticker of one battery: how it looks, how it is printed, and what to do when it is lost. */
export function LabelScreen({ who, now, may, part, onThisComputer, replace }: LabelData) {
  const label = part.labels.find((l) => !l.voidedAt);
  const old = part.labels.filter((l) => l.voidedAt);
  const serialNumber = part.identifiers.find((n) => n.scheme === "MAKER_SERIAL")?.value ?? null;
  const sticker = label && stickerOf({ ...part, serialNumber }, label);
  const inHand = [part.owner.id, part.holder.id].includes(who.organisationId);
  return (
    <Frame active="parts" who={who}>
      <TopBar
        path={[
          { label: text.places.parts, href: "/parts" },
          { label: part.code, href: `/parts/${part.id}` },
          { label: t.title },
        ]}
      />
      <Head title={t.head(part.code)} lead={t.lead} />
      <Columns main={1.5}>
        <div className="a-stack">
          <Panel>
            {sticker ? (
              <div className="s-showcase">
                <LabelSticker {...sticker} />
                <p className="a-soft">{t.where}</p>
              </div>
            ) : (
              <Empty title={t.none} />
            )}
          </Panel>
          {old.length > 0 && (
            <Panel title={t.before}>
              <ul className="s-old-labels">
                {old.map((l) => (
                  <li key={l.token}>
                    <code className="a-code">
                      {l.token.slice(0, 8)} {l.token.slice(8, 16)}
                    </code>
                    <span>{l.reason}</span>
                    <span className="a-note">{t.ended(longDay(l.voidedAt!, now), l.voidedBy?.name)}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
        <aside className="a-stack">
          {sticker && <LabelPrint key={sticker.token} labels={[sticker]} onThisComputer={onThisComputer} />}
          {inHand && may.includes("ASSET_ADD") && <LabelLost key="lost" replace={replace} />}
        </aside>
      </Columns>
    </Frame>
  );
}
