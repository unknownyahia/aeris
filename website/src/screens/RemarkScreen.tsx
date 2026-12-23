"use client";
import { useRef, useState, type FormEvent } from "react";
import type { Evidence, Part } from "@/api/types";
import { text } from "@/text";
import {
  Began,
  Button,
  ButtonLink,
  Done,
  FileField,
  Message,
  PhonePage,
  TextArea,
  useClock,
  useFiles,
  useSend,
  useTyped,
  type KeptFile,
  type Who,
} from "@/ui";
import { fromDayAndTime, longDay } from "@/ui/format";
import type { SavedTest } from "./AddTestScreen";
import { mainValue, testedBy } from "./battery-facts";
import { aboutTest } from "./correction-facts";
import { has } from "./pages";
import { WaitingScreen } from "./WaitingScreen";
import { When } from "./When";

export type RemarkData = {
  now: string;
  who: Pick<Who, "organisationId" | "personId">;
  part: Pick<Part, "id" | "code" | "where">;
  /** The test that the remark is about, for example one that another organisation wrote. */
  about?: Evidence;
  /** After a scan, the camera comes first and the words second. */
  photo?: boolean;
};
const t = text.remark;

/** What somebody sees at a battery, in words. It is kept like a test. */
export function RemarkScreen({ now, who, part, about, photo }: RemarkData) {
  const { organisationId } = who;
  const [note, setNote] = useState("");
  const [when, setWhen] = useState("");
  const [missing, setMissing] = useState(false);
  const [done, setDone] = useState(false);
  const files = useFiles(organisationId);
  const [arrives, setArrives] = useState(false);
  const { send, busy, waits, trouble, setTrouble } = useSend<SavedTest>(organisationId);
  const time = useClock(now);
  /** The moment of the first try, so a second try is the same remark. */
  const began = useRef({ note, when, at: "" });
  const typed = useTyped<{ note: string; when: string; files: KeptFile[] }>(
    `remark ${who.personId} ${part.id} ${about?.id ?? ""}`,
    { note, when, files: files.kept },
    !note.trim() && !files.list.length,
    (before) => {
      setNote(before.note);
      setWhen(before.when);
      files.bring(before.files);
    },
  );
  const back = photo ? `/scan/${part.id}` : `/parts/${part.id}`;
  const day = about && longDay(about.observedAt);
  const by = about && testedBy(about, organisationId, " on ");
  const value = about ? (mainValue(about)?.value ?? null) : null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    // A photo can say it all.
    if (note.trim().length < 3 && !files.list.length) {
      setMissing(true);
      return document.getElementById("note")?.focus();
    }
    setArrives(true);
    const enclosed = await files.enclosed();
    setArrives(false);
    if (!enclosed) return setTrouble({ says: text.files.notReady });
    if (began.current.note !== note || began.current.when !== when || !began.current.at)
      began.current = { note, when, at: when ? fromDayAndTime(when) : time() };
    const words = `${about ? aboutTest(day!, by!, value) : ""} ${note.trim()}`.trim();
    const parcel = {
      ...{ about: typed.name, typed: typed.value },
      kind: "test" as const,
      icon: enclosed.length ? ("camera" as const) : ("edit" as const),
      title: t.short(part.code),
      page: `/parts/${part.id}/${photo ? "photo" : "remark"}${about ? `?about=${about.id}` : ""}`,
      to: { part: part.id },
      content: {
        kind: "INSPECTION",
        place: part.where.state === "INSTALLED" ? "IN_DRONE" : "ON_SHELF",
        observedAt: began.current.at,
        values: [],
        ...(words ? { note: words } : {}),
      },
      files: enclosed,
    };
    if (await send(parcel, typed)) setDone(true);
  }

  const title = photo ? t.photo : t.title;
  if (waits) return <WaitingScreen />;
  if (done)
    return (
      <PhonePage
        title={title}
        about={part.code}
        back={back}
        actions={
          <>
            {photo && has("scan") && (
              <ButtonLink kind="main" icon="scan" wide href="/scan">
                {text.test.scanNext}
              </ButtonLink>
            )}
            <ButtonLink kind={photo ? undefined : "main"} wide href={back}>
              {text.test.seeBattery}
            </ButtonLink>
          </>
        }
      >
        <div role="status">
          <Done level={2} title={t.saved}>
            {t.savedWhat}
          </Done>
        </div>
      </PhonePage>
    );
  const words = (
    <TextArea
      key="note"
      id="note"
      label={photo ? t.photoNote : t.note}
      hint={t.hint}
      rows={photo ? 3 : 5}
      maxLength={3500}
      value={note}
      error={missing ? t.missing : undefined}
      onChange={(e) => {
        setNote(e.target.value);
        setMissing(false);
        setTrouble(null);
      }}
    />
  );
  const pictures = <FileField key="files" id="files" files={files} label={t.files} along />;
  return (
    <PhonePage title={title} about={part.code} back={back}>
      <form id="remark" className="s-test" onSubmit={submit} noValidate>
        <Began
          since={typed.since}
          now={now}
          onFresh={() => {
            typed.fresh();
            setNote("");
            setWhen("");
            files.clear();
          }}
        />
        {about && (
          <div className="s-source">
            <p>
              <span className="a-note">{t.aboutTest(day!, by!)}</span>
              <strong>{value ?? about.note}</strong>
            </p>
          </div>
        )}
        {photo ? [pictures, words] : [words, pictures]}
        <When value={when} onChange={setWhen} />
        {trouble && <Message tone="weak" title={trouble.mistakes?.[0]?.detail ?? trouble.says} />}
      </form>
      <div className="a-phone-end s-test-end">
        <Button type="submit" form="remark" kind="main" wide busy={busy || arrives}>
          {photo ? t.photoSave : t.save}
        </Button>
      </div>
    </PhonePage>
  );
}
