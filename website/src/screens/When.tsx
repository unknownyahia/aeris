"use client";
import { useState } from "react";
import { text } from "@/text";
import { Button, Field } from "@/ui";
import { dayAndTime } from "@/ui/format";

const t = text.test;

/** The time of a test: "Just now", until somebody says otherwise. Empty means now. */
export function When({
  value,
  onChange,
  open,
  hint,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  /** Shows the field at once, for a test whose time is known. */
  open?: string;
  hint?: string;
  error?: string;
}) {
  const [latest, setLatest] = useState(open ? dayAndTime(open) : null);
  return latest ? (
    <Field
      id="when"
      type="datetime-local"
      label={t.when}
      max={latest}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      hint={hint}
      error={error}
    />
  ) : (
    <div className="s-source">
      <p>
        <span className="a-note">{t.when}</span>
        <strong>{t.today}</strong>
      </p>
      <Button onClick={() => setLatest(dayAndTime(new Date().toISOString()))}>{text.actions.change}</Button>
    </div>
  );
}
