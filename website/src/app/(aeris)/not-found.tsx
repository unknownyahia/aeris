import { titled, tongue } from "@/server/tongue";
import { text } from "@/text";
import { Alone } from "@/ui/alone";

export const generateMetadata = titled(() => text.lost.title);

/** Something in another organisation looks exactly like something that does not exist. */
export default async function NotFound() {
  await tongue();
  return <Alone title={text.lost.title} lead={text.lost.what} />;
}
