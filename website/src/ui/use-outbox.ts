"use client";
import { useSyncExternalStore } from "react";
import { nothingWaits, outbox } from "./outbox";

/** What waits in this browser. The server knows nothing about it. */
export const useOutbox = () =>
  useSyncExternalStore(
    (tell) => outbox().watch(tell),
    () => outbox().state,
    () => nothingWaits,
  );
