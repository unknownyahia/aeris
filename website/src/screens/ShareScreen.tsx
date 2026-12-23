import type { AccessGrant, NewGrant, OrganisationShort, Part, Partners, Transfer } from "@/api/types";
import { text } from "@/text";
import { calendarDay } from "@/ui/format";
import { Columns, Empty, Frame, Head, Panel, TopBar, type Save, type Who } from "@/ui";
import { SharedNow, ShareForm } from "./ShareForm";
import { isOpen } from "./share-facts";

export type ShareData = {
  who: Who;
  now: string;
  part: Part;
  /** GET /partners */
  partners: Partners;
  /** GET /access-grants?direction=GIVEN&partId= */
  grants: AccessGrant[];
  /** GET /partners/{code} */
  find: Save<[code: string], OrganisationShort>;
  /** POST /access-grants */
  give: Save<[grant: NewGrant], AccessGrant>;
  /** POST /parts/{partId}/transfer, with the version that this page shows */
  move: Save<[transfer: Transfer], undefined>;
  /** DELETE /access-grants/{grantId} */
  end: Save<[grantId: string], undefined>;
};
const t = text.shareIt;

/** Opens one battery for another organisation, hands it over, or sells it. */
export function ShareScreen({ who, now, part, partners, grants, find, give, move, end }: ShareData) {
  const own = part.owner.id === who.organisationId;
  const open = grants.filter((g) => isOpen(g, now));
  const today = calendarDay(now);
  return (
    <Frame active="parts" who={who}>
      <TopBar
        path={[
          { label: text.places.parts, href: "/parts" },
          { label: part.code, href: `/parts/${part.id}` },
          { label: text.actions.share },
        ]}
      />
      <Head title={t.title(part.code)} lead={t.lead} />
      {own ? (
        <ShareForm
          {...{ today, find, give, move }}
          part={{ id: part.id, code: part.code, installed: part.where.state === "INSTALLED" }}
          partners={partners.items}
          beside={
            <aside>
              <Panel title={t.now}>
                <SharedNow
                  {...{ now, move, end }}
                  grants={open}
                  holder={part.holder.id === part.owner.id ? null : part.holder}
                  ownerId={part.owner.id}
                />
              </Panel>
            </aside>
          }
        />
      ) : (
        <Columns main={0}>
          <Panel>
            <Empty level={2} title={text.battery.withOther(part.owner.name)}>
              {t.notYours}
            </Empty>
          </Panel>
        </Columns>
      )}
    </Frame>
  );
}
