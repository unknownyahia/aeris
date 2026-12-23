"use client";
import { useEffect, useRef, useState } from "react";
import type { StoredFile } from "@/api/types";
import { text } from "@/text";
import { fileSize } from "./format";
import { Icon } from "./icons";
import type { Enclosed } from "./outbox";
import { sendFile } from "./send-file";
import { sessionLost } from "./still-there";

const t = text.files;
const largest = 25 * 1024 * 1024;
const photoKinds = "image/jpeg,image/png,image/webp";
const allKinds = `${photoKinds},application/pdf,text/csv,application/json,.pdf,.csv,.txt,.tsv,.json`;
const tables = "text/csv,.csv,.txt,.tsv";
/** What is wrong with a file before it leaves this computer. */
export const wrongWith = (file: File, table = false) =>
  file.size === 0
    ? t.empty
    : file.size > largest
      ? text.errors.FILE_TOO_LARGE
      : table && /\.(xls[xmb]?|ods|numbers)$/i.test(file.name)
        ? t.workbook
        : undefined;

/** What is wrong with the file itself, and stays wrong. */
const staysWrong = ["FILE_TOO_LARGE", "PHOTO_TOO_LARGE", "FILE_TYPE_NOT_ALLOWED", "FILE_BLOCKED"];

/** A file that somebody has chosen, on its way to AERIS. */
export type Arriving = {
  key: string;
  file: File;
  /** A photo is shown at once, from this browser. */
  picture?: string;
  /** How much of it has left, from 0 to 1. */
  share: number;
  stored?: StoredFile;
  trouble?: string;
  /** Would the same file get another answer the next time? */
  worthATry?: boolean;
};
export type Files = ReturnType<typeof useFiles>;
/** A file of a form that is not finished: as AERIS has it already, or as it is. */
export type KeptFile = { stored?: StoredFile; file?: File };

/**
 * Photos and reports for a form. Each one leaves as soon as somebody chooses it, two at a time. So when the form is
 * saved, they are mostly there already, and a weak signal costs no second try of the whole form.
 */
export function useFiles(organisation: string) {
  const [list, setList] = useState<Arriving[]>([]);
  const ways = useRef(new Map<string, { stop: () => void; done: Promise<StoredFile | null> }>());
  const lanes = useRef<Promise<unknown>[]>([Promise.resolve(), Promise.resolve()]);
  const turn = useRef(0);
  const change = (key: string, now: Partial<Arriving>) =>
    setList((all) => all.map((one) => (one.key === key ? { ...one, ...now } : one)));

  useEffect(() => {
    const open = ways.current;
    return () => open.forEach((way) => way.stop());
  }, []);

  function start(key: string, file: File) {
    let stopped = false;
    let stop = () => {
      stopped = true;
    };
    const lane = turn.current++ % lanes.current.length;
    const done = lanes.current[lane].then(async () => {
      if (stopped) return null;
      const way = sendFile(organisation, file, (share) => change(key, { share }));
      stop = way.stop;
      const answer = await way.answer;
      if (answer === "lost") change(key, { trouble: t.lost, worthATry: true });
      else if (!answer.ok) {
        if (answer.code === "SIGN_IN_REQUIRED") window.dispatchEvent(new Event(sessionLost));
        change(key, { trouble: text.errors[answer.code], worthATry: !staysWrong.includes(answer.code) });
      } else if (answer.value.state === "BLOCKED") change(key, { trouble: t.virus });
      else {
        change(key, { stored: answer.value, share: 1 });
        return answer.value;
      }
      return null;
    });
    lanes.current[lane] = done;
    ways.current.set(key, { stop: () => stop(), done });
  }
  function add(chosen: Iterable<File>, table?: boolean) {
    for (const file of chosen) {
      const key = crypto.randomUUID();
      const picture = file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined;
      const trouble = wrongWith(file, table);
      setList((all) => [...all, { key, file, picture, share: 0, trouble }]);
      if (!trouble) start(key, file);
    }
  }
  function again(key: string) {
    const one = list.find((a) => a.key === key);
    if (!one) return;
    change(key, { trouble: undefined, share: 0 });
    start(key, one.file);
  }
  function remove(key: string) {
    ways.current.get(key)?.stop();
    ways.current.delete(key);
    const picture = list.find((one) => one.key === key)?.picture;
    if (picture) URL.revokeObjectURL(picture);
    setList((all) => all.filter((one) => one.key !== key));
  }
  function clear() {
    for (const { key } of list) remove(key);
  }
  /** Waits for those on their way. Gives back their numbers, or nothing when one of them has a problem. */
  async function ready(): Promise<string[] | null> {
    if (list.some((one) => one.trouble)) return null;
    const there = await Promise.all([...ways.current.values()].map((way) => way.done));
    return there.every((file) => file != null) ? there.map((file) => file!.id) : null;
  }
  /**
   * The same for a form that can wait for a signal: what has not arrived goes along as it is, and later. Only a file that
   * AERIS does not want stops the form.
   */
  async function enclosed(): Promise<Enclosed[] | null> {
    if (list.some((one) => one.trouble && !one.worthATry)) return null;
    const there = await Promise.all(list.map(({ key }) => ways.current.get(key)?.done));
    return list.map(({ file, stored }, i) => {
      const arrived = there[i] ?? stored;
      return arrived ? { name: arrived.name, id: arrived.id } : { name: file.name, file };
    });
  }
  /** What a browser keeps of them, and how they come back. */
  const kept: KeptFile[] = list.map(({ stored, file }) => (stored ? { stored } : { file }));
  function bring(before: KeptFile[]) {
    for (const { stored, file } of before)
      if (file) add([file]);
      else if (stored) {
        const [key, back] = [crypto.randomUUID(), new File([], stored.name, { type: stored.mediaType })];
        setList((all) => [...all, { key, file: back, share: 1, stored }]);
      }
  }
  return { list, add, again, remove, clear, ready, enclosed, kept, bring };
}

