import type { Result } from "@/api/result";
import type { StoredFile } from "@/api/types";

export type Way = { answer: Promise<Result<StoredFile> | "lost">; stop: () => void };
/** Sends one file as it is. An old-fashioned request, because only that one says how far it is. */
export function sendFile(organisation: string, file: File, on: (share: number) => void = () => {}): Way {
  const request = new XMLHttpRequest();
  const answer = new Promise<Result<StoredFile> | "lost">((resolve) => {
    request.upload.onprogress = (e) => on(e.lengthComputable ? e.loaded / e.total : 0);
    request.onerror = request.onabort = request.ontimeout = () => resolve("lost");
    request.onload = () => {
      const said = request.response as (StoredFile & { code?: undefined }) | { code: never } | null;
      if (request.status === 201 && said && !said.code) resolve({ ok: true, value: said as StoredFile });
      else resolve({ ok: false, code: said?.code ?? "UNEXPECTED" });
    };
    request.open("POST", "/files");
    request.timeout = 150_000;
    request.responseType = "json";
    request.setRequestHeader("X-Organisation", organisation);
    request.setRequestHeader("X-File-Name", encodeURIComponent(file.name));
    request.setRequestHeader("Content-Type", "application/octet-stream");
    request.send(file);
  });
  return { answer, stop: () => request.abort() };
}
