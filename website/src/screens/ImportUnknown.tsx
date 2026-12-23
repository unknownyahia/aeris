"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Import, NewBatteries } from "@/api/types";
import { text } from "@/text";
import { Button, Message, Panel, SelectField, useSave } from "@/ui";
import { Link } from "@/ui/link";
import type { ImportData } from "./ImportScreen";

const t = text.loaded;
/** More than this stay in the list and are only counted here. */
const shown = 12;
/** So many go in one step. */
const most = 500;
type Scheme = NewBatteries["scheme"];

/** Batteries that stand in the file and not in AERIS. One that looks like another is not chosen by itself. */
export function ImportUnknown({
  unknown,
  models,
  list,
  mayRegister,
  register,
}: {
  unknown: Import["unknown"];
  models: ImportData["models"];
  list: boolean;
  mayRegister: boolean;
  register: ImportData["register"];
}) {
  const router = useRouter();
  const [scheme, setScheme] = useState<Scheme>("MAKER_SERIAL");
  const [model, setModel] = useState(models[0]?.id ?? "");
  const [turned, setTurned] = useState<Record<string, boolean>>({});
  const [done, setDone] = useState(0);
  const { send, busy, trouble, setTrouble } = useSave(register);
  const isChosen = (u: Import["unknown"][number]) => turned[u.number] ?? u.similar.length === 0;
  const chosen = unknown.filter(isChosen).slice(0, most);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const answer = await send({ typeId: model, scheme, numbers: chosen.map((u) => u.number) });
    if (!answer) return;
    setDone(chosen.length);
    router.refresh();
  }
  return (
    <Panel title={t.unknown(unknown.length)}>
      {done > 0 && (
        <Message
          tone="good"
          title={t.registered(done)}
          action={
            <Link className="a-link" href="/parts/labels">
              {text.labels.title}
            </Link>
          }
        />
      )}
      <p className="a-soft">{mayRegister ? (list ? t.unknownList : t.unknownWhat) : t.onlyManager}</p>
      <form onSubmit={submit} className="s-form s-after-lines" noValidate>
        <ul className="s-unknowns">
          {unknown.slice(0, shown).map((u) => (
            <li key={u.number}>
              <label>
                {mayRegister && (
                  <input
                    type="checkbox"
                    checked={isChosen(u)}
                    onChange={() => {
                      setTurned({ ...turned, [u.number]: !isChosen(u) });
                      setTrouble(null);
                    }}
                  />
                )}
                <strong className="s-unknown">{u.number}</strong>
              </label>
              {u.similar.length > 0 ? (
                <Link className="a-link s-odd" href={`/parts/${u.similar[0].id}`}>
                  {t.nearly(u.similar[0].code)}
                </Link>
              ) : (
                !list && <span className="a-note">{t.inRows(u.rows)}</span>
              )}
            </li>
          ))}
          {unknown.length > shown && <li className="a-note">{t.andMore(unknown.length - shown)}</li>}
        </ul>
        {mayRegister &&
          (models.length === 0 ? (
            <Link className="a-link" href="/models/new">
              {t.noModel}
            </Link>
          ) : (
            <>
              <SelectField
                id="scheme"
                label={t.what}
                value={scheme}
                onChange={(e) => setScheme(e.target.value as Scheme)}
                options={Object.entries(t.schemes).map(([value, label]) => ({ value, label }))}
              />
              <SelectField
                id="model"
                label={t.whichModel}
                value={model}
                onChange={(e) => setModel(e.target.value)}
                options={models.map((m) => ({ value: m.id, label: m.name }))}
              />
              {trouble && <Message tone="weak" title={trouble.mistakes?.[0]?.detail ?? trouble.says} />}
              <Button type="submit" wide busy={busy} disabled={chosen.length === 0}>
                {t.register(chosen.length)}
              </Button>
            </>
          ))}
      </form>
    </Panel>
  );
}
