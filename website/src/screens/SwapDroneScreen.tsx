import type { DroneSummary, Part, Permission } from "@/api/types";
import { text } from "@/text";
import { ButtonLink, Code, Empty, HealthBar, Icon, PhonePage } from "@/ui";
import { Link } from "@/ui/link";
import { SearchHere } from "./SearchHere";

export type SwapDroneData = {
  part: Pick<Part, "id" | "code">;
  may: Permission[];
  drones: DroneSummary[];
  search?: string;
};
const t = text.swap.which;

/** A battery from the shelf goes into a drone. Whoever scans the one that comes out has chosen the drone with it. */
export function SwapDroneScreen({ part, may, drones, search }: SwapDroneData) {
  return (
    <PhonePage
      title={t.title}
      about={t.about(part.code)}
      back={`/scan/${part.id}`}
      actions={
        <ButtonLink kind="main" icon="scan" wide href={`/scan?in=${part.id}`}>
          {t.scan}
        </ButtonLink>
      }
    >
      <SearchHere action={`/parts/${part.id}/swap`} label={t.search} button={t.find} value={search} />
      {drones.length === 0 ? (
        <Empty
          level={2}
          title={search ? t.nothing : t.none}
          actions={
            may.includes("ASSET_ADD") && (
              <ButtonLink icon="plus" href="/drones/new">
                {text.actions.addDrone}
              </ButtonLink>
            )
          }
        />
      ) : (
        <ul className="s-pick">
          {drones.map((drone) => (
            <li key={drone.id}>
              <Link href={`/drones/${drone.id}/swap?in=${part.id}`}>
                <span>
                  <strong>
                    <Code plain>{drone.code}</Code>
                  </strong>
                  <small>{drone.fleet?.name ?? drone.model}</small>
                </span>
                {drone.battery ? (
                  <span className="s-pick-inside">
                    <small>{drone.battery.code}</small>
                    <HealthBar health={drone.battery.health} width={72} />
                  </span>
                ) : (
                  <small className="s-pick-inside">{t.noBattery}</small>
                )}
                <Icon name="next" size={20} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </PhonePage>
  );
}
