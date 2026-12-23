import type { MeInside } from "@/api/me";
import { text } from "@/text";
import {
  Button,
  ButtonLink,
  Columns,
  Frame,
  Head,
  Icon,
  Message,
  Panel,
  SignOut,
  Tabs,
  type Who,
} from "@/ui";
import { clock, shortDay } from "@/ui/format";
import { settingsTabs } from "./PeopleScreen";

export type AccountData = {
  who: Who;
  now: string;
  me: MeInside;
  /** Browsers where this person is signed in. The first one is this browser. */
  signedIn: { began: string; seen: string }[];
  endOthers: () => Promise<void>;
  /** The person comes back from the sign-in service. */
  news?: "changed" | "nothing" | "ended";
};
const t = text.account;
const at = "/settings/account";
const change = (what: string) => `/auth/signin?change=${what}&return=${at}`;

/** What belongs to the person and not to the organisation. Passwords are changed at the sign-in service. */
export function AccountScreen({ who, now, me, signedIn, endOthers, news }: AccountData) {
  const when = (iso: string) => `${shortDay(iso, now)}, ${clock(iso)}`;
  return (
    <Frame active="settings" who={who}>
      <Head title={t.title} lead={t.lead} />
      <Tabs label={text.people.settings} tabs={settingsTabs("account", who.preview)} />
      <Columns>
        <Panel title={t.signIn}>
          {news && (
            <div style={{ marginTop: "var(--space-4)" }}>
              <Message tone={news === "nothing" ? "worn" : "good"} title={t.news[news]} />
            </div>
          )}
          <ul className="s-own s-own-wide">
            {(["name", "password", "second-step"] as const).map((what) => (
              <li key={what}>
                <span>
                  <strong>{what === "name" ? me.name : t.change[what].title}</strong>
                  <small>{what === "name" ? (me.email ?? t.noEmail) : t.change[what].why}</small>
                </span>
                <ButtonLink href={change(what)} direct>
                  {t.change[what].button}
                </ButtonLink>
              </li>
            ))}
          </ul>
          <p className="a-note">{t.where}</p>
        </Panel>
        <aside>
          <Panel title={t.signedIn}>
            <ul className="s-own">
              {signedIn.map((s, i) => (
                <li key={s.began + i}>
                  <span>
                    <strong>{i === 0 ? t.thisBrowser : t.otherBrowser}</strong>
                    <small>{i === 0 ? t.since(when(s.began)) : t.used(when(s.seen))}</small>
                  </span>
                  {i === 0 && (
                    <span className="a-note s-now">
                      <Icon name="check" size={17} weight={2.4} />
                      {t.here}
                    </span>
                  )}
                </li>
              ))}
            </ul>
            <div className="s-form" style={{ gap: "10px" }}>
              {signedIn.length > 1 && (
                <form action={endOthers}>
                  <Button type="submit" wide>
                    {t.endOthers}
                  </Button>
                </form>
              )}
              <SignOut>
                <Button type="submit" wide icon="leave">
                  {text.session.leave}
                </Button>
              </SignOut>
            </div>
          </Panel>
        </aside>
      </Columns>
    </Frame>
  );
}
