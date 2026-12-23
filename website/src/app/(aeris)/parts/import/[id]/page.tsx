import type { ImportRow } from "@/api/types";
import { ImportScreen } from "@/screens/ImportScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";
import { confirmImport, registerFromImport, takeImportBack } from "../actions";

export const generateMetadata = titled(() => text.load.title);

const results: ImportRow["result"][] = ["ADD", "KNOWN", "REFUSED"];

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ show?: string; after?: string; row?: string }>;
}) {
  const [{ id }, { show, after, row }] = await Promise.all([params, searchParams]);
  const { api, who, may, now } = await here();
  const result = results.find((r) => r === show);
  /** Whoever comes from a test sees its row with a few rows above it. */
  const mark = /^\d{1,5}$/.test(row ?? "") ? Number(row) : undefined;
  const from = Math.max(1, (mark ?? 0) - 4);
  const load = await need(
    api.GET("/imports/{importId}", {
      params: { path: { importId: id }, query: { limit: 100, result, from, cursor: after } },
    }),
  );
  const [sources, types] = await Promise.all([
    need(api.GET("/sources")),
    load.unknown.length > 0 && may.includes("ASSET_ADD")
      ? need(api.GET("/part-types", { params: { query: { category: "BATTERY" } } }))
      : null,
  ]);
  return (
    <ImportScreen
      {...{ who, now, may, load }}
      show={result}
      later={!!after || from > 2}
      mark={mark}
      calibratedUntil={sources.items.find((s) => s.id === load.source?.id)?.calibratedUntil ?? null}
      models={[...(types?.items ?? [])].sort((a, b) => b.inUse - a.inUse)}
      confirm={confirmImport.bind(null, who.organisationId, id)}
      takeBack={takeImportBack.bind(null, who.organisationId, id)}
      register={registerFromImport.bind(null, who.organisationId, id)}
    />
  );
}
