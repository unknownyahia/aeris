"use client";
import { useState, type ReactNode } from "react";
import type { PartLabel } from "@/api/types";
import { text } from "@/text";
import { Button, Code, Columns, Panel, Table } from "@/ui";
import { shortDay } from "@/ui/format";
import { LabelPrint } from "./LabelPrint";

const t = text.labels;
/** Whoever registered batteries today wants to print their labels, and not those of last year once more. */
const isNew = (label: PartLabel, now: string) =>
  Date.parse(now) - Date.parse(label.registeredAt) < 86_400_000;

export function LabelsChoice({
  labels,
  now,
  onThisComputer,
  pages,
}: {
  labels: PartLabel[];
  now: string;
  onThisComputer: boolean;
  pages: ReactNode;
}) {
  const fresh = labels.filter((l) => isNew(l, now)).map((l) => l.token);
  const [chosen, setChosen] = useState(() => new Set(fresh));
  const turn = (token: string) => {
    const next = new Set(chosen);
    if (!next.delete(token)) next.add(token);
    setChosen(next);
  };
  return (
    <Columns main={1.9}>
      <Panel>
        <div className="a-actions s-choose">
          <Button onClick={() => setChosen(new Set(labels.map((l) => l.token)))}>
            {t.all(labels.length)}
          </Button>
          {fresh.length > 0 && fresh.length < labels.length && (
            <Button onClick={() => setChosen(new Set(fresh))}>{t.fresh(fresh.length)}</Button>
          )}
          <Button kind="quiet" disabled={chosen.size === 0} onClick={() => setChosen(new Set())}>
            {t.noneOfThem}
          </Button>
        </div>
        <Table
          label={t.title}
          columns={[
            { label: t.head.battery },
            { label: t.head.number, width: "24%", extra: true },
            { label: t.head.model, width: "26%", extra: true },
            { label: t.head.since, width: "20%" },
          ]}
        >
          {labels.map(({ part, type, token, registeredAt }) => (
            <tr key={token}>
              <th scope="row">
                <span className="s-choose-one">
                  <input
                    type="checkbox"
                    checked={chosen.has(token)}
                    onChange={() => turn(token)}
                    aria-label={t.choose(part.code)}
                  />
                  <Code href={`/parts/${part.id}`}>{part.code}</Code>
                </span>
              </th>
              <td className="a-extra">{part.serialNumber}</td>
              <td className="a-extra">{type.name}</td>
              <td className="a-number">{shortDay(registeredAt, now)}</td>
            </tr>
          ))}
        </Table>
        {pages}
      </Panel>
      <aside className="s-stay">
        <LabelPrint labels={labels.filter((l) => chosen.has(l.token))} onThisComputer={onThisComputer} />
      </aside>
    </Columns>
  );
}
