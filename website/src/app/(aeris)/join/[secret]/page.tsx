import { InvitationScreen } from "@/screens/JoinScreen";
import { person } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";
import { accept } from "../actions";

export const generateMetadata = titled(() => text.join.ask);

export default async function Page({ params }: { params: Promise<{ secret: string }> }) {
  const { secret } = await params;
  const { me } = await person();
  return <InvitationScreen me={me} accept={accept.bind(null, secret)} />;
}
