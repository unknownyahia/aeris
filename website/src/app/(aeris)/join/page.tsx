import type { Metadata } from "next";
import { JoinScreen } from "@/screens/JoinScreen";
import { person } from "@/server/here";
import { text } from "@/text";
import { create } from "./actions";

export const metadata: Metadata = { title: text.join.titleMore };

export default async function Page() {
  const { me } = await person();
  return <JoinScreen me={me} create={create} />;
}
