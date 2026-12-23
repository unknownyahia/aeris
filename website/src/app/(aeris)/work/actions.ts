"use server";
import type { Result } from "@/api/result";
import type { WorkChange, WorkItem } from "@/api/types";
import { act } from "@/server/here";

// The first word is always the organisation of the page that shows the form. The backend decides everything.
export async function changeToDo(
  organisation: string,
  workItemId: string,
  _key: string,
  change: WorkChange,
): Promise<Result<WorkItem>> {
  return act(organisation, (api) =>
    api.PATCH("/work-items/{workItemId}", { params: { path: { workItemId } }, body: change }),
  );
}
