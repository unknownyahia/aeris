"use server";
import type { Result } from "@/api/result";
import type { OrganisationShort, Partners } from "@/api/types";
import { act } from "@/server/here";

// The first word is always the organisation of the page that shows the form. The backend decides everything.
export async function findPartner(
  organisation: string,
  _key: string,
  code: string,
): Promise<Result<OrganisationShort>> {
  return act(organisation, (api) => api.GET("/partners/{code}", { params: { path: { code } } }));
}
export async function newPartnerCode(organisation: string): Promise<Result<Partners>> {
  return act(organisation, (api) => api.POST("/partners/code"));
}
export async function endGrant(
  organisation: string,
  _key: string,
  grantId: string,
): Promise<Result<undefined>> {
  return act(organisation, (api) =>
    api.DELETE("/access-grants/{grantId}", { params: { path: { grantId } } }),
  );
}
