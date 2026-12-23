import { PublicPassportScreen } from "@/screens/PublicPassportScreen";
import { scanned } from "@/server/labels";
import { titled, tongue } from "@/server/tongue";
import { text } from "@/text";

export const generateMetadata = titled(() => text.stranger.title);

/** What the code on a sticker opens. */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  await tongue();
  const { token } = await params;
  return <PublicPassportScreen {...await scanned(token)} here={`/p/${encodeURIComponent(token)}`} />;
}
