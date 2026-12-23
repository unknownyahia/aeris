"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Source } from "@/api/types";
import { text } from "@/text";
import { Button, Dialog, Field, Message, SelectField, useSave } from "@/ui";
import type { DevicesData, NewDevice } from "./DevicesScreen";

const t = text.devices;
const kinds: NewDevice["kind"][] = ["BENCH_TESTER", "PERSON", "LOG_FILE"];
const empty = {
  name: "",
  maker: "",
  model: "",
  serialNumber: "",
  calibrationReference: "",
  calibratedUntil: "",
};
/** Leaves out what nobody filled in. */
const filled = <T extends Record<string, string>>(values: T) =>
  Object.fromEntries(
    Object.entries(values)
      .map(([key, value]) => [key, value.trim()])
      .filter(([, value]) => value),
  );

export function AddDevice({ add }: { add: DevicesData["add"] }) {
  const router = useRouter();
  const { send, busy, setTrouble, at, elsewhere } = useSave(add);
  const [kind, setKind] = useState<NewDevice["kind"]>("BENCH_TESTER");
  const [typed, setTyped] = useState(empty);
  const put = (field: keyof typeof empty) => (e: { target: { value: string } }) =>
    setTyped({ ...typed, [field]: e.target.value });
  const tester = kind === "BENCH_TESTER";
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!typed.name.trim()) return setTrouble({ field: "name", says: t.nameMissing });
    const { name, maker, model, serialNumber } = typed;
    const values = tester ? typed : { name, maker, model, serialNumber };
    if (!(await send({ kind, ...filled(values), name: name.trim() }))) return;
    setTyped(empty);
    router.refresh();
  }
  return (
    <form className="s-form" onSubmit={submit} noValidate>
      <SelectField
        id="kind"
        label={t.kind}
        hint={t.about[kind]}
        value={kind}
        onChange={(e) => setKind(e.target.value as NewDevice["kind"])}
        options={kinds.map((k) => ({ value: k, label: t.kinds[k] }))}
      />
      <Field
        id="name"
        label={t.name}
        hint={t.nameHint}
        maxLength={160}
        value={typed.name}
        onChange={put("name")}
        error={at("name")}
      />
      {tester && (
        <>
          <div className="a-two">
            <Field id="maker" label={t.maker} maxLength={128} value={typed.maker} onChange={put("maker")} />
            <Field id="model" label={t.model} maxLength={128} value={typed.model} onChange={put("model")} />
          </div>
          <Field
            id="serialNumber"
            label={t.serial}
            maxLength={128}
            value={typed.serialNumber}
            onChange={put("serialNumber")}
          />
          <Field
            id="calibrationReference"
            label={t.certificate}
            maxLength={256}
            value={typed.calibrationReference}
            onChange={put("calibrationReference")}
          />
          <Field
            id="calibratedUntil"
            type="date"
            label={t.calibratedUntil}
            value={typed.calibratedUntil}
            onChange={put("calibratedUntil")}
            error={at("calibratedUntil")}
          />
        </>
      )}
      {elsewhere("name", "calibratedUntil") && (
        <Message tone="weak" title={elsewhere("name", "calibratedUntil")!} />
      )}
      <Button type="submit" kind="main" large wide busy={busy}>
        {t.add}
      </Button>
    </form>
  );
}

export function ChangeDevice({ source, change }: { source: Source; change: DevicesData["change"] }) {
  const router = useRouter();
  const { send, busy, setTrouble, at, elsewhere } = useSave(change);
  const [open, setOpen] = useState(false);
  const start = {
    calibrationReference: source.calibrationReference ?? "",
    calibratedUntil: source.calibratedUntil ?? "",
  };
  const [typed, setTyped] = useState(start);
  const form = `change-${source.id}`;
  const done = async (values: Parameters<typeof send>[1]) => {
    if (!(await send(source.id, values))) return;
    setOpen(false);
    router.refresh();
  };
  return (
    <>
      <button
        type="button"
        className="a-link"
        aria-label={t.changeIt(source.name)}
        onClick={() => {
          setTyped(start);
          setTrouble(null);
          setOpen(true);
        }}
      >
        {text.actions.change}
      </button>
      <Dialog
        open={open}
        title={t.changeIt(source.name)}
        onClose={() => setOpen(false)}
        actions={
          <>
            {source.kind === "BENCH_TESTER" && source.active && (
              <Button type="submit" form={form} kind="main" busy={busy}>
                {text.actions.save}
              </Button>
            )}
            <Button busy={busy} onClick={() => done({ active: !source.active })}>
              {source.active ? t.switchOff : t.switchOn}
            </Button>
            <Button onClick={() => setOpen(false)}>{text.actions.cancel}</Button>
          </>
        }
      >
        <form
          id={form}
          className="s-form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void done(filled(typed));
          }}
        >
          {source.kind === "BENCH_TESTER" && source.active && (
            <>
              <Field
                id={`certificate-${source.id}`}
                label={t.certificate}
                maxLength={256}
                value={typed.calibrationReference}
                onChange={(e) => setTyped({ ...typed, calibrationReference: e.target.value })}
              />
              <Field
                id={`until-${source.id}`}
                type="date"
                label={t.calibratedUntil}
                value={typed.calibratedUntil}
                onChange={(e) => setTyped({ ...typed, calibratedUntil: e.target.value })}
                error={at("calibratedUntil")}
              />
            </>
          )}
          <p className="a-note">{t.offWhat}</p>
          {elsewhere("calibratedUntil") && <Message tone="weak" title={elsewhere("calibratedUntil")!} />}
        </form>
      </Dialog>
    </>
  );
}
