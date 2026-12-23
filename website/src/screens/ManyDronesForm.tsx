"use client";
import { useMemo, useState, type FormEvent } from "react";
import { text } from "@/text";
import { Button, ButtonLink, Columns, Icon, Message, Panel, Saved, Table, TextArea, useSave } from "@/ui";
import { mistakesIn, most, rowOf, rowsIn, type RowMistake } from "./drone-facts";
import { DroneKind, useKind } from "./DroneKind";
import type { ManyDronesData } from "./ManyDronesScreen";

const t = text.manyDrones;

export function ManyDronesForm({
  models,
  fleets,
  limited,
  start,
  addsModels,
  save,
}: Omit<ManyDronesData, "who" | "may"> & { addsModels: boolean }) {
  const kind = useKind({ models, fleets, start });
  const [list, setList] = useState("");
  const [tried, setTried] = useState(false);
  const [added, setAdded] = useState(0);
  const { send, busy, trouble, setTrouble, at } = useSave(save);
  const { rows, heading } = useMemo(() => rowsIn(list), [list]);
  const own = useMemo(() => mistakesIn(rows), [rows]);
  const clear = () => setTrouble(null);

  /** What only the backend knows: a code or a number that a drone has already. */
  const theirs = (trouble?.mistakes ?? []).flatMap((mistake): RowMistake[] => {
    const row = rowOf(mistake.field ?? "", rows);
    if (!row) return [];
    return [{ ...row, says: row.field === "code" ? text.addDrone.codeTaken : text.addDrone.numberTaken }];
  });
  const mistakes = [...own, ...theirs];
  const wrong = new Set(mistakes.map((m) => m.line));
  const shown = [...rows.filter((r) => wrong.has(r.line)), ...rows.filter((r) => !wrong.has(r.line))];
  const about = (line: number, field: RowMistake["field"]) =>
    mistakes.filter((m) => m.line === line && m.field === field).map((m) => m.says);

  async function submit(event: FormEvent) {
    event.preventDefault();
    clear();
    setTried(true);
    if (kind.fleetMissing) {
      setTrouble({ field: "fleetId", says: limited ? text.addDrone.fleetMissing : text.addDrone.fleetOpen });
      return document.getElementById("fleetId")?.focus();
    }
    if (!rows.length || rows.length > most) return document.getElementById("list")?.focus();
    if (own.length) return document.getElementById("found")?.focus();
    const answer = await send({
      ...kind.kind,
      drones: rows.map((row) => ({ code: row.code, serialNumber: row.number })),
    });
    if (!answer) return;
    setAdded(answer.value.added);
  }

  if (added)
    return (
      <Columns main={0}>
        <Panel>
          <Saved
            title={t.done(added)}
            actions={
              <>
                <ButtonLink kind="main" icon="plus" href="/parts/new">
                  {text.actions.addBattery}
                </ButtonLink>
                <ButtonLink icon="drone" href="/fleet">
                  {t.toFleet}
                </ButtonLink>
              </>
            }
          >
            {t.doneWhat}
          </Saved>
        </Panel>
      </Columns>
    );

  const elsewhere =
    trouble && trouble.field !== "fleetId" && !theirs.length
      ? trouble.code === "ALREADY_EXISTS"
        ? text.addDrone.hidden
        : trouble.says
      : null;
  const listError = rows.length > most ? t.tooMany(most) : tried && !rows.length ? t.empty : undefined;
  return (
    <form onSubmit={submit} noValidate>
      <Columns main={1}>
        <Panel title={t.list}>
          <div className="s-form">
            <DroneKind
              {...{ kind, models, fleets, limited, addsModels }}
              error={at("fleetId")}
              changed={clear}
              then="drones"
            />
            <TextArea
              id="list"
              label={t.paste}
              hint={t.pasteHint}
              rows={9}
              wrap="off"
              spellCheck={false}
              autoComplete="off"
              autoCapitalize="characters"
              placeholder={t.example}
              maxLength={200_000}
              value={list}
              onChange={(e) => {
                setList(e.target.value);
                setTried(false);
                clear();
              }}
              error={listError}
            />
            {elsewhere && <Message tone="weak" title={elsewhere} />}
            <div className="a-actions">
              <Button type="submit" kind="main" large busy={busy}>
                {t.save(rows.length)}
              </Button>
              <span className="a-note">{t.none}</span>
            </div>
          </div>
        </Panel>
        <section className="a-panel" id="found" tabIndex={-1} aria-labelledby="found-title">
          <div className="a-panel-head">
            <h2 className="a-heading" id="found-title" aria-live="polite">
              {t.found(rows.length)}
            </h2>
          </div>
          {rows.length === 0 ? (
            <p className="a-soft">{t.foundWhat}</p>
          ) : (
            <>
              <p className={wrong.size ? "s-look a-weak" : "s-look a-good"}>
                <Icon name={wrong.size ? "alert" : "check"} size={19} weight={2.4} />
                {wrong.size ? t.wrong(wrong.size) : t.fine}
              </p>
              {heading && <p className="a-note">{t.heading}</p>}
              <div className="s-rows">
                <Table
                  label={t.list}
                  columns={[
                    { label: t.head.line, width: "14%" },
                    { label: t.head.code, width: "40%" },
                    { label: t.head.number },
                  ]}
                >
                  {shown.slice(0, most).map((row) => (
                    <tr key={row.line}>
                      <td className="a-number a-note">{row.line}</td>
                      <th scope="row">
                        <Cell value={row.code} mistakes={about(row.line, "code")} />
                      </th>
                      <td>
                        <Cell value={row.number} mistakes={about(row.line, "number")} />
                      </td>
                    </tr>
                  ))}
                </Table>
              </div>
            </>
          )}
        </section>
      </Columns>
    </form>
  );
}

function Cell({ value, mistakes }: { value: string; mistakes: string[] }) {
  return (
    <>
      {value && <span className="a-code a-code-plain">{value}</span>}
      {mistakes.map((says) => (
        <span key={says} className="s-cell-wrong">
          {says}
        </span>
      ))}
    </>
  );
}
