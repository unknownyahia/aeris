import type { BatteryModel, ModelDocument, PartType, Permission } from "@/api/types";
import { text } from "@/text";
import {
  ButtonLink,
  Columns,
  Empty,
  fileAddress,
  Frame,
  Head,
  Icon,
  Line,
  Panel,
  Slots,
  Source,
  Table,
  TopBar,
  type Who,
} from "@/ui";
import { longDay } from "@/ui/format";
import { AddDocument, RemoveDocument, type DocumentActions } from "./DocumentForms";
import { filledIn, said } from "./model-facts";

export type ModelData = {
  who: Who;
  now: string;
  may: Permission[];
  type: PartType;
  /** GET /part-types/{typeId}/documents */
  documents: ModelDocument[];
  addDocument: DocumentActions["add"];
  removeDocument: DocumentActions["remove"];
};
const t = text.model;
const nameOf = (field: string) => t.fields[field]?.[0] ?? t.inputs[field]?.name ?? t.names[field] ?? field;

/** A battery model: every value with the words of the maker and the document they stand in. */
export function ModelScreen(data: ModelData) {
  const { who, now, may, type } = data;
  const model = type.battery;
  const manage = may.includes("SETUP");
  const yours = type.whose === "YOURS";
  const open = model ? filledIn(model, "publicFields.") : [];
  const restricted = model ? filledIn(model, "restrictedFields.") : [];
  return (
    <Frame active="settings" who={who}>
      <TopBar path={[{ label: t.models, href: "/settings/models" }, { label: type.code }]}>
        {manage && model && (
          <ButtonLink
            icon={yours ? "edit" : "plus"}
            href={yours ? `/models/${type.id}/edit` : `/models/new?from=${type.id}`}
          >
            {yours ? t.change : t.copy}
          </ButtonLink>
        )}
      </TopBar>
      <Head title={`${type.maker} ${type.code}`} lead={t.lead(type.inUse)}>
        {!yours && <p className="a-note s-aside">{type.whose === "SHARED" ? t.shared : t.other}</p>}
      </Head>
      {!model ? (
        <Columns main={0}>
          <Panel>
            <Empty
              title={t.noFacts}
              level={2}
              actions={
                manage &&
                yours && (
                  <ButtonLink kind="main" href={`/models/${type.id}/edit`}>
                    {t.enter}
                  </ButtonLink>
                )
              }
            >
              {t.noFactsWhat}
            </Empty>
          </Panel>
          <Documents {...data} />
        </Columns>
      ) : (
        <Columns main={1.8}>
          <div className="a-stack">
            <Panel title={t.says} right={<Source basis="DECLARED" />}>
              <Values model={model} fields={filledIn(model, "")} label={t.says} now={now} />
            </Panel>
            {open.length > 0 && (
              <Panel title={t.open}>
                <p className="a-note s-under-title">{t.openWhat}</p>
                <Values model={model} fields={open} label={t.open} now={now} />
              </Panel>
            )}
            {restricted.length > 0 && (
              <Panel title={t.restricted}>
                <p className="a-note s-under-title">{t.restrictedWhat}</p>
                <Values model={model} fields={restricted} label={t.restricted} now={now} />
              </Panel>
            )}
            <Documents {...data} />
          </div>
          <aside>
            <Ready model={model} />
            {!!model.changes?.length && <Changes model={model} now={now} />}
          </aside>
        </Columns>
      )}
    </Frame>
  );
}

function Values({
  model,
  fields,
  label,
  now,
}: {
  model: BatteryModel;
  fields: string[];
  label: string;
  now: string;
}) {
  return (
    <Table
      label={label}
      columns={[
        { label: t.head.field, width: "22%" },
        { label: t.head.value, width: "25%" },
        { label: t.head.words, extra: true },
        { label: t.head.source, width: "24%" },
      ]}
    >
      {fields.map((field) => {
        const source = model.sources.find((s) => s.field === field);
        return (
          <tr key={field}>
            <th scope="row">{nameOf(field)}</th>
            <td className="a-number">
              <strong className="a-strong">{said(model, field)}</strong>
            </td>
            <td className="a-extra a-soft">{source && `“${source.statedAs}”`}</td>
            <td>
              {source ? (
                <>
                  {source.url ? (
                    <a href={source.url} rel="noreferrer" target="_blank">
                      {source.document}
                    </a>
                  ) : (
                    source.document
                  )}
                  <span className="a-note s-block">{t.read(longDay(`${source.readOn}T12:00:00Z`, now))}</span>
                </>
              ) : (
                <span className="a-weak a-tone">{t.missing}</span>
              )}
            </td>
          </tr>
        );
      })}
    </Table>
  );
}

