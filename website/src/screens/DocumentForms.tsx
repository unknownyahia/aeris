"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { ModelDocument } from "@/api/types";
import { text } from "@/text";
import { Button, Dialog, FileField, Icon, Message, SelectField, useFiles, useSave, type Save } from "@/ui";

const t = text.model;
type Kind = ModelDocument["kind"];
const kinds = Object.keys(t.kinds) as Kind[];
/** Who will be able to open it. The backend decides the same way. */
const opens: Record<Kind, ModelDocument["access"]> = {
  DECLARATION_OF_CONFORMITY: "PUBLIC",
  DUE_DILIGENCE: "PUBLIC",
  WASTE_INFORMATION: "PUBLIC",
  DISMANTLING: "LEGITIMATE_INTEREST",
  SAFETY: "LEGITIMATE_INTEREST",
  SPARE_PARTS: "LEGITIMATE_INTEREST",
  TEST_REPORT: "AUTHORITY",
  OTHER: "LEGITIMATE_INTEREST",
};

export type DocumentActions = {
  organisationId: string;
  /** POST /part-types/{typeId}/documents, once per file */
  add: Save<[files: string[], kind: Kind], undefined>;
  /** DELETE /part-types/{typeId}/documents/{fileId} */
  remove: Save<[file: string], undefined>;
};

export function AddDocument({ organisationId, add }: Pick<DocumentActions, "organisationId" | "add">) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>(kinds[0]);
  const files = useFiles(organisationId);
  const [waits, setWaits] = useState(false);
  const { send, busy, trouble, setTrouble } = useSave(add);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!files.list.length) return setTrouble({ says: t.documentMissing });
    setWaits(true);
    const ids = await files.ready();
    setWaits(false);
    if (!ids) return setTrouble({ says: text.files.notReady });
    if (!(await send(ids, kind))) return;
    files.clear();
    setOpen(false);
    router.refresh();
  }

  if (!open)
    return (
      <Button icon="plus" onClick={() => setOpen(true)}>
        {t.addDocument}
      </Button>
    );
  return (
    <form className="s-form s-inside" onSubmit={submit} noValidate>
      <SelectField
        id="document-kind"
        label={t.documentKind}
        hint={t.opens[opens[kind]]}
        value={kind}
        onChange={(e) => setKind(e.target.value as Kind)}
        options={kinds.map((value) => ({ value, label: t.kinds[value] }))}
      />
      <FileField id="document-file" files={files} label={t.documentFile} />
      {trouble && <Message tone="weak" title={trouble.says} />}
      <div className="a-actions">
        <Button type="submit" kind="main" busy={busy || waits}>
          {t.addDocument}
        </Button>
        <Button kind="quiet" onClick={() => setOpen(false)}>
          {text.actions.cancel}
        </Button>
      </div>
    </form>
  );
}

export function RemoveDocument({
  document: { file },
  remove,
}: Pick<DocumentActions, "remove"> & { document: ModelDocument }) {
  const router = useRouter();
  const [ask, setAsk] = useState(false);
  const { send, busy, trouble } = useSave(remove);
  return (
    <>
      <button
        type="button"
        className="a-file-off"
        aria-label={t.removeDocument(file.name)}
        onClick={() => setAsk(true)}
      >
        <Icon name="close" size={20} />
      </button>
      <Dialog
        open={ask}
        title={t.removeDocument(file.name)}
        onClose={() => setAsk(false)}
        actions={
          <>
            <Button
              kind="main"
              busy={busy}
              onClick={async () => {
                if (!(await send(file.id))) return;
                setAsk(false);
                router.refresh();
              }}
            >
              {text.actions.remove}
            </Button>
            <Button onClick={() => setAsk(false)}>{text.actions.cancel}</Button>
          </>
        }
      >
        <p>{t.removeAsk}</p>
        {trouble && <Message tone="weak" title={trouble.says} />}
      </Dialog>
    </>
  );
}
