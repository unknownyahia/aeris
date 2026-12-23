import type { DroneModel, PartType, Permission } from "@/api/types";
import { text } from "@/text";
import { ButtonLink, Columns, Empty, Frame, Head, Panel, Slots, Tabs, TypePlate, type Who } from "@/ui";
import { amount, withUnit } from "@/ui/format";
import { Link } from "@/ui/link";
import { nameOf, placesOf } from "./drone-facts";
import { DroneDrawing } from "./DroneDrawing";
import { settingsTabs } from "./PeopleScreen";

export type ModelsData = {
  who: Who;
  may: Permission[];
  types: PartType[];
  next: string | null;
  /** GET /drone-models */
  drones: DroneModel[];
};
const t = text.models;
const d = text.droneModels;

/** The models of the organisation: batteries, each as its type plate, and drones, each from above. */
export function ModelsScreen({ who, may, types, next, drones }: ModelsData) {
  const manage = may.includes("SETUP");
  const add = manage && (
    <ButtonLink kind="main" icon="plus" href="/models/new">
      {t.add}
    </ButtonLink>
  );
  return (
    <Frame active="settings" who={who}>
      <Head title={t.title} lead={t.lead}>
        {add}
      </Head>
      <Tabs label={text.people.settings} tabs={settingsTabs("models")} />
      {types.length === 0 ? (
        <Columns main={0}>
          <Panel>
            <Empty title={t.none} level={2} actions={add}>
              {t.noneWhat}
            </Empty>
          </Panel>
        </Columns>
      ) : (
        <ul className="s-models">
          {types.map((type) => (
            <li key={type.id}>
              <Plate type={type} />
            </li>
          ))}
        </ul>
      )}
      {next && (
        <p className="s-more">
          <ButtonLink href={`?after=${encodeURIComponent(next)}`}>{t.more}</ButtonLink>
        </p>
      )}
      <section id="drones" aria-labelledby="drones-title" className="s-drone-models">
        <div className="a-head">
          <div>
            <h2 className="a-subtitle" id="drones-title">
              {d.title}
            </h2>
            <p className="a-lead">{drones.length ? d.lead : d.noneWhat}</p>
          </div>
          {manage && (
            <div className="a-actions">
              <ButtonLink icon="plus" href="/drones/models/new">
                {d.add}
              </ButtonLink>
            </div>
          )}
        </div>
        {drones.length > 0 && (
          <ul className="s-models">
            {drones.map((model) => (
              <li key={model.id}>
                <Kind model={model} change={manage && model.whose === "YOURS"} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </Frame>
  );
}

function Kind({ model, change }: { model: DroneModel; change: boolean }) {
  const [batteries, motors] = [placesOf(model, "BATTERY"), placesOf(model, "MOTOR")];
  const picture = <DroneDrawing motors={motors} batteries={Array.from({ length: batteries }, () => null)} />;
  return (
    <>
      <div className="s-kind">
        {picture}
        <h3>{change ? <Link href={`/drones/models/${model.id}`}>{nameOf(model)}</Link> : nameOf(model)}</h3>
      </div>
      <p className="s-model-line">
        <strong>{d.drones(model.drones)}</strong>
        {model.whose !== "YOURS" && <span className="a-note">{d.from[model.whose]}</span>}
      </p>
      <p className="a-note s-model-line">{d.places(batteries, motors)}</p>
    </>
  );
}

function Plate({ type }: { type: PartType }) {
  const model = type.battery;
  const filled = model?.euFields.reduce((n, f) => n + f.filled, 0) ?? 0;
  const total = model?.euFields.reduce((n, f) => n + f.total, 0) ?? 0;
  const none = <span className="s-not-stated">{text.model.nothing}</span>;
  const { plate } = text.battery;
  return (
    <>
      <Link href={`/models/${type.id}`} className="s-model">
        <TypePlate
          small
          maker={type.maker || type.name}
          what={type.code}
          facts={[
            { label: plate.capacity, value: model ? withUnit(amount(model.ratedCapacityAh), "Ah") : none },
            { label: plate.voltage, value: model ? withUnit(amount(model.nominalVoltageV), "V") : none },
            {
              label: plate.energy,
              value: model?.ratedEnergyWh ? withUnit(amount(model.ratedEnergyWh), "Wh") : none,
            },
            { label: plate.weight, value: model?.massKg ? withUnit(amount(model.massKg), "kg") : none },
          ]}
        />
      </Link>
      <p className="s-model-line">
        <strong>{t.batteries(type.inUse)}</strong>
        {type.whose !== "YOURS" && <span className="a-note">{t.from[type.whose]}</span>}
      </p>
      <p className="a-note s-model-line">
        {model ? (total ? t.passport(filled, total) : t.noPassport) : t.noFacts}
        {total > 0 && <Slots done={Math.round((filled / total) * 10)} of={10} />}
      </p>
    </>
  );
}