/** Declarations, manuals and reports, each with who may open it. */
function Documents({ who, now, may, type, documents, addDocument, removeDocument }: ModelData) {
  const manage = may.includes("SETUP") && type.whose === "YOURS";
  if (!manage && !documents.length) return null;
  return (
    <Panel title={t.documents}>
      <p className="a-note s-under-title">{documents.length ? t.documentsWhat : t.noDocuments}</p>
      {documents.length > 0 && (
        <ul className="s-documents">
          {documents.map((document) => {
            const { file, kind, access, addedAt, person } = document;
            return (
              <li key={file.id}>
                <Icon name="file" size={24} />
                <div>
                  <p className="a-strong">{t.kinds[kind]}</p>
                  <p className="a-note">
                    {file.state === "BLOCKED" ? (
                      text.files.blocked(file.name)
                    ) : (
                      <a href={fileAddress(file.id)}>{file.name}</a>
                    )}
                    {file.state === "WAITING" && <> {text.files.waits(file.name)}</>}
                  </p>
                </div>
                <p className="a-note">
                  <span className="s-block">{t.opens[access]}</span>
                  {t.addedBy(longDay(addedAt, now), person?.name)}
                </p>
                {manage && <RemoveDocument document={document} remove={removeDocument} />}
              </li>
            );
          })}
        </ul>
      )}
      {manage && <AddDocument organisationId={who.organisationId} add={addDocument} />}
    </Panel>
  );
}

/** How many of the fields that an EU passport needs are filled, and what comes next. */
function Ready({ model }: { model: BatteryModel }) {
  const eu = model.euFields;
  const filled = eu.reduce((n, f) => n + f.filled, 0);
  const total = eu.reduce((n, f) => n + f.total, 0);
  const missing = eu.flatMap((f) => f.missing);
  return (
    <Panel title={t.ready}>
      <p className="a-soft" style={{ marginBottom: "18px" }}>
        {!eu.length ? t.notNeeded : filled === total ? t.readyYes : t.readyNo(filled, total)}
      </p>
      <ul className="a-lines">
        {eu.map((f) => (
          <li key={f.access}>
            <p className="a-line a-strong" style={{ justifyContent: "space-between" }}>
              <span>{t.who[f.access]}</span>
              <span className="a-number">{t.of(f.filled, f.total)}</span>
            </p>
            <p style={{ marginBlock: "10px 8px" }}>
              <Slots large done={f.filled} of={f.total} label={t.of(f.filled, f.total)} />
            </p>
            {f.missing.length > 0 && (
              <p className="a-note">
                {t.next(
                  f.missing
                    .slice(0, 3)
                    .map((name) => t.euFields[name].toLowerCase())
                    .join(", "),
                )}
              </p>
            )}
          </li>
        ))}
        {eu.length > 0 && model.euBatteryClass === "UNKNOWN" && (
          <Line icon="ask" title={t.classOpen}>
            {t.classOpenWhat}
          </Line>
        )}
      </ul>
      {missing.length > 3 && (
        <details className="s-details">
          <summary>{t.allMissing(missing.length)}</summary>
          <ul>
            {missing.map((name) => (
              <li key={name}>{t.euFields[name]}</li>
            ))}
          </ul>
        </details>
      )}
    </Panel>
  );
}

/** What the model said before. */
function Changes({ model, now }: { model: BatteryModel; now: string }) {
  return (
    <Panel title={t.changes}>
      <ol className="a-steps">
        {model.changes!.map((change) => (
          <li key={change.at}>
            <strong>{t.changedBy(longDay(change.at, now), change.person?.name)}</strong>
            {change.fields.map(({ field, how, was }) => (
              <span key={field} className="a-note s-block">
                {field === "sources" ? t.sources : t.was(nameOf(field), how, before(field, was))}
              </span>
            ))}
          </li>
        ))}
      </ol>
      <p className="a-note" style={{ marginTop: "16px" }}>
        {t.recalculated}
      </p>
    </Panel>
  );
}
/** An old value with its unit, as far as it fits in one word. */
function before(field: string, was: string | null) {
  if (was == null) return null;
  if (field === "chemistry") return t.chemistry[was as keyof typeof t.chemistry] ?? was;
  if (field === "euBatteryClass") return t.classes[was as keyof typeof t.classes] ?? was;
  const unit = t.fields[field]?.[1];
  return unit ? `${was} ${unit}` : was;
}
