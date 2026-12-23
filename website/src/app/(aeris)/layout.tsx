import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Search } from "@/screens/Search";
import { currentSession } from "@/server/here";
import { stateOf } from "@/server/sessions";
import { tongue } from "@/server/tongue";
import { directionOf } from "@/text/language";
import { product } from "@/text/product";
import { fonts } from "@/ui/fonts";
import { OutboxBar } from "@/ui/outbox-bar";
import { Speaks } from "@/ui/speaks";
import { StillThere } from "@/ui/still-there";
import "@/ui/tokens.css";
import "@/ui/ui.css";
import "@/screens/screens.css";
import "@/twin/twin.css";

// The frame of every page behind the sign-in. Pages without one are in (public).
export const metadata: Metadata = { title: { default: product, template: `%s | ${product}` } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default async function Layout({ children }: { children: ReactNode }) {
  // Without the session database the page itself says what is wrong.
  const session = await currentSession().catch(() => null);
  const state = session && stateOf(session);
  const language = await tongue();
  return (
    <html lang={language} dir={directionOf(language)} className={fonts}>
      <body>
        <Speaks language={language}>
          {state && <OutboxBar person={state.who} />}
          {children}
          {state && <Search />}
          {state && <StillThere start={state} />}
        </Speaks>
      </body>
    </html>
  );
}
