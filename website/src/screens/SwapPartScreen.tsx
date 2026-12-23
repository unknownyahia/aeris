import type { Drone, PartSummary, Permission, Slot } from "@/api/types";
import { text } from "@/text";
import { ButtonLink, Code, Empty, HealthBar, Icon, PhonePage } from "@/ui";
import { Link } from "@/ui/link";
import { SearchHere } from "./SearchHere";

export type SwapPartData = {
  may: Permission[];
  drone: Pick<Drone, "id" | "code" | "fleet" | "slots">;
  /** Empty when the drone has several places, and nobody has said which one. */
  slot: Slot | null;
  /** Which places are meant, when there are several. */
  category?: string;
  /** What lies on the shelf and belongs in such a place, the best one first. */
  shelf: PartSummary[];
  search?: string;
  /** This one goes in, and only the place is missing. */
  partId?: string;
};
const t = text.swap;

/** What goes into this place? The camera first, the shelf below it. */
export function SwapPartScreen({ may, drone, slot, category, shelf, search, partId }: SwapPartData) {
  const base = `/drones/${drone.id}/swap`;
  const back = `/drones/${drone.id}`;
  const about = t.about(drone.code, drone.fleet?.name ?? null);
  if (!slot)
    return (
      <PhonePage title={t.which.place} about={about} back={back}>
        <ul className="s-pick">
          {drone.slots
            .filter((one) => !category || one.category === category)
            .map((one) => (
              <li key={one.code}>
                <Link href={`${base}?slot=${one.code}${partId ? `&in=${partId}` : ""}`}>
                  <span>
                    <strong>{text.place(one.name)}</strong>
                    <small>{one.part?.code ?? t.empty}</small>
                  </span>
                  <Icon name="next" size={20} />
                </Link>
              </li>
            ))}
        </ul>
      </PhonePage>
    );
  const here = `${base}?slot=${slot.code}`;
  const battery = slot.category === "BATTERY";
  return (
    <PhonePage
      title={(slot.part ? t.title : t.titleIn)(battery)}
      about={about}
      back={back}
      actions={
        <>
          <ButtonLink kind="main" icon="scan" wide href={`/scan?drone=${drone.id}&slot=${slot.code}`}>
            {t.what.scan}
          </ButtonLink>
          {slot.part && (
            <ButtonLink wide href={`${here}&in=nothing`}>
              {t.what.nothing}
            </ButtonLink>
          )}
        </>
      }
    >
      {slot.part && (
        <section className="s-inside" aria-label={t.what.now}>
          <span className="a-note">{t.what.now}</span>
          <strong>
            <Code plain>{slot.part.code}</Code>
          </strong>
          {battery && <HealthBar health={slot.health} />}
        </section>
      )}
      <section className="s-shelf">
        <h2 className="a-heading">{t.what.shelf}</h2>
        <SearchHere
          action={base}
          label={t.what.search}
          button={t.what.find}
          value={search}
          more={{ slot: slot.code }}
        />
        {shelf.length === 0 ? (
          <Empty
            level={3}
            title={t.what.noShelf}
            actions={
              battery &&
              may.includes("ASSET_ADD") && (
                <ButtonLink icon="plus" href="/parts/new">
                  {text.actions.addBattery}
                </ButtonLink>
              )
            }
          >
            {t.what.noShelfWhat}
          </Empty>
        ) : (
          <ul className="s-pick">
            {shelf.map((part) => (
              <li key={part.id}>
                <Link href={`${here}&in=${part.id}`}>
                  <span>
                    <strong>
                      <Code plain>{part.code}</Code>
                    </strong>
                    <small>{part.typeName}</small>
                  </span>
                  {battery && (
                    <span className="s-pick-inside">
                      <HealthBar health={part.health} width={72} />
                    </span>
                  )}
                  <Icon name="next" size={20} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </PhonePage>
  );
}
