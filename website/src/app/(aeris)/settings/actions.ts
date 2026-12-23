"use server";
import { redirect } from "next/navigation";
import type { Result } from "@/api/result";
import type { Fleet, Invitation, Member, Organisation, Protocol, Role, Source } from "@/api/types";
import type { DeviceChange, NewDevice } from "@/screens/DevicesScreen";
import { sessions } from "@/server/all-sessions";
import { act, openOrganisation, person } from "@/server/here";

// The first word is always the organisation of the page that shows the form. The backend decides everything.
export async function invite(
  organisation: string,
  key: string,
  email: string,
  role: Role,
): Promise<Result<Invitation>> {
  return act(organisation, (api) =>
    api.POST("/invitations", { params: { header: { "Idempotency-Key": key } }, body: { email, role } }),
  );
}
export async function withdraw(
  organisation: string,
  _key: string,
  invitationId: string,
): Promise<Result<undefined>> {
  return act(organisation, (api) =>
    api.DELETE("/invitations/{invitationId}", { params: { path: { invitationId } } }),
  );
}
export async function changeMember(
  organisation: string,
  memberId: string,
  _key: string,
  role: Role,
  fleets: string[],
): Promise<Result<Member>> {
  return act(organisation, (api) =>
    api.PATCH("/members/{memberId}", { params: { path: { memberId } }, body: { role, fleets } }),
  );
}
export async function endMembership(organisation: string, memberId: string): Promise<Result<undefined>> {
  return act(organisation, (api) => api.DELETE("/members/{memberId}", { params: { path: { memberId } } }));
}
export async function addFleet(
  organisation: string,
  key: string,
  code: string,
  name: string,
): Promise<Result<Fleet>> {
  return act(organisation, (api) =>
    api.POST("/fleets", { params: { header: { "Idempotency-Key": key } }, body: { code, name } }),
  );
}
export async function renameFleet(
  organisation: string,
  _key: string,
  fleetId: string,
  name: string,
): Promise<Result<Fleet>> {
  return act(organisation, (api) =>
    api.PATCH("/fleets/{fleetId}", { params: { path: { fleetId } }, body: { name } }),
  );
}
export async function renameOrganisation(
  organisation: string,
  _key: string,
  name: string,
): Promise<Result<Organisation>> {
  return act(organisation, (api) => api.PATCH("/organisation", { body: { name } }));
}
export async function addSource(
  organisation: string,
  key: string,
  source: NewDevice,
): Promise<Result<Source>> {
  return act(organisation, (api) =>
    api.POST("/sources", { params: { header: { "Idempotency-Key": key } }, body: source }),
  );
}
export async function changeSource(
  organisation: string,
  _key: string,
  sourceId: string,
  change: DeviceChange,
): Promise<Result<Source>> {
  return act(organisation, (api) =>
    api.PATCH("/sources/{sourceId}", { params: { path: { sourceId } }, body: change }),
  );
}
export async function activateProtocol(
  organisation: string,
  _key: string,
  protocolId: string,
  reviewedBy: string,
  reviewedOn: string,
): Promise<Result<Protocol>> {
  return act(organisation, (api) =>
    api.POST("/test-protocols/{protocolId}/activation", {
      params: { path: { protocolId } },
      body: { reviewedBy, reviewedOn },
    }),
  );
}
export async function endOtherSessions(): Promise<void> {
  await sessions().endOthers((await person()).session);
  redirect("/settings/account?news=ended");
}
export async function open(organisationId: string): Promise<void> {
  await openOrganisation(organisationId);
  redirect("/settings/organisation");
}
