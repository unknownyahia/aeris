import { Link } from "@/ui/link";
import { text } from "@/text";
import { ButtonLink, Icon, Message, Sign } from "@/ui";
import { OtherLanguage } from "@/ui/other-language";
import { PackDrawing } from "./PackDrawing";

const t = text.signIn;
/** What happened before: the person signed out, signing in failed, or the sign-in service does not answer. */
export type SignInNews = "left" | "again" | "service";
/** `signInHref` starts the way to the sign-in service. AERIS itself never asks for a password. */
export function SignInScreen({ signInHref, news }: { signInHref: string; news?: SignInNews }) {
  return (
    <div className="s-sign-in">
      <div>
        <PackDrawing />
      </div>
      <main>
        <header>
          <span className="a-logo" style={{ margin: 0 }}>
            <Sign size={28} body="var(--ink)" />
            <span lang="en">{text.product}</span>
          </span>
          <OtherLanguage className="s-language" />
        </header>
        <div>
          <h1 className="a-title">{t.title}</h1>
          <p className="a-lead">{t.lead}</p>
          {news && (
            <Message tone={news === "left" ? "good" : news === "again" ? "worn" : "weak"} title={t[news]}>
              {t[`${news}Why`]}
            </Message>
          )}
          <div className="s-form" style={{ gap: "12px" }}>
            <ButtonLink kind="main" large wide href={signInHref} direct>
              {t.signIn}
            </ButtonLink>
            <ButtonLink large wide href="/join">
              {t.invitation}
            </ButtonLink>
          </div>
          <p className="s-found">
            <Icon name="scan" size={26} />
            <span>
              {t.found} <Link href="/scan">{t.scan}</Link>
            </span>
          </p>
        </div>
        <p className="a-note">{t.privacy}</p>
      </main>
    </div>
  );
}
