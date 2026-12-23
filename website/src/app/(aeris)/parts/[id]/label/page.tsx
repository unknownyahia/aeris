import type { Metadata } from "next";
import { LabelScreen } from "@/screens/LabelScreen";
import { isOnThisComputer } from "@/server/addresses";
import { here, need } from "@/server/here";
import { text } from "@/text";
import { replaceLabel } from "./actions";

export const metadata: Metadata = { title: text.label.title };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { api, who, may, now } = await here();
  const part = await need(api.GET("/parts/{partId}", { params: { path: { partId: id } } }));
  return (
    <LabelScreen
      {...{ who, may, now, part }}
      onThisComputer={isOnThisComputer()}
      replace={replaceLabel.bind(null, who.organisationId, id)}
    />
  );
}
