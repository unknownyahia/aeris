import { notFound } from "next/navigation";
import { RemarkScreen } from "@/screens/RemarkScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";

export const generateMetadata = titled(() => text.remark.photo);

/** The same as a remark, with the camera first. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { api, who, may, now } = await here();
  const part = await need(api.GET("/parts/{partId}", { params: { path: { partId: id } } }));
  if (!may.includes("EVIDENCE_ADD")) notFound();
  return <RemarkScreen {...{ part, now }} who={who} photo />;
}
