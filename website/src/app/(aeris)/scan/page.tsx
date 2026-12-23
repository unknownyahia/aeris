import { purposeOf } from "@/screens/scan-facts";
import { Scanner } from "@/screens/Scanner";
import { here } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";
import { findLabel } from "./actions";

export const generateMetadata = titled(() => text.scan.title);

type Asked = { searchParams: Promise<Record<string, string | string[] | undefined>> };
export default async function Page({ searchParams }: Asked) {
  const [{ who }, asked] = await Promise.all([here(), searchParams]);
  return <Scanner purpose={purposeOf(asked)} find={findLabel.bind(null, who.organisationId)} />;
}
