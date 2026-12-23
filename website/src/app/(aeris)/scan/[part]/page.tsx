import { PhoneBatteryScreen } from "@/screens/PhoneBatteryScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";

export const generateMetadata = titled(() => text.scan.title);

export default async function Page({ params }: { params: Promise<{ part: string }> }) {
  const { part: id } = await params;
  const { api, may, now, who } = await here();
  const part = await need(api.GET("/parts/{partId}", { params: { path: { partId: id } } }));
  return <PhoneBatteryScreen {...{ part, now, may }} organisationId={who.organisationId} />;
}
