import type { Metadata } from "next";
import { text } from "@/text";
import { Alone } from "@/ui/alone";
import { TellOthers } from "@/ui/still-there";

export const metadata: Metadata = { title: text.session.back };

/** The end of the second window, after a person signed in again. The first window goes on where it was. */
export default function Page() {
  return (
    <>
      <Alone title={text.session.back} lead={text.session.backWhy} />
      <TellOthers news="back" close />
    </>
  );
}
