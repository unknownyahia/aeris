import type { ErrorCode } from "./types";

/** One thing that is wrong. `detail` is one or two plain sentences of the backend, with the values it is about. */
export type Mistake = { field?: string; code: ErrorCode; detail: string };
/** What a form gets back: the saved thing, or a reason that people can read (text.errors). */
export type Result<T> =
  { ok: true; value: T } | { ok: false; code: ErrorCode; field?: string; mistakes?: Mistake[] };
