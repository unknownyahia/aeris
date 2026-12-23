import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { tongue } from "@/server/tongue";
import { directionOf } from "@/text/language";
import { product } from "@/text/product";
import { fonts } from "@/ui/fonts";
import "@/ui/tokens.css";
import "@/ui/ui.css";
import "@/screens/screens.css";

// The frame of pages for people without an account. No program runs on them (src/proxy.ts), so nothing here may need one.
export const metadata: Metadata = {
  title: { default: product, template: `%s | ${product}` },
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default async function Layout({ children }: { children: ReactNode }) {
  const language = await tongue();
  return (
    <html lang={language} dir={directionOf(language)} className={fonts}>
      <body>{children}</body>
    </html>
  );
}
