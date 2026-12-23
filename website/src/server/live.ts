import type { FlightOrder, LegNews, Problem } from "@/api/types";
import { sessions } from "./all-sessions";
import { answer, reason } from "./answers";
import { act, currentSession } from "./here";
import { log } from "./log";
import { refused } from "./refused";
import { isId, statusOf } from "./send";
import { needSetting } from "./settings";

/**
 * Passes on what the backend tells about a drone, as long as the browser listens. The organisation is that of the page
 * that shows the drone: somebody may have two windows. The backend ends the line after two minutes, and the browser asks
 * again, so whoever has signed out in between hears nothing more.
 */
export async function follow(request: Request, drone: string): Promise<Response> {
  const organisation = new URL(request.url).searchParams.get("organisation");
  if (!isId(drone) || !isId(organisation)) return refused(request, { status: 404, code: "NOT_FOUND" });
  const requestId = request.headers.get("x-request-id") ?? "";
  try {
    const session = await currentSession();
    if (!session || !(await sessions().seen(session)))
      return refused(request, { status: 401, code: "SIGN_IN_REQUIRED" });
    const line = await fetch(
      `${needSetting("BACKEND_BASE_URL").replace(/\/$/, "")}/api/v3/drones/${drone}/live`,
      {
        headers: {
          Accept: "text/event-stream",
          Authorization: `Bearer ${session.access}`,
          "X-Organisation": organisation,
          "X-Request-Id": requestId,
        },
        cache: "no-store",
        redirect: "error",
        signal: request.signal,
      },
    );
    if (!line.ok) {
      const { code } = (await line.json().catch(() => ({}))) as Partial<Problem>;
      return refused(request, { status: line.status, code: code ?? "UNEXPECTED" });
    }
    return new Response(line.body, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        // Nothing in between may collect the pieces and send them on together.
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (problem) {
    if (!request.signal.aborted)
      log.error("Nobody can listen to a drone", { requestId, reason: reason(problem) });
    return refused(request, { status: 502, code: "UNEXPECTED" });
  }
}

/** One order for a simulated drone. While a stick moves, about ten of them come in a second. */
export async function fly(request: Request, drone: string): Promise<Response> {
  const sent = (await request.json().catch(() => null)) as ({ organisation?: unknown } & FlightOrder) | null;
  const { organisation, ...order } = sent ?? {};
  if (!isId(drone) || !isId(organisation)) return answer({ ok: false, code: "BAD_REQUEST" }, 422);
  const result = await act<LegNews>(organisation, (api) =>
    api.POST("/drones/{droneId}/flight/orders", {
      params: { path: { droneId: drone } },
      body: order as FlightOrder,
    }),
  );
  return answer(result, statusOf(result));
}
