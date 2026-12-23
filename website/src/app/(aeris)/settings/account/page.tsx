import { AccountScreen } from "@/screens/AccountScreen";
import { sessions } from "@/server/all-sessions";
import { here, person } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";
import { endOtherSessions } from "../actions";

export const generateMetadata = titled(() => text.account.title);

export default async function Page({ searchParams }: { searchParams: Promise<{ news?: string }> }) {
  const [{ me, who, now }, { session }, { news }] = await Promise.all([here(), person(), searchParams]);
  const all = await sessions().of(session.account);
  const time = (ms: number) => new Date(ms).toISOString();
  return (
    <AccountScreen
      who={who}
      now={now}
      me={me}
      signedIn={[...all.filter((s) => s.id === session.id), ...all.filter((s) => s.id !== session.id)].map(
        (s) => ({ began: time(s.began), seen: time(s.seen) }),
      )}
      endOthers={endOtherSessions}
      news={news === "changed" || news === "nothing" || news === "ended" ? news : undefined}
    />
  );
}
