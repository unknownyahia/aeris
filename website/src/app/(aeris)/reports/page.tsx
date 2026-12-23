import { ReportsScreen } from "@/screens/ReportsScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";

export const generateMetadata = titled(() => text.places.reports);

export default async function Page({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const { year: wanted } = await searchParams;
  const { api, who, may, now } = await here();
  // An address with anything else in it shows this year.
  const query = /^20\d\d$/.test(wanted ?? "") ? { year: Number(wanted) } : {};
  const [numbers, lessons] = await Promise.all([
    need(api.GET("/reports/numbers", { params: { query } })),
    need(api.GET("/lessons")),
  ]);
  const decisions = await need(
    api.GET("/decisions", { params: { query: { year: numbers.year, limit: 10 } } }),
  );
  return (
    <ReportsScreen {...{ who, may, now, numbers }} decisions={decisions.items} lessons={lessons.items} />
  );
}
