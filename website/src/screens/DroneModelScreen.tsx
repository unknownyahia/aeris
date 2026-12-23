import type { DroneModel, NewDroneModel } from "@/api/types";
import { text } from "@/text";
import { Frame, Head, TopBar, type Save, type Who } from "@/ui";
import { nameOf } from "./drone-facts";
import { DroneModelForm } from "./DroneModelForm";

/** Where somebody came from, who needed a model on the way. */
export type Then = "drone" | "drones";
export type DroneModelData = {
  who: Who;
  /** The model that changes. Without it, the form makes a new one. */
  model?: DroneModel;
  then?: Then;
  /** POST /drone-models or PUT /drone-models/{modelId} */
  save: Save<[model: NewDroneModel], DroneModel>;
};
const t = text.droneModels;

/** What goes into a kind of drone. Everybody who adds such a drone gets these places. */
export function DroneModelScreen({ who, model, then, save }: DroneModelData) {
  return (
    <Frame active="settings" who={who}>
      <TopBar
        path={[
          { label: text.people.tabs.models, href: "/settings/models#drones" },
          { label: model ? nameOf(model) : t.add },
        ]}
      />
      <Head title={model ? t.changeTitle(nameOf(model)) : t.newTitle} lead={t.formLead} />
      <DroneModelForm {...{ model, then, save }} />
    </Frame>
  );
}
