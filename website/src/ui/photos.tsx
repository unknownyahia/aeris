"use client";
import { useEffect, useRef, useState } from "react";
import type { StoredFile } from "@/api/types";
import { text } from "@/text";
import { fileAddress } from "./file-address";
import { Icon } from "./icons";

const t = text.files;

/** Small pictures in a row. A press opens the large one, and from there the next one is one press away. */
export function Photos({ photos, about }: { photos: StoredFile[]; about: string }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!photos.length) return null;
  return (
    <>
      <ul className="a-photos">
        {photos.map((photo, i) => (
          <li key={photo.id}>
            <a
              href={fileAddress(photo.id)}
              aria-label={t.photo(i + 1, photos.length, about)}
              onClick={(e) => {
                if (e.ctrlKey || e.metaKey || e.shiftKey) return; // a new window, as usual
                e.preventDefault();
                setOpen(i);
              }}
            >
              <Small photo={photo} />
            </a>
          </li>
        ))}
      </ul>
      {open != null && <Viewer {...{ photos, about, at: open }} go={setOpen} close={() => setOpen(null)} />}
    </>
  );
}

function Small({ photo }: { photo: StoredFile }) {
  const [gone, setGone] = useState(false);
  if (gone || photo.state !== "CLEAN") return <Icon name="clock" size={22} />;
  // The backend asks for every picture whether this person may see it, so nothing may keep a copy in between.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={fileAddress(photo.id, true)} alt="" loading="lazy" onError={() => setGone(true)} />;
}

function Viewer({
  photos,
  about,
  at,
  go,
  close,
}: {
  photos: StoredFile[];
  about: string;
  at: number;
  go: (at: number) => void;
  close: () => void;
}) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    box.current?.showModal();
    box.current?.querySelector("button")?.focus();
  }, []);
  const photo = photos[at];
  const several = photos.length > 1;
  const move = (step: number) => go((at + step + photos.length) % photos.length);
  return (
    <dialog
      ref={box}
      className="a-viewer"
      aria-label={t.photo(at + 1, photos.length, about)}
      onClose={close}
      onClick={(e) => e.target === e.currentTarget && close()}
      onKeyDown={(e) => {
        if (several && e.key === "ArrowRight") move(1);
        if (several && e.key === "ArrowLeft") move(-1);
      }}
    >
      <header>
        <p>
          <strong>{about}</strong>
          {several && <span className="a-number">{t.of(at + 1, photos.length)}</span>}
        </p>
        <a className="a-link" href={fileAddress(photo.id)} download={photo.name}>
          {t.save}
        </a>
        <button type="button" aria-label={t.close} onClick={close}>
          <Icon name="close" size={24} />
        </button>
      </header>
      {photo.state === "CLEAN" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={photo.id} src={fileAddress(photo.id)} alt={t.photo(at + 1, photos.length, about)} />
      ) : (
        <p className="a-lead">{text.errors.FILE_NOT_CHECKED_YET}</p>
      )}
      {several && (
        <>
          <button type="button" className="a-viewer-back" aria-label={t.before} onClick={() => move(-1)}>
            <Icon name="back" size={28} />
          </button>
          <button type="button" className="a-viewer-next" aria-label={t.after} onClick={() => move(1)}>
            <Icon name="next" size={28} />
          </button>
        </>
      )}
    </dialog>
  );
}
