"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { Drone, Fleet } from "@/api/types";
import { text } from "@/text";
import { Button, Field, Message, SelectField, Sentence, useSave } from "@/ui";
import { Link } from "@/ui/link";
import type { ChangeDroneData } from "./ChangeDroneScreen";
import { isNumber, tidyCode, wrongCode } from "./drone-facts";

const t = text.changeDrone;
const n = text.addDrone;

export function DroneNamesForm({ drone, rename }: { drone: Drone; rename: ChangeDroneData["rename"] }) {
  const router = useRouter();
  const { send, busy, trouble, setTrouble } = useSave(rename);
  const [code, setCode] = useState(drone.code);
  const [number, setNumber] = useState(drone.serialNumber);
  const [reason, setReason] = useState("");
  const same = tidyCode(code.trim()) === drone.code && number.trim() === drone.serialNumber;
  const say = (field: string, says: string) => {
    setTrouble({ field, says });
    document.getElementById(field)?.focus();
  };
  async function submit(event: FormEvent) {
    event.preventDefault();
    const slip = wrongCode(code);
    if (slip) return say("code", slip);
    if (!isNumber(number)) return say("serialNumber", n.numberMissing);
    if (reason.trim() && reason.trim().length < 3) return say("reason", t.whyMissing);
    const saved = await send({
      code: tidyCode(code.trim()),
      serialNumber: number.trim(),
      ...(reason.trim() ? { reason: reason.trim() } : {}),
    });
    if (saved) router.push(`/drones/${drone.id}`);
  }
  const at = (field: string) =>
    trouble?.field !== field
      ? undefined
      : trouble.code === "ALREADY_EXISTS"
        ? n.codeTaken
        : trouble.code === "NUMBER_ALREADY_USED"
          ? n.numberTaken
          : trouble.says;
  const elsewhere = trouble && !["code", "serialNumber", "reason"].includes(trouble.field ?? "");
  return (
    <form className="s-form" onSubmit={submit} noValidate>
      <div className="s-form s-first s-two">
        <Field
          id="code"
          label={n.code}
          maxLength={64}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          value={code}
          onChange={(e) => {
            setCode(tidyCode(e.target.value));
            setTrouble(null);
          }}
          error={at("code")}
        />
        <Field
          id="serialNumber"
          label={n.number}
          maxLength={128}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          value={number}
          onChange={(e) => {
            setNumber(e.target.value);
            setTrouble(null);
          }}
          error={at("serialNumber")}
        />
      </div>
      {!same && (
        <Field
          id="reason"
          label={t.why}
          hint={t.whyHint}
          maxLength={500}
          autoComplete="off"
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            setTrouble(null);
          }}
          error={at("reason")}
        />
      )}
      {elsewhere && (
        <Message tone="weak" title={trouble.code === "ALREADY_EXISTS" ? n.hidden : trouble.says} />
      )}
      <div>
        <Button type="submit" kind="main" busy={busy} disabled={same}>
          {text.actions.save}
        </Button>
      </div>
    </form>
  );
}

export function DroneFleet({
  drone,
  fleets,
  move,
}: {
  drone: Drone;
  fleets: Fleet[];
  move: ChangeDroneData["move"];
}) {
  const router = useRouter();
  const { send, busy, trouble, setTrouble } = useSave(move);
  const [fleet, setFleet] = useState(drone.fleet?.id ?? "");
  if (!fleets.length)
    return (
      <p>
        {t.noFleets}{" "}
        <Link className="a-link" href="/settings/fleets">
          {t.addFleet}
        </Link>
      </p>
    );
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (await send(fleet || null)) router.push(`/drones/${drone.id}`);
  }
  return (
    <form className="s-form" onSubmit={submit} noValidate>
      <SelectField
        id="fleetId"
        label={t.fleet}
        hint={n.fleetHint}
        value={fleet}
        onChange={(e) => {
          setFleet(e.target.value);
          setTrouble(null);
        }}
        options={[...fleets.map((f) => ({ value: f.id, label: f.name })), { value: "", label: n.noFleet }]}
        error={trouble?.says}
      />
      <div>
        <Button type="submit" busy={busy} disabled={fleet === (drone.fleet?.id ?? "")}>
          {t.move}
        </Button>
      </div>
    </form>
  );
}

/** Out of use for good, or back because that was a mistake. */
export function DroneInUse({
  drone,
  use,
  mayTakeOut,
}: {
  drone: Drone;
  use: ChangeDroneData["use"];
  mayTakeOut: boolean;
}) {
  const router = useRouter();
  const { send, busy, setTrouble, at, elsewhere } = useSave(use);
  const [reason, setReason] = useState("");
  const [takeOut, setTakeOut] = useState(false);
  const inside = drone.slots.flatMap((s) => (s.part ? [s.part.code] : []));
  const say = (field: string, says: string) => {
    setTrouble({ field, says });
    document.getElementById(field)?.focus();
  };
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (reason.trim().length < 3) return say("useReason", t.whyMissing);
    if (drone.inUse && inside.length && !takeOut) return say("takeOut", t.takeOutFirst);
    const saved = await send({
      inUse: !drone.inUse,
      reason: reason.trim(),
      ...(takeOut ? { takeOut: true } : {}),
    });
    if (saved) router.push(`/drones/${drone.id}`);
  }
  return (
    <form className="s-form s-first" onSubmit={submit} noValidate>
      <p>{drone.inUse ? t.useWhat : t.backWhat}</p>
      <Field
        id="useReason"
        label={t.why}
        hint={drone.inUse ? t.useHint : undefined}
        maxLength={500}
        autoComplete="off"
        value={reason}
        onChange={(e) => {
          setReason(e.target.value);
          setTrouble(null);
        }}
        error={at("useReason")}
      />
      {drone.inUse && inside.length > 0 && (
        <div>
          <p className="a-strong">
            <Sentence>{t.inside(inside)}</Sentence>
          </p>
          {mayTakeOut && (
            <label className="a-choice s-take-out">
              <input
                id="takeOut"
                type="checkbox"
                checked={takeOut}
                aria-describedby={at("takeOut") ? "takeOut-note" : undefined}
                onChange={(e) => {
                  setTakeOut(e.target.checked);
                  setTrouble(null);
                }}
              />
              <span>{inside.length === 1 ? t.takeOut : t.takeOutAll}</span>
            </label>
          )}
          {at("takeOut") && (
            <p id="takeOut-note" className="a-hint a-hint-bad">
              {at("takeOut")}
            </p>
          )}
        </div>
      )}
      {elsewhere("useReason", "takeOut") && (
        <Message tone="weak" title={elsewhere("useReason", "takeOut")!} />
      )}
      <div>
        <Button type="submit" busy={busy}>
          {drone.inUse ? t.stop : t.start}
        </Button>
      </div>
    </form>
  );
}
