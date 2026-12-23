"use client";
import { useState, type FormEvent } from "react";
import type { Drone } from "@/api/types";
import { text } from "@/text";
import { Button, ButtonLink, Columns, Field, Message, Panel, useSave } from "@/ui";
import { Link } from "@/ui/link";
import type { AddDroneData } from "./AddDroneScreen";
import { isNumber, nameOf, nextCode, placesOf, tidyCode, wrongCode } from "./drone-facts";
import { DroneDrawing } from "./DroneDrawing";
import { DroneKind, useKind } from "./DroneKind";

const t = text.addDrone;

/** One drone. The next one of the same delivery mostly differs only in its code and its number. */
export function AddDroneForm({
  models,
  fleets,
  limited,
  start,
  addsModels,
  save,
}: Omit<AddDroneData, "who" | "may"> & { addsModels: boolean }) {
  const kind = useKind({ models, fleets, start });
  const [code, setCode] = useState("");
  const [number, setNumber] = useState("");
  const [added, setAdded] = useState<Drone | null>(null);
  const { send, busy, trouble, setTrouble, at } = useSave(save);
  const { model } = kind;
  const clear = () => setTrouble(null);
  const say = (field: string, says: string) => {
    setTrouble({ field, says });
    document.getElementById(field)?.focus();
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    const slip = wrongCode(code);
    if (slip) return say("code", slip);
    if (!isNumber(number)) return say("serialNumber", t.numberMissing);
    if (kind.fleetMissing) return say("fleetId", limited ? t.fleetMissing : t.fleetOpen);
    const answer = await send({
      ...kind.kind,
      code: tidyCode(code.trim()),
      serialNumber: number.trim(),
    });
    if (!answer) return;
    setAdded(answer.value);
    window.scrollTo({ top: 0 });
  }
  function next() {
    setCode(nextCode(added?.code ?? ""));
    setNumber("");
    setAdded(null);
    clear();
  }

  if (added) {
    const place = added.slots.filter((s) => s.category === "BATTERY");
    return (
      <Columns main={0}>
        <Panel dark>
          <div className="s-new-drone">
            <div role="status">
              <h2 className="a-subtitle">{t.done(added.code)}</h2>
              <p className="a-lead">{t.doneWhat}</p>
              <div className="a-actions">
                <ButtonLink
                  kind="field"
                  icon="battery"
                  large
                  href={`/drones/${added.id}/swap${place.length === 1 ? `?slot=${place[0].code}` : ""}`}
                >
                  {t.putIn}
                </ButtonLink>
                <Button kind="field-plain" icon="plus" large onClick={next}>
                  {t.nextOne}
                </Button>
                <ButtonLink kind="field-plain" large href={`/drones/${added.id}`}>
                  {t.toIt(added.code)}
                </ButtonLink>
              </div>
            </div>
            <DroneDrawing
              code={added.code}
              motors={added.slots.filter((s) => s.category === "MOTOR").length}
              batteries={place.map(() => null)}
            />
          </div>
        </Panel>
      </Columns>
    );
  }

  const says = (field: "code" | "serialNumber") =>
    trouble?.field !== field
      ? undefined
      : trouble.code === "ALREADY_EXISTS"
        ? t.codeTaken
        : trouble.code === "NUMBER_ALREADY_USED"
          ? t.numberTaken
          : trouble.says;
  /** The way to the other drone. The form stays open in the browser behind it. */
  const other = (field: "code" | "serialNumber", words: string) =>
    trouble?.field === field &&
    trouble.code && (
      <p className="a-note s-under">
        <Link href={`/fleet?search=${encodeURIComponent(words.trim())}`}>{t.look}</Link>
      </p>
    );
  const elsewhere =
    trouble && !["code", "serialNumber", "fleetId"].includes(trouble.field ?? "")
      ? trouble.code === "ALREADY_EXISTS"
        ? t.hidden
        : trouble.says
      : null;
  return (
    <form onSubmit={submit} noValidate>
      <Columns main={1.5}>
        <Panel>
          <div className="s-form s-first">
            <DroneKind
              {...{ kind, models, fleets, limited, addsModels }}
              error={at("fleetId")}
              changed={clear}
              then="drone"
            />
            <div className="s-form s-first s-two">
              <div>
                <Field
                  id="code"
                  label={t.code}
                  hint={t.codeHint}
                  maxLength={64}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  value={code}
                  onChange={(e) => {
                    setCode(tidyCode(e.target.value));
                    clear();
                  }}
                  error={says("code")}
                />
                {other("code", code)}
              </div>
              <div>
                <Field
                  id="serialNumber"
                  label={t.number}
                  hint={t.numberHint}
                  maxLength={128}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  value={number}
                  onChange={(e) => {
                    setNumber(e.target.value);
                    clear();
                  }}
                  error={says("serialNumber")}
                />
                {other("serialNumber", number)}
              </div>
            </div>
          </div>
        </Panel>
        <aside className="s-watch">
          <Panel dark>
            <p className="s-watch-name">{tidyCode(code.trim()) || t.new}</p>
            <p className="a-note">{nameOf(model)}</p>
            <DroneDrawing
              motors={placesOf(model, "MOTOR")}
              batteries={Array.from({ length: placesOf(model, "BATTERY") }, () => null)}
            />
            {elsewhere && <Message tone="weak" title={elsewhere} />}
            <div className="s-watch-end">
              <Button type="submit" kind="field" large wide busy={busy}>
                {t.save}
              </Button>
              <ButtonLink kind="field-plain" wide href="/fleet">
                {text.actions.cancel}
              </ButtonLink>
            </div>
          </Panel>
        </aside>
      </Columns>
    </form>
  );
}
