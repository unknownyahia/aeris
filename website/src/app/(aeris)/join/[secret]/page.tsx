import type { Metadata } from "next";
import { InvitationScreen } from "@/screens/JoinScreen";
import { person } from "@/server/here";
import { text } from "@/text";
import { accept } from "../actions";

export const metadata: Metadata = { title: text.join.ask };

export default async function Page({ params }: { params: Promise<{ secret: string }> }) {
  const { secret } = await params;
  const { me } = await person();
  return <InvitationScreen me={me} accept={accept.bind(null, secret)} />;
}
