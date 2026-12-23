"use client";
import { useCallback, useState, type ReactNode } from "react";
import { SearchDialog } from "@/screens/Search";
import type { Found } from "@/server/find";

/** The search with an answer that is always the same. */
export function SearchPreview({
  begin,
  found,
  children,
}: {
  begin: string;
  found: Found;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  const find = useCallback(async () => found, [found]);
  return (
    <>
      {children}
      {open && <SearchDialog organisation="" {...{ begin, find }} onClose={() => setOpen(false)} />}
    </>
  );
}
