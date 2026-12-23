import type { PartSummary } from "@/api/types";

/**
 * Why somebody scans: to open a battery, or in the middle of a swap. The address of the page says it, so the way back and
 * a reload work: `?in=<battery>` looks for the one that comes out, `?drone=<drone>&slot=<place>` for the one that goes in.
 */
export type Purpose = { in?: string; drone?: string; slot?: string };

const isId = (text: unknown): text is string =>
  typeof text === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(text);
const isPlace = (text: unknown): text is string =>
  typeof text === "string" && /^[A-Z0-9._-]{1,64}$/.test(text);

/** What an address says. Anything else than the two swaps is nothing. */
export function purposeOf(asked: Record<string, string | string[] | undefined>): Purpose {
  if (isId(asked.drone) && isPlace(asked.slot)) return { drone: asked.drone, slot: asked.slot };
  return isId(asked.in) ? { in: asked.in } : {};
}
export const goingOut = (purpose: Purpose) => !!purpose.in;
/** "/scan" or "/scan/type" for the same purpose. */
export const addressFor = (path: string, purpose: Purpose) => {
  const query = new URLSearchParams(
    Object.entries(purpose).filter(([, value]) => value) as [string, string][],
  );
  return query.size ? `${path}?${query}` : path;
};
/** Where the way ends when somebody closes the camera. */
export const closeOf = ({ in: part, drone, slot }: Purpose) =>
  drone ? `/drones/${drone}/swap?slot=${slot}` : part ? `/parts/${part}/swap` : "/";

/** Where it goes on with this battery. Nothing when the battery that comes out is in no drone. */
export function nextOf(part: Pick<PartSummary, "id" | "where">, purpose: Purpose): string | null {
  if (purpose.drone) return `/drones/${purpose.drone}/swap?slot=${purpose.slot}&in=${part.id}`;
  if (!purpose.in) return `/scan/${part.id}`;
  const { drone } = part.where;
  return drone ? `/drones/${drone.id}/swap?slot=${drone.slot}&in=${purpose.in}` : null;
}

/** The 26 letters of a label in what a camera has read, or nothing when it is the code of something else. */
export const labelIn = (read: string) =>
  /(?:^|\/P\/)([0-9A-HJKMNP-TV-Z]{26})\/?$/i.exec(read.trim())?.[1].toUpperCase() ?? null;
