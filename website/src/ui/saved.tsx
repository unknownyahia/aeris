"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { Done } from "./states";

/**
 * Takes the place of a form that was saved. A long form is suddenly a short page, so this comes into view by itself,
 * and it is read out.
 */
export function Saved({
  title,
  children,
  actions,
}: {
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.focus({ preventScroll: true });
    box.current?.scrollIntoView({ block: "center" });
  }, []);
  return (
    <div ref={box} tabIndex={-1} role="status" className="a-saved">
      <Done level={2} title={title}>
        {children}
      </Done>
      {actions && <div className="a-actions">{actions}</div>}
    </div>
  );
}
