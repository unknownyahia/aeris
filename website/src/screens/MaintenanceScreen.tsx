"use client";
import { useState, type FormEvent } from "react";
import type { Drone, NewMaintenance } from "@/api/types";
import { text } from "@/text";
import {
  Button,
  ButtonLink,
  Choice,
  Done,
  Message,
  PhonePage,
  SelectField,
  TextArea,
  useSave,
  type Save,
} from "@/ui";
import { fromDayAndTime } from "@/ui/format";
import { When } from "./When";

export type MaintenanceData = {
  drone: Pick<Drone, "id" | "code" | "slots">;
  /** POST /drones/{id}/maintenance */
  save: Save<[NewMaintenance], unknown>;
};
const t = text.maintenance;
const kinds = Object.keys(t.kinds) as NewMaintenance["kind"][];

/** Work on a drone that moves no part. One sentence is enough, and it stays in the history for good. */
export function MaintenanceScreen({ drone, save }: MaintenanceData) {
  const [kind, setKind] = useState<NewMaintenance["kind"]>("INSPECTION");
  const [slot, setSlot] = useState("");
  const [what, setWhat] = useState("");
  const [when, setWhen] = useState("");
  const [missing, setMissing] = useState(false);
  const [done, setDone] = useState(false);
  const { send, busy, trouble, setTrouble, at, elsewhere } = useSave(save);
  const back = `/drones/${drone.id}`;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (what.trim().length < 3) {
      setMissing(true);
      return document.getElementById("what")?.focus();
    }
    const work = {
      ...{ kind, what: what.trim() },
      ...(slot ? { slot } : {}),
      ...(when ? { at: fromDayAndTime(when) } : {}),
    };
    if (await send(work)) setDone(true);
  }

  if (done)
    return (
      <PhonePage
        title={t.title}
        about={drone.code}
        back={back}
        actions={
          <ButtonLink kind="main" wide href={back}>
            {t.back(drone.code)}
          </ButtonLink>
        }
      >
        <div role="status">
          <Done level={2} title={t.saved}>
            {t.savedWhat}
          </Done>
        </div>
      </PhonePage>
    );
  const other = elsewhere("what", "at", "slot");
  return (
    <PhonePage title={t.title} about={drone.code} back={back}>
      <form id="maintenance" className="s-test" onSubmit={submit} noValidate>
        <TextArea
          id="what"
          label={t.what}
          hint={t.hint}
          rows={3}
          maxLength={500}
          value={what}
          error={missing ? t.missing : at("what")}
          onChange={(e) => {
            setWhat(e.target.value);
            setMissing(false);
            setTrouble(null);
          }}
        />
        <Choice
          legend={t.kind}
          name="kind"
          value={kind}
          onChoose={(value) => setKind(value as typeof kind)}
          options={kinds.map((value) => ({ value, label: t.kinds[value][0], about: t.kinds[value][1] }))}
        />
        <SelectField
          id="slot"
          label={t.about}
          value={slot}
          error={at("slot")}
          onChange={(e) => setSlot(e.target.value)}
          options={[
            { value: "", label: t.wholeDrone },
            ...drone.slots
              .filter((place) => place.part)
              .map((place) => ({
                value: place.code,
                label: text.listed(text.place(place.name), place.part!.code),
              })),
          ]}
        />
        <When value={when} onChange={setWhen} error={at("at")} />
        {other && <Message tone="weak" title={trouble?.why ?? other} />}
      </form>
      <div className="a-phone-end s-test-end">
        <Button type="submit" form="maintenance" kind="main" wide busy={busy}>
          {t.save}
        </Button>
      </div>
    </PhonePage>
  );
}
