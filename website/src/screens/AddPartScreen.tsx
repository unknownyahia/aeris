import type { Result } from "@/api/result";
import type { NewPart, NumberCheck, Part, PartSummary, PartType, Permission } from "@/api/types";
import { text } from "@/text";
import { ButtonLink, Columns, Empty, Frame, Head, Panel, TopBar, type Save, type Who } from "@/ui";
import { AddPartForm } from "./AddPartForm";
import { has } from "./pages";

export type AddPartData = {
  who: Who;
  now: string;
  may: Permission[];
  /** GET /part-types?category=BATTERY */
  models: Pick<PartType, "id" | "code" | "maker" | "inUse" | "battery">[];
  /** The model that the address names. */
  model?: string;
  /** GET /part-types/{typeId}/numbers, while somebody types */
  check: (typeId: string, number: string) => Promise<Result<NumberCheck>>;
  /** GET /parts?search= */
  find: (words: string) => Promise<Result<PartSummary[]>>;
  /** POST /parts, and the photos as a remark at the new battery */
  save: Save<[part: NewPart, photos: string[]], AddedPart>;
};
/** The battery is saved in any case. `photosLost` says that its photos are not. */
export type AddedPart = { part: Part; photosLost?: boolean };
const t = text.addPart;

/** A battery comes into AERIS: with its number, or with the reason why it has none. */
export function AddPartScreen({ who, now, may, models, model, check, find, save }: AddPartData) {
  return (
    <Frame active="parts" who={who}>
      <TopBar path={[{ label: text.places.parts, href: "/parts" }, { label: text.actions.addBattery }]} />
      <Head title={t.title} lead={models.length ? t.lead : undefined}>
        {models.length > 0 && has("import", who) && may.includes("EVIDENCE_ADD") && (
          <ButtonLink icon="upload" href="/parts/import">
            {t.many}
          </ButtonLink>
        )}
      </Head>
      {models.length ? (
        <AddPartForm
          {...{ now, models, model, check, find, save }}
          organisationId={who.organisationId}
          addsModels={may.includes("SETUP")}
          swaps={has("swap", who) && may.includes("PART_CHANGE")}
        />
      ) : (
        <Columns main={0}>
          <Panel>
            <Empty
              level={2}
              title={t.noModel}
              actions={
                may.includes("SETUP") && (
                  <ButtonLink kind="main" icon="plus" href="/models/new?then=battery">
                    {text.models.add}
                  </ButtonLink>
                )
              }
            >
              {may.includes("SETUP") ? t.noModelWhat : t.noModelAsk}
            </Empty>
          </Panel>
        </Columns>
      )}
    </Frame>
  );
}
