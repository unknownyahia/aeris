"use client";
import { useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { text } from "@/text";
import { Button, Choice, Panel } from "@/ui";
import { LabelSticker, type Sticker } from "./LabelSticker";

const t = text.label;
/** Three rows of eight, 70 x 37 mm each: the usual sheet for offices, without a margin. */
const onOneSheet = 24;
type Paper = keyof typeof t.papers;

/** The page exists twice: on the screen, and as what comes out of the printer. Only the browser knows the second one. */
const useInBrowser = () =>
  useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

/** Which paper, which place on a sheet that is not new any more, and the button. */
export function LabelPrint({ labels, onThisComputer }: { labels: Sticker[]; onThisComputer: boolean }) {
  const [own, setPaper] = useState<Paper | null>(null);
  /** Until somebody chooses: many labels go on sheets, one goes on the roll. */
  const paper = own ?? (labels.length > 1 ? "SHEET" : "ROLL");
  const [first, setFirst] = useState(0);
  const [twice, setTwice] = useState(false);
  const ready = useInBrowser();
  /** Two of the same lie next to each other. */
  const all = twice ? labels.flatMap((label) => [label, label]) : labels;
  const sheets = Math.ceil((first + all.length) / onOneSheet);
  const pages = Array.from({ length: sheets }, (_, page) =>
    Array.from({ length: onOneSheet }, (_, place) => all[page * onOneSheet + place - first]),
  );
  return (
    <Panel>
      <div className="s-print">
        <Choice
          legend={t.paper}
          name="paper"
          value={paper}
          onChoose={(value) => setPaper(value as Paper)}
          options={(Object.keys(t.papers) as Paper[]).map((value) => ({
            value,
            label: t.papers[value][0],
            about: t.papers[value][1],
          }))}
        />
        {paper === "SHEET" && (
          <fieldset className="s-places">
            <legend>{t.first}</legend>
            <div className="s-a4">
              {Array.from({ length: onOneSheet }, (_, place) => (
                <label key={place} data-used={place >= first && place < first + all.length}>
                  <input
                    type="radio"
                    name="first"
                    checked={place === first}
                    onChange={() => setFirst(place)}
                  />
                  <span className="a-only-read">{t.place(place + 1)}</span>
                </label>
              ))}
            </div>
            <p className="a-note">{t.sheets(sheets)}</p>
          </fieldset>
        )}
        <label className="s-twice">
          <input type="checkbox" checked={twice} onChange={() => setTwice(!twice)} />
          <span>
            <strong>{t.twice}</strong>
            <span className="a-note">{t.twiceWhat}</span>
          </span>
        </label>
        <p className="a-note">{t.exact}</p>
        {onThisComputer && <p className="s-print-here">{t.here}</p>}
        <Button
          kind="main"
          icon="print"
          large
          wide
          disabled={all.length === 0}
          onClick={() => window.print()}
        >
          {t.print(all.length)}
        </Button>
      </div>
      {ready &&
        createPortal(
          <div className="s-printout" aria-hidden="true">
            {paper === "ROLL"
              ? all.map((label, i) => <LabelSticker key={i} {...label} />)
              : pages.map((places, page) => (
                  <div className="s-a4-page" key={page}>
                    {places.map((label, place) => (
                      <div key={place}>{label && <LabelSticker {...label} />}</div>
                    ))}
                  </div>
                ))}
          </div>,
          document.body,
        )}
    </Panel>
  );
}
