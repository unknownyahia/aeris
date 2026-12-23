"use client";
import type { ReactNode } from "react";
import { StillThereDialog, type Asking } from "@/ui/still-there";

const nothing = () => {};
/** The question over a screen that somebody is working on. */
export function StillTherePreview({ asking, children }: { asking: Asking; children: ReactNode }) {
  return (
    <>
      {children}
      <StillThereDialog asking={asking} until="14:32" onStay={nothing} onAgain={nothing} onLater={nothing} />
    </>
  );
}
