"use client";
import { useState } from "react";
import { text } from "@/text";
import { Button } from "./controls";

/** Puts a text into the clipboard. The text itself also stands on the page, for browsers that do not allow this. */
export function CopyButton({ value, children }: { value: string; children: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      icon={done ? "check" : undefined}
      onClick={() => {
        navigator.clipboard?.writeText(value).then(
          () => setDone(true),
          () => setDone(false),
        );
      }}
    >
      {done ? text.actions.copied : children}
    </Button>
  );
}
