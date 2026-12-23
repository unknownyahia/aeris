import type { Metadata } from "next";
import { PassportScreen } from "@/screens/PassportScreen";
import { here, need } from "@/server/here";
import { text } from "@/text";

export const metadata: Metadata = { title: text.passport.link };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { api, who, may, now } = await here();
  const passport = await need(api.GET("/parts/{partId}/passport", { params: { path: { partId: id } } }));
  const path = { typeId: passport.typeId };
  const [type, documents] = await Promise.all([
    need(api.GET("/part-types/{typeId}", { params: { path } })),
    need(api.GET("/part-types/{typeId}/documents", { params: { path } })),
  ]);
  return <PassportScreen {...{ who, now, may, passport, type }} documents={documents.items} />;
}
