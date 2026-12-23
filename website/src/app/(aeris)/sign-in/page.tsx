import { redirect } from "next/navigation";
import { SignInScreen } from "@/screens/SignInScreen";
import { backTo } from "@/server/addresses";
import { currentSession } from "@/server/here";
import { titled, tongue } from "@/server/tongue";
import { text } from "@/text";
import { TellOthers } from "@/ui/still-there";

export const generateMetadata = titled(() => text.signIn.signIn);

type Asked = { return?: string; problem?: string; left?: string };
export default async function Page({ searchParams }: { searchParams: Promise<Asked> }) {
  await tongue();
  const { return: wanted, problem, left } = await searchParams;
  const back = backTo(Array.isArray(wanted) ? wanted[0] : wanted);
  const news =
    left !== undefined ? "left" : problem === "again" || problem === "service" ? problem : undefined;
  if (!news && (await currentSession().catch(() => null))) redirect(back);
  return (
    <>
      <SignInScreen signInHref={`/auth/signin?return=${encodeURIComponent(back)}`} news={news} />
      {news === "left" && <TellOthers news="gone" />}
    </>
  );
}
