import { redirect } from "next/navigation";
import { nextOf, purposeOf } from "@/screens/scan-facts";
import { TypeCodeScreen } from "@/screens/TypeCodeScreen";
import { findParts } from "@/server/find";
import { here } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";

export const generateMetadata = titled(() => text.scan.typed.title);

type Asked = { searchParams: Promise<Record<string, string | string[] | undefined>> };
export default async function Page({ searchParams }: Asked) {
  const [{ api }, asked] = await Promise.all([here(), searchParams]);
  const purpose = purposeOf(asked);
  const code = typeof asked.code === "string" ? asked.code.trim().slice(0, 100) : "";
  const answer = code ? await findParts(api, code) : null;
  const found = answer?.ok ? answer.value.map((part) => ({ part, href: nextOf(part, purpose) })) : [];
  if (found.length === 1 && found[0].href) redirect(found[0].href);
  return <TypeCodeScreen {...{ purpose, code, found }} />;
}
