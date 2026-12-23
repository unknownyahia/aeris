"use server";
import type { Result } from "@/api/result";
import type { Organisation, OrganisationShort } from "@/api/types";
import { act, openOrganisation } from "@/server/here";

export async function create(
  key: string,
  name: string,
  kind: Organisation["kind"],
  country: string,
): Promise<Result<Organisation>> {
  const answer = await act(null, (api) =>
    api.POST("/organisations", {
      params: { header: { "Idempotency-Key": key } },
      body: { name, kind, country },
    }),
  );
  if (answer.ok) await openOrganisation(answer.value.id);
  return answer;
}
export async function accept(secret: string): Promise<Result<OrganisationShort>> {
  const answer = await act(null, (api) => api.POST("/invitations/accept", { body: { secret } }));
  if (answer.ok) await openOrganisation(answer.value.id);
  return answer;
}
