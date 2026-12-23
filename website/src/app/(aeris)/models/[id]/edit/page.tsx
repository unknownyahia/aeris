import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ModelFormScreen } from "@/screens/ModelFormScreen";
import { here, need } from "@/server/here";
import { text } from "@/text";
import { changeModel } from "../../actions";

export const metadata: Metadata = { title: text.model.change };

type Props = { params: Promise<{ id: string }> };

export default async function Page({ params }: Props) {
  const { id } = await params;
  const { api, who, may, now } = await here();
  const type = await need(api.GET("/part-types/{typeId}", { params: { path: { typeId: id } } }));
  if (!may.includes("SETUP") || type.whose !== "YOURS") notFound();
  return (
    <ModelFormScreen
      {...{ who, now }}
      from={type}
      save={changeModel.bind(null, who.organisationId, type.id, type.version)}
    />
  );
}
