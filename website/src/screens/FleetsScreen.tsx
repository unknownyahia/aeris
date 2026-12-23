import type { Fleet, Permission } from "@/api/types";
import { text } from "@/text";
import { Columns, Empty, Frame, Head, Panel, Table, Tabs, type Save, type Who } from "@/ui";
import { AddFleet, RenameFleet } from "./FleetForms";
import { settingsTabs } from "./PeopleScreen";

export type FleetsData = {
  who: Who;
  may: Permission[];
  fleets: Fleet[];
  add: Save<[code: string, name: string], Fleet>;
  rename: Save<[fleetId: string, name: string], Fleet>;
};
const t = text.fleets;

/** The groups of drones. People can be limited to some of them. */
export function FleetsScreen({ who, may, fleets, add, rename }: FleetsData) {
  const manage = may.includes("FLEETS");
  return (
    <Frame active="settings" who={who}>
      <Head title={t.title} lead={t.lead} />
      <Tabs label={text.people.settings} tabs={settingsTabs("fleets", who.preview)} />
      <Columns main={manage ? 2.2 : 0}>
        <Panel>
          {fleets.length === 0 ? (
            <Empty title={t.none} level={2}>
              {t.noneWhat}
            </Empty>
          ) : (
            <Table
              label={t.title}
              columns={[
                { label: t.head.name, width: "46%" },
                { label: t.head.code, width: "24%", extra: true },
                { label: t.head.drones, width: "14%", end: true },
                { label: t.rename, hidden: true, end: true },
              ]}
            >
              {fleets.map((f) => (
                <tr key={f.id}>
                  <th scope="row">{f.name}</th>
                  <td className="a-extra">
                    <span className="a-code">{f.code}</span>
                  </td>
                  <td className="a-end a-number">{f.drones}</td>
                  <td className="a-end">{manage && <RenameFleet fleet={f} rename={rename} />}</td>
                </tr>
              ))}
            </Table>
          )}
        </Panel>
        {manage && (
          <aside>
            <Panel title={t.add}>
              <AddFleet add={add} />
            </Panel>
          </aside>
        )}
      </Columns>
    </Frame>
  );
}