/**
 * Takes photos and reports in, on the phone with the camera, on the computer also by dropping them here. `table` is for a
 * form that is about one table: the next file takes the place of the first. `along` is for a form that can wait for a
 * signal (`useSend`): what has not arrived is no problem there.
 */
export function FileField({
  id,
  files,
  label,
  hint,
  table,
  along,
}: {
  id: string;
  files: Files;
  label: string;
  hint?: string;
  table?: boolean;
  along?: boolean;
}) {
  const [over, setOver] = useState(false);
  const add = (chosen: FileList | null) => {
    if (table && chosen?.length) files.clear();
    files.add(table ? [...(chosen ?? [])].slice(0, 1) : (chosen ?? []), table);
  };
  const chosen = (e: React.ChangeEvent<HTMLInputElement>) => {
    add(e.target.files);
    e.target.value = ""; // so the same file can be chosen again
  };
  return (
    <div role="group" aria-labelledby={`${id}-label`}>
      <p className="a-label" id={`${id}-label`}>
        {label}
      </p>
      {files.list.length > 0 && (
        <ul className="a-files">
          {files.list.map((one) => (
            <FileRow key={one.key} one={one} files={files} along={along} />
          ))}
        </ul>
      )}
      <div
        className={over ? "a-file-doors a-file-over" : "a-file-doors"}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          add(e.dataTransfer.files);
        }}
      >
        {!table && (
          <label className="a-file-door a-file-camera">
            <Icon name="camera" size={22} />
            {t.take}
            <input
              type="file"
              accept={photoKinds}
              capture="environment"
              className="a-only-read"
              onChange={chosen}
            />
          </label>
        )}
        <label className="a-file-door">
          <Icon name="upload" size={22} />
          <span className="a-by-hand">{table ? t.table : t.add}</span>
          <span className="a-by-mouse">{table ? t.dropTable : t.drop}</span>
          <input
            id={id}
            type="file"
            accept={table ? tables : allKinds}
            multiple={!table}
            className="a-only-read"
            onChange={chosen}
          />
        </label>
      </div>
      {hint && <p className="a-hint">{hint}</p>}
    </div>
  );
}

function FileRow({ one, files, along }: { one: Arriving; files: Files; along?: boolean }) {
  const { key, file, picture, share, stored, worthATry } = one;
  const goesLater = along && worthATry;
  const trouble = goesLater ? undefined : one.trouble;
  const name = stored?.name ?? file.name;
  const says =
    trouble ??
    (goesLater ? t.along : null) ??
    (stored
      ? stored.state === "WAITING"
        ? t.later
        : t.there(fileSize(stored.sizeBytes))
      : share >= 1
        ? t.checking
        : t.onItsWay);
  return (
    <li className={trouble ? "a-file a-file-bad" : "a-file"}>
      <span className="a-file-picture">
        {/* A picture from this browser needs no help of Next.js. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {picture ? <img src={picture} alt="" /> : <Icon name="file" size={24} />}
      </span>
      <span className="a-file-about">
        <strong>{name}</strong>
        <span role="status">{says}</span>
      </span>
      {trouble && worthATry && (
        <button type="button" className="a-link a-file-again" onClick={() => files.again(key)}>
          {text.states.retry}
        </button>
      )}
      <button
        type="button"
        className="a-file-off"
        aria-label={t.remove(name)}
        onClick={() => files.remove(key)}
      >
        <Icon name="close" size={20} />
      </button>
      {!stored && !trouble && (
        <progress className="a-file-share" max={1} value={share} aria-label={t.onItsWay} />
      )}
    </li>
  );
}
