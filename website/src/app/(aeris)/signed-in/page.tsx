import { titled, tongue } from "@/server/tongue";
import { text } from "@/text";
import { Alone } from "@/ui/alone";
import { TellOthers } from "@/ui/still-there";

export const generateMetadata = titled(() => text.session.back);

/** The end of the second window, after a person signed in again. The first window goes on where it was. */
export default async function Page() {
  await tongue();
  return (
    <>
      <Alone title={text.session.back} lead={text.session.backWhy} />
      <TellOthers news="back" close />
    </>
  );
}
