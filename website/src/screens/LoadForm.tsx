"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Mistake } from "@/api/result";
import type { NewImport } from "@/api/types";
import { text } from "@/text";
import { Button, Choice, Field, FileField, Message, SelectField, useFiles, useSave } from "@/ui";
import { clockName } from "@/ui/format";
import { Link } from "@/ui/link";
import type { LoadData } from "./LoadScreen";
import { number } from "./test-check";

const t = text.load;
type Question = keyof typeof t.ask;
const questions = Object.keys(t.ask) as Question[];
type Answers = Pick<NewImport, Question>;

export function LoadForm({
  organisationId,
  devices,
  protocols,
  zones,
  start,
  today,
  maySetUp,
}: Pick<LoadData, "devices" | "protocols" | "zones" | "start"> & {
  organisationId: string;
  today: string;
  maySetUp: boolean;
}) {
  const router = useRouter();
  const files = useFiles(organisationId);
  const [device, setDevice] = useState(devices[0]?.id ?? "");
  const [protocol, setProtocol] = useState(protocols[0] && `${protocols[0].code} ${protocols[0].version}`);
  const [exact, setExact] = useState("");
  const [zone, setZone] = useState(zones[0]);
  const [waits, setWaits] = useState(false);
  /** What the file does not say itself. A question comes only when the file really leaves it open. */
  const [asked, setAsked] = useState<{ file: string; list: Mistake[] }>({ file: "", list: [] });
  const [answers, setAnswers] = useState<Answers>({});
  const { send, busy, trouble, setTrouble, at, elsewhere } = useSave(start);
  const chosen = files.list[0]?.key ?? "";
  const open = asked.file === chosen ? asked.list : [];
  // What was wrong with one file says nothing about the next one.
  const [about, setAbout] = useState(chosen);
  if (about !== chosen) {
    setAbout(chosen);
    setTrouble(null);
  }
  const inUse = devices.find((d) => d.id === device);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!chosen) {
      setTrouble({ field: "file", says: t.noFile });
      return document.getElementById("file")?.focus();
    }
    const uncertaintyAh = exact.trim() ? number(exact) : undefined;
    if (exact.trim() && !(uncertaintyAh && uncertaintyAh > 0)) {
      setTrouble({ field: "uncertaintyAh", says: t.wrongExact });
      return document.getElementById("uncertaintyAh")?.focus();
    }
    setWaits(true);
    const ids = await files.ready();
    setWaits(false);
    if (!ids) return setTrouble({ field: "file", says: text.files.notReady });
    const [code, version] = protocol?.split(" ") ?? [];
    const answer = await send({
      fileId: ids[0],
      ...(device ? { sourceId: device } : {}),
      ...(device && code ? { protocol: { code, version } } : {}),
      timeZone: zone,
      ...(uncertaintyAh ? { uncertaintyAh } : {}),
      ...(asked.file === chosen ? answers : {}),
    });
    if (answer) router.push(`/parts/import/${answer.value.id}`);
  }
  // The answer names each question that the file leaves open. They stay on the page until another file is chosen.
  const now = trouble?.mistakes?.filter((m) => questions.includes(m.field as Question)) ?? [];
  if (now.length && (asked.file !== chosen || now.some((m) => !open.find((o) => o.field === m.field))))
    setAsked({ file: chosen, list: [...open.filter((o) => !now.find((m) => m.field === o.field)), ...now] });
  const fields = ["sourceId", "protocol", "uncertaintyAh", ...questions];
  const file = at("file") ?? elsewhere(...fields);

  return (
    <form onSubmit={submit} className="s-form" noValidate>
      <div>
        <FileField id="file" files={files} label={t.file} table />
        {file && (
          <p className="a-hint a-hint-bad" role="alert">
            {trouble?.mistakes?.[0]?.detail ?? file}
          </p>
        )}
      </div>
      {open.map((question) => {
        const field = question.field as Question;
        return (
          <div className="s-question" key={field}>
            <Choice
              legend={`${question.detail} ${t.which}`}
              name={field}
              value={answers[field] ?? null}
              onChoose={(value) => {
                setAnswers({ ...answers, [field]: value });
                setTrouble(null);
              }}
              options={Object.entries(t.ask[field]).map(([value, [label, about]]) => ({
                value,
                label,
                about,
              }))}
            />
          </div>
        );
      })}
      {devices.length === 0 ? (
        <Message
          tone="worn"
          title={t.needsTester}
          action={
            maySetUp && (
              <Link className="a-link" href="/settings/devices">
                {text.test.not.device.link}
              </Link>
            )
          }
        />
      ) : (
        <SelectField
          id="sourceId"
          label={t.tester}
          error={at("sourceId")}
          value={device}
          onChange={(e) => {
            setDevice(e.target.value);
            setTrouble(null);
          }}
          options={[
            ...devices.map((d) => ({
              value: d.id,
              label: (d.calibratedUntil ?? "") >= today ? d.name : text.test.ended(d.name),
            })),
            { value: "", label: t.noTester },
          ]}
        />
      )}
      {inUse && (
        <>
          {protocols.length > 0 && (
            <SelectField
              id="protocol"
              label={t.protocol}
              error={at("protocol")}
              value={protocol}
              onChange={(e) => {
                setProtocol(e.target.value);
                setTrouble(null);
              }}
              options={protocols.map((p) => ({
                value: `${p.code} ${p.version}`,
                label: `${p.code} ${p.version}${p.status === "DRAFT" ? `, ${t.draft}` : ""}`,
              }))}
            />
          )}
          <Field
            id="uncertaintyAh"
            label={t.exact}
            unit="± Ah"
            hint={t.exactHint}
            error={at("uncertaintyAh")}
            inputMode="decimal"
            autoComplete="off"
            maxLength={12}
            value={exact}
            onChange={(e) => {
              setExact(e.target.value);
              setTrouble(null);
            }}
          />
          <SelectField
            id="timeZone"
            label={t.clock}
            error={at("timeZone")}
            value={zone}
            onChange={(e) => setZone(e.target.value)}
            options={zones.map((z) => ({ value: z, label: clockName(z) }))}
          />
        </>
      )}
      <div className="a-actions">
        <Button type="submit" kind="main" large busy={busy || waits}>
          {t.go}
        </Button>
      </div>
    </form>
  );
}
