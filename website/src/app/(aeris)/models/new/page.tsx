import { notFound } from "next/navigation";
import { ModelFormScreen } from "@/screens/ModelFormScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";
import { addModel } from "../actions";

export const generateMetadata = titled(() => text.model.newTitle);

type Props = { searchParams: Promise<{ from?: string; then?: string }> };

/** An empty form, or a copy of a model that belongs to somebody else. */
export default async function Page({ searchParams }: Props) {
  const { from, then } = await searchParams;
  const { api, who, may, now } = await here();
  if (!may.includes("SETUP")) notFound();
  const type = from
    ? await need(api.GET("/part-types/{typeId}", { params: { path: { typeId: from } } }))
    : null;
  return (
    <ModelFormScreen
      {...{ who, now }}
      from={type}
      copy
      then={then === "battery" ? then : undefined}
      save={addModel.bind(null, who.organisationId)}
    />
  );
}
