import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { aeris, ApiError, need as fromApi, result } from "@/api/client";
import type { Result } from "@/api/result";
import type { MeInside } from "@/api/me";
import type { Me, Permission } from "@/api/types";
import { text } from "@/text";
import type { Who } from "@/ui";
import { backTo } from "./addresses";
import { sessions } from "./all-sessions";
import { reason } from "./answers";
import { cookie, cookieRules, languageFrom } from "./cookies";
import { log } from "./log";
import type { Session } from "./sessions";
import { needSetting } from "./settings";
import { tongue } from "./tongue";

/** The session of this request, or nothing. Looked up only once per request. */
export const currentSession = cache(async (): Promise<Session | null> => {
  const word = (await cookies()).get(cookie.session)?.value;
  return word ? sessions().open(word) : null;
});

type Api = ReturnType<typeof aeris>;
export async function apiFor(session: Session, organisation?: string, seconds?: number): Promise<Api> {
  const asked = await headers();
  return aeris(
    needSetting("BACKEND_BASE_URL"),
    {
      token: session.access,
      organisation,
      requestId: asked.get("x-request-id") ?? undefined,
      language: languageFrom(asked),
    },
    { seconds },
  );
}

type Person = { me: Me; session: Session };
/** The signed-in person, or nothing. The chosen organisation is only a wish: the backend checks it every time. */
export const personOrNobody = cache(async (): Promise<Person | null> => {
  const session = await currentSession();
  if (!session || !(await sessions().seen(session))) return null;
  const wish = (await cookies()).get(cookie.organisation)?.value;
  const ask = async (organisation?: string) => fromApi((await apiFor(session, organisation)).GET("/me"));
  try {
    const me = await ask();
    const chosen = me.memberships.find((m) => m.organisation.id === wish) ?? me.memberships[0];
    const same = !chosen || me.organisation?.id === chosen.organisation.id;
    return { session, me: same ? me : await ask(chosen.organisation.id) };
  } catch (problem) {
    if (problem instanceof ApiError && problem.status === 401) return null;
    throw problem;
  }
});

/** Somebody who is not signed in goes to the sign-in page and comes back to the same address afterwards. */
async function toSignIn(): Promise<never> {
  const path = backTo((await headers()).get("x-aeris-path"));
  redirect(path === "/" ? "/sign-in" : `/sign-in?return=${encodeURIComponent(path)}`);
}
export const person = async (): Promise<Person> => {
  await tongue();
  return (await personOrNobody()) ?? toSignIn();
};

export type Here = { api: Api; me: MeInside; who: Who; may: Permission[]; now: string };
/**
 * Everything a page inside AERIS needs: the API for this person and organisation, what the frame shows, and what the
 * person may do. A person without an organisation goes to /join.
 */
export const here = cache(async (): Promise<Here> => {
  const { me: found, session } = await person();
  const { organisation, role } = found;
  if (!organisation || !role) redirect("/join");
  const me: MeInside = { ...found, organisation, role };
  return {
    api: await apiFor(session, me.organisation.id),
    me,
    who: {
      person: me.name,
      personId: me.id,
      role: text.roles[me.role].name,
      organisation: me.organisation.name,
      organisationId: me.organisation.id,
      sample: me.organisation.demo,
      toDos: me.openWork,
    },
    may: me.permissions,
    now: new Date().toISOString(),
  };
});

/** For pages: the data, or the right page for the problem. */
export async function need<T>(answer: Parameters<typeof fromApi<T>>[0]): Promise<T> {
  try {
    return await fromApi(answer);
  } catch (problem) {
    const { status, code } =
      problem instanceof ApiError ? problem : { status: 0, code: "UNEXPECTED" as const };
    // An address with something strange behind its question mark leads nowhere, too. Nothing is broken because of it.
    if (status === 404 || (status === 400 && code !== "ORGANISATION_REQUIRED")) notFound();
    if (status === 401) return toSignIn();
    if (status === 429) throw new ApiError(status, code, code);
    // The error page shows this number, and it stands in the logs of the website and of the backend.
    const number = (await headers()).get("x-request-id") ?? undefined;
    log.error("A page could not be shown", { requestId: number, reason: reason(problem) });
    throw new ApiError(status, code, number);
  }
}

/** One part and one drone. A page and its title ask for the same one, and the backend is asked only once. */
export const partAt = cache(async (partId: string) => {
  const { api } = await here();
  return need(api.GET("/parts/{partId}", { params: { path: { partId } } }));
});
export const droneAt = cache(async (droneId: string) => {
  const { api } = await here();
  return need(api.GET("/drones/{droneId}", { params: { path: { droneId } } }));
});

/** For the few forms after which a lot happens, such as a file with ten thousand tests. */
export const patient = 100;

/**
 * For forms (Server Actions). It uses the organisation of the page that shows the form, and not the one that was
 * opened last: somebody may have two windows. It never sends the person to another page, so nothing that was typed
 * gets lost. Without a session, the form says so and stays as it is.
 */
export async function act<T>(
  organisation: string | null,
  work: (api: Api) => Parameters<typeof result<T>>[0],
  seconds?: number,
): Promise<Result<T>> {
  try {
    const session = await currentSession();
    if (!session || !(await sessions().seen(session))) return { ok: false, code: "SIGN_IN_REQUIRED" };
    return await result(work(await apiFor(session, organisation ?? undefined, seconds)));
  } catch (problem) {
    log.error("A form could not be saved", {
      requestId: (await headers()).get("x-request-id") ?? undefined,
      reason: reason(problem),
    });
    return { ok: false, code: "UNEXPECTED" };
  }
}

/** From now on the pages show this organisation. It is only a wish: the backend checks every request. */
export async function openOrganisation(id: string): Promise<void> {
  if (/^[0-9a-f-]{36}$/i.test(id)) (await cookies()).set(cookie.organisation, id, cookieRules);
}
