"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";

/**
 * Uses the dialog of the browser: Escape closes it, and the focus goes back to where it was. A `locked` one stays and
 * hides the page behind it, because nobody is signed in any more.
 */
export function Dialog({
  open,
  title,
  onClose,
  locked,
  children,
  actions,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  locked?: boolean;
  children: ReactNode;
  actions: ReactNode;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const name = useId();
  useEffect(() => {
    if (open && !box.current?.open) box.current?.showModal();
    if (!open && box.current?.open) box.current.close();
  }, [open]);
  return (
    <dialog
      ref={box}
      className={locked ? "a-dialog a-dialog-locked" : "a-dialog"}
      aria-labelledby={name}
      onCancel={(event) => locked && event.preventDefault()}
      onClose={() => (locked && open ? box.current?.showModal() : onClose())}
    >
      <h2 id={name} className="a-heading">
        {title}
      </h2>
      <div style={{ marginBlock: "var(--space-3) var(--space-5)" }}>{children}</div>
      <div className="a-actions">{actions}</div>
    </dialog>
  );
}
