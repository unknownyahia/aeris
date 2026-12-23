import type { Import, NewImport, Permission, Protocol, Source } from "@/api/types";
import { text } from "@/text";
import { ButtonLink, Columns, Empty, Frame, Head, Panel, Table, TopBar, type Save, type Who } from "@/ui";
import { clock, shortDay } from "@/ui/format";
import { Link } from "@/ui/link";
import { LoadForm } from "./LoadForm";

export type LoadData = {
  who: Who;
  now: string;
  may: Permission[];
  /** The devices from which a person brings results, the usual one first. */
  devices: Pick<Source, "id" | "name" | "calibratedUntil">[];
  /** Those in use first, then those that wait for an expert. */
  protocols: Pick<Protocol, "code" | "version" | "title" | "status">[];
  /** Names of clocks like Asia/Qatar, the usual ones first. */
  zones: string[];
  /** GET /imports, the newest first */
  files: { items: Import[]; next: string | null };
  /** POST /imports */
  start: Save<[file: NewImport], Import>;
};
const t = text.load;

/** Many tests at once, from the file of a battery tester. */
export function LoadScreen({ who, now, may, devices, protocols, zones, files, start }: LoadData) {
  return (
    <Frame active="parts" who={who}>
      <TopBar path={[{ label: text.places.parts, href: "/parts" }, { label: t.title }]} />
      <Head title={t.title} lead={t.lead} />
      {may.includes("EVIDENCE_ADD") && (
        <Columns main={1.35}>
          <Panel title={t.form}>
            <LoadForm
              organisationId={who.organisationId}
              {...{ devices, protocols, zones, start }}
              today={now.slice(0, 10)}
              maySetUp={may.includes("SETUP")}
            />
          </Panel>
          <aside>
            <Panel title={t.looks}>
              <p className="a-soft">{t.looksWhat}</p>
              <Sheet />
              <p className="a-strong s-after-lines">{t.more}</p>
              <dl className="s-columns">
                {t.columns.map(([names, what]) => (
                  <div key={names}>
                    <dt>
                      {names.split(", ").map((name) => (
                        <code key={name} className="a-code" lang="en">
                          {name}
                        </code>
                      ))}
                    </dt>
                    <dd className="a-note">{what}</dd>
                  </div>
                ))}
              </dl>
              <div className="a-actions s-after-lines">
                <ButtonLink direct icon="file" href="/parts/import/template">
                  {who.sample ? t.sample : t.template}
                </ButtonLink>
              </div>
              <p className="a-note s-after-lines">{t.list}</p>
              <p className="a-note s-after-lines">{t.others}</p>
            </Panel>
          </aside>
        </Columns>
      )}
      <div className={may.includes("EVIDENCE_ADD") ? "s-after" : "s-after s-below-head"}>
        <Panel title={t.before}>
          {files.items.length === 0 ? (
            <Empty title={t.none} />
          ) : (
            <Table
              label={t.before}
              columns={[
                { label: t.head.file },
                { label: t.head.when, width: "17%" },
                { label: t.head.who, width: "17%", extra: true },
                { label: t.head.device, width: "15%", extra: true },
                { label: t.head.what, width: "19%" },
              ]}
            >
              {files.items.map((file) => {
                const when = file.finishedAt ?? file.startedAt;
                return (
                  <tr key={file.id}>
                    <th scope="row">
                      <Link className="a-link s-file-name" href={`/parts/import/${file.id}`}>
                        {file.fileName}
                      </Link>
                    </th>
                    <td className="a-number">
                      <span className="a-whole">{shortDay(when, now)}</span>{" "}
                      <span className="a-note a-whole">{clock(when)}</span>
                    </td>
                    <td className="a-extra">{(file.finishedBy ?? file.startedBy).name}</td>
                    <td className="a-extra">{file.source?.name}</td>
                    <td className={file.status === "DONE" ? undefined : "a-note"}>
                      {file.status === "DONE" ? t.state.DONE(file.added) : t.state[file.status]}
                    </td>
                  </tr>
                );
              })}
            </Table>
          )}
          {files.next && (
            <p className="s-after-lines">
              <Link className="a-link" href={`/parts/import?after=${encodeURIComponent(files.next)}`}>
                {t.older}
              </Link>
            </p>
          )}
        </Panel>
      </div>
    </Frame>
  );
}

/** The file as Excel shows it, because a picture of it says more than its description. */
function Sheet() {
  return (
    <div className="s-sheet" role="img" aria-label={t.sheet.map((row) => row.join(", ")).join("; ")}>
      <table aria-hidden="true">
        <thead>
          <tr>
            <td />
            {["A", "B", "C"].map((letter) => (
              <td key={letter}>{letter}</td>
            ))}
          </tr>
        </thead>
        <tbody>
          {t.sheet.map((row, i) => (
            <tr key={i}>
              <td>{i + 1}</td>
              {row.map((cell) => (
                <td key={cell}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
