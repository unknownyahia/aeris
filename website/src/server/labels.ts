import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { aeris } from "@/api/client";
import type { PublicPassport } from "@/api/types";
import type { PublicPassportData } from "@/screens/PublicPassportScreen";
import { reason } from "./answers";
import { apiFor, personOrNobody } from "./here";
import { log } from "./log";
import { needSetting } from "./settings";

/** What a code on a sticker looks like. People and phones may write it in small letters. */
export const isLabel = (text: string) => /^[0-9A-HJKMNP-TV-Z]{26}$/i.test(text);

/** At the battery there is a phone in the hand, and at the desk a computer. Whoever hides it gets the large page. */
export const isPhone = (from: Pick<Headers, "get">) =>
  from.get("sec-ch-ua-mobile") === "?1" || /\bMobi/.test(from.get("user-agent") ?? "");

type Found = Pick<PublicPassportData, "passport" | "you" | "trouble">;

/**
 * Somebody scanned a label. Whoever may see this part goes to its page at once. Everybody else gets what the maker says,
 * and whoever is signed in also learns how to get more.
 */
export async function scanned(text: string): Promise<Found> {
  if (!isLabel(text)) return { passport: null };
  const token = text.toUpperCase();
  const at = { params: { path: { token } } };
  // Without the session database, a stranger still reads the page.
  const someone = await personOrNobody().catch(() => null);
  let you: Found["you"];
  if (someone?.me.organisation) {
    const { me, session } = someone;
    const mine = me.organisation!;
    const api = await apiFor(session, mine.id);
    const { data: part } = await api.GET("/labels/{token}", at).catch(() => ({ data: undefined }));
    if (part) redirect(isPhone(await headers()) ? `/scan/${part.id}` : `/parts/${part.id}`);
    const others = me.memberships.map((m) => m.organisation).filter((o) => o.id !== mine.id);
    const there = await Promise.all(
      others.map(async ({ id }) => (await (await apiFor(session, id)).GET("/labels/{token}", at)).data),
    ).catch(() => []);
    const elsewhere = others.find((_, i) => there[i]);
    const partners = elsewhere ? null : await api.GET("/partners").catch(() => null);
    you = { organisation: mine.name, elsewhere, partnerCode: partners?.data?.yourCode };
  }
  const requestId = (await headers()).get("x-request-id") ?? undefined;
  try {
    const { data, response } = await aeris(needSetting("BACKEND_BASE_URL"), { requestId }).GET(
      "/public/passports/{token}",
      at,
    );
    if (!response.ok && response.status !== 404) throw new Error(`The backend answered ${response.status}`);
    return { passport: (data as PublicPassport | undefined) ?? null, you };
  } catch (problem) {
    log.error("The page behind a label could not be shown", { requestId, reason: reason(problem) });
    return { passport: null, trouble: true };
  }
}
