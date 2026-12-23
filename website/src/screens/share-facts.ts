import type { AccessGrant, NewGrant, Transfer } from "@/api/types";
import { text } from "@/text";
import { fromDayAndTime, longDay } from "@/ui/format";

// Small, tested rules about sharing. The backend checks everything again.

export type Way = "look" | "test" | "hand" | "sell";

/** It still counts at this moment. */
export const isOpen = (grant: Pick<AccessGrant, "withdrawnAt" | "until">, now: string) =>
  !grant.withdrawnAt && grant.until > now;

const plusDays = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
/** A month is enough for most things. A year is the longest. */
export const days = (today: string) => ({
  first: plusDays(today, 1),
  usual: plusDays(today, 30),
  last: plusDays(today, 365),
});
export const rightDay = (day: string, today: string) =>
  /^\d{4}-\d\d-\d\d$/.test(day) && day >= days(today).first && day <= days(today).last;

/** The permission ends with the last minute of the day that people choose. */
export const grant = (partId: string, partner: string, way: Way, day: string, purpose: string): NewGrant => ({
  toOrganisationId: partner,
  partId,
  canAddEvidence: way === "test",
  canChangeParts: false,
  purpose: purpose.trim(),
  until: fromDayAndTime(`${day}T23:59`),
});
export const transfer = (partner: string, way: Way, reason: string): Transfer => ({
  ...(way === "sell" ? { newOwnerId: partner } : { newHolderId: partner }),
  reason: reason.trim(),
});

/** "may look and add tests, until 22 January" */
export const mayDo = (grant: AccessGrant) =>
  grant.canChangeParts ? text.shared.drones : grant.canAddEvidence ? text.shareIt.adds : text.shareIt.looks;
export const untilWhen = (grant: AccessGrant, now: string) =>
  isOpen(grant, now)
    ? text.shareIt.till(mayDo(grant), longDay(grant.until, now))
    : text.shared.ended(longDay(grant.withdrawnAt ?? grant.until, now));
