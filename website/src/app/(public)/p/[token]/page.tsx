import type { Metadata } from "next";
import { headers } from "next/headers";
import { PublicPassportScreen } from "@/screens/PublicPassportScreen";
import { scanned } from "@/server/labels";
import { product } from "@/text/product";
import { languageOf, publicText, type Language } from "@/text/public";

type Asked = { params: Promise<{ token: string }>; searchParams: Promise<{ in?: string }> };
const spoken = async (wanted: string | undefined): Promise<Language> =>
  wanted === "ar" || wanted === "en" ? wanted : languageOf((await headers()).get("accept-language"));

export async function generateMetadata({ searchParams }: Asked): Promise<Metadata> {
  return { title: `${publicText[await spoken((await searchParams).in)].title}, ${product}` };
}

/** What the code on a sticker opens. */
export default async function Page({ params, searchParams }: Asked) {
  const [{ token }, { in: wanted }] = await Promise.all([params, searchParams]);
  const language = await spoken(wanted);
  const here = `/p/${encodeURIComponent(token)}`;
  return (
    <PublicPassportScreen
      {...await scanned(token)}
      {...{ language, here }}
      otherHref={`${here}?in=${language === "ar" ? "en" : "ar"}`}
    />
  );
}
