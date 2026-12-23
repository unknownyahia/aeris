import type { Metadata } from "next";
import { text } from "@/text";
import { Alone } from "@/ui/alone";

export const metadata: Metadata = { title: text.lost.title };

/** Something in another organisation looks exactly like something that does not exist. */
export default function NotFound() {
  return <Alone title={text.lost.title} lead={text.lost.what} />;
}
