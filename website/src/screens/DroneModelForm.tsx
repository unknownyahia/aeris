"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { text } from "@/text";
import { Button, ButtonLink, Columns, Field, Message, Panel, useSave } from "@/ui";
import { howMany, placesOf } from "./drone-facts";
import { DroneDrawing } from "./DroneDrawing";
import type { DroneModelData } from "./DroneModelScreen";
import { latinDigits } from "@/ui/format";

const t = text.droneModels;
type Counted = keyof typeof howMany;
const whole = (typed: string, what: Counted) => {
  const word = latinDigits(typed).trim();
  const count = /^\d{1,3}$/.test(word) ? Number(word) : NaN;
  return count >= howMany[what][0] && count <= howMany[what][1] ? count : null;
};

export function DroneModelForm({ model, then, save }: Omit<DroneModelData, "who">) {
  const router = useRouter();
  const [maker, setMaker] = useState(model?.maker ?? "");
  const [name, setName] = useState(model?.name ?? "");
  const [typed, setTyped] = useState({
    batteries: String(model ? placesOf(model, "BATTERY") : 1),
    motors: String(model ? placesOf(model, "MOTOR") : 4),
  });
  const { send, busy, trouble, setTrouble, elsewhere } = useSave(save);
  const batteries = whole(typed.batteries, "batteries");
  const motors = whole(typed.motors, "motors");
  // The drawing keeps the last numbers that make sense, while somebody is still typing.
  const [drawn, setDrawn] = useState({ batteries: batteries ?? 1, motors: motors ?? 0 });
  const back =
    then === "drone" ? "/drones/new" : then === "drones" ? "/drones/load" : "/settings/models#drones";
  const say = (field: string, says: string) => {
    setTrouble({ field, says });
    document.getElementById(field)?.focus();
  };
  const at = (field: string) =>
    trouble?.field !== field
      ? undefined
      : trouble.code === "ALREADY_EXISTS"
        ? t.nameTaken
        : trouble.code === "OUT_OF_RANGE"
          ? t.used
          : trouble.says;
  const count = (what: Counted) => (e: { target: { value: string } }) => {
    const next = { ...typed, [what]: e.target.value };
    setTyped(next);
    setDrawn({
      batteries: whole(next.batteries, "batteries") ?? drawn.batteries,
      motors: whole(next.motors, "motors") ?? drawn.motors,
    });
    setTrouble(null);
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!maker.trim()) return say("maker", t.makerMissing);
    if (!name.trim()) return say("name", t.nameMissing);
    if (batteries == null) return say("batteries", t.batteriesWrong);
    if (motors == null) return say("motors", t.motorsWrong);
    const answer = await send({ maker: maker.trim(), name: name.trim(), batteries, motors });
    if (answer) router.push(then ? `${back}?model=${answer.value.id}` : back);
  }
  const more =
    model && (drawn.batteries > placesOf(model, "BATTERY") || drawn.motors > placesOf(model, "MOTOR"));
  const other = elsewhere("maker", "name", "batteries", "motors");
  return (
    <form onSubmit={submit} noValidate>
      <Columns main={1.2}>
        <Panel>
          <div className="s-form s-first">
            <div className="s-form s-first s-two">
              <Field
                id="maker"
                label={t.maker}
                maxLength={128}
                autoComplete="off"
                value={maker}
                onChange={(e) => {
                  setMaker(e.target.value);
                  setTrouble(null);
                }}
                error={at("maker")}
              />
              <Field
                id="name"
                label={t.name}
                hint={t.nameHint}
                maxLength={128}
                autoComplete="off"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setTrouble(null);
                }}
                error={at("name")}
              />
            </div>
            <div className="s-form s-first s-two">
              <Field
                id="batteries"
                label={t.batteries}
                hint={t.batteriesHint}
                inputMode="numeric"
                maxLength={3}
                autoComplete="off"
                value={typed.batteries}
                onChange={count("batteries")}
                error={at("batteries")}
              />
              <Field
                id="motors"
                label={t.motors}
                hint={t.motorsHint}
                inputMode="numeric"
                maxLength={3}
                autoComplete="off"
                value={typed.motors}
                onChange={count("motors")}
                error={at("motors")}
              />
            </div>
          </div>
        </Panel>
        <aside className="s-watch">
          <Panel dark>
            <p className="s-watch-name">{name.trim() || t.new}</p>
            <p className="a-note">{t.places(drawn.batteries, drawn.motors)}</p>
            <DroneDrawing
              motors={drawn.motors}
              batteries={Array.from({ length: drawn.batteries }, () => null)}
            />
            {more && model.drones > 0 && <p className="s-watch-lines a-note">{t.more(model.drones)}</p>}
            {other && <Message tone="weak" title={other} />}
            <div className="s-watch-end">
              <Button type="submit" kind="field" large wide busy={busy}>
                {text.actions.save}
              </Button>
              <ButtonLink kind="field-plain" wide href={back}>
                {text.actions.cancel}
              </ButtonLink>
            </div>
          </Panel>
        </aside>
      </Columns>
    </form>
  );
}
