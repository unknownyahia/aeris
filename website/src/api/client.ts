import createClient from "openapi-fetch";
import type { Mistake, Result } from "./result";
import type { paths } from "./schema";
import type { Problem } from "./types";

export type Caller = {
  /** The access token of the signed-in person. It never leaves the website's server. */
  token?: string;
  /** The organisation the person has chosen. */
  organisation?: string;
  /** The number of the page request. It stands in both logs and in every error, so support finds the place. */
  requestId?: string;
  /** The few sentences that the backend writes itself, such as those of the history, come in this language. */
  language?: string;
};

/**
 * The API of the backend with types for every address, for example:
 *
 *     const api = aeris(baseUrl, caller);
 *     const part = await need(api.GET("/parts/{partId}", { params: { path: { partId } } }));
 *
 * Only for code that runs on the server.
 */
export function aeris(
  baseUrl: string,
  caller: Caller,
  options: { fetch?: typeof fetch; seconds?: number } = {},
) {
  const call = options.fetch ?? fetch;
  return createClient<paths>({
    baseUrl: `${baseUrl.replace(/\/$/, "")}/api/v3`,
    // A list stands in one word, "kind=A,B". The backend refuses the same word twice.
    querySerializer: { array: { style: "form", explode: false } },
    headers: {
      ...(caller.token ? { Authorization: `Bearer ${caller.token}` } : {}),
      ...(caller.organisation ? { "X-Organisation": caller.organisation } : {}),
      ...(caller.requestId ? { "X-Request-Id": caller.requestId } : {}),
      ...(caller.language ? { "Accept-Language": caller.language } : {}),
    },
    /*
     * The body goes out in one piece. As a stream it would not say how long it is, and the backend refuses such a
     * request. Next.js turns every request that is handed over whole into a stream.
     */
    fetch: async (request) =>
      call(request.url, {
        method: request.method,
        headers: request.headers,
        ...(request.body ? { body: await request.arrayBuffer() } : {}),
        cache: "no-store",
        redirect: "error",
        // A backend that does not answer must not hold a page forever.
        signal: AbortSignal.timeout((options.seconds ?? 15) * 1000),
      }),
  });
}

/** The version of a drone or part, as If-Match wants it. */
export const version = (n: number) => `"${n}"`;

/** An answer that is not what a page needs. `requestId` helps support to find it. */
export class ApiError extends Error {
  /**
   * Next.js hides messages from the browser and passes on only this. The error page shows it as the number. Whoever asked
   * too much in a minute needs no number, only a moment.
   */
  readonly digest?: string;
  constructor(
    readonly status: number,
    readonly code: Problem["code"],
    readonly requestId?: string,
  ) {
    super(`${status} ${code}`);
    this.digest = status === 429 ? code : requestId;
  }
}
type Answer<T> = Promise<{ data?: T; error?: unknown; response: Response }>;
const problem = (error: unknown, status: number): Pick<Problem, "code" | "field" | "requestId"> => {
  const p = error as Partial<Problem> | undefined;
  return {
    code: p?.code ?? (status === 401 ? "SIGN_IN_REQUIRED" : "UNEXPECTED"),
    field: p?.field,
    requestId: p?.requestId ?? "",
  };
};
/** For pages: the data, or an ApiError. */
export async function need<T>(answer: Answer<T>): Promise<T> {
  const { data, error, response } = await answer;
  if (response.ok) return data as T;
  const p = problem(error, response.status);
  throw new ApiError(response.status, p.code, p.requestId);
}
/** Answers about what somebody sent, and not about how. */
const aboutContent = [409, 413, 422];
/** For forms: the saved thing, or a reason in words that people understand (text.errors). Never throws. */
export async function result<T>(answer: Answer<T>): Promise<Result<T>> {
  try {
    const { data, error, response } = await answer;
    if (response.ok) return { ok: true, value: data as T };
    const { code, field } = problem(error, response.status);
    const { problems = [], detail } = (error ?? {}) as Partial<Problem>;
    // One mistake stands in the answer itself, several in its list. A sentence about a broken request helps nobody.
    const mistakes = [
      ...problems,
      ...(!problems.length && detail && aboutContent.includes(response.status)
        ? [{ field, code, detail }]
        : []),
    ] as Mistake[];
    return { ok: false, code, ...(field ? { field } : {}), ...(mistakes.length ? { mistakes } : {}) };
  } catch {
    return { ok: false, code: "UNEXPECTED" };
  }
}
