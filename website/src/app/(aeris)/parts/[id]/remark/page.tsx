import { notFound } from "next/navigation";
import { RemarkScreen } from "@/screens/RemarkScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";

export const generateMetadata = titled(() => text.remark.title);

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ about?: string }>;
}) {
  const [{ id }, { about }] = await Promise.all([params, searchParams]);
  const { api, who, may, now } = await here();
  const part = await need(api.GET("/parts/{partId}", { params: { path: { partId: id } } }));
  if (!may.includes("EVIDENCE_ADD")) notFound();
  const test = about
    ? await need(api.GET("/evidence/{evidenceId}", { params: { path: { evidenceId: about } } }))
    : undefined;
  if (test && test.partId !== part.id) notFound();
  return <RemarkScreen {...{ now, who, part }} about={test} />;
}
