import { JoinScreen } from "@/screens/JoinScreen";
import { person } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";
import { create } from "./actions";

export const generateMetadata = titled(() => text.join.titleMore);

export default async function Page() {
  const { me } = await person();
  return <JoinScreen me={me} create={create} />;
}
