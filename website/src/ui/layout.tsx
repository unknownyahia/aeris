import { Link } from "./link";
import type { CSSProperties, ReactNode } from "react";
import { text } from "@/text";
import { Icon, type IconName } from "./icons";
import { OtherLanguage } from "./other-language";
import { SignOut } from "./sign-out";

/** The sign of AERIS: a cell between the jaws of a caliper. */
export function Sign({ size = 26, body = "currentColor" }: { size?: number; body?: string }) {
  return (
    <svg className="a-icon" aria-hidden="true" width={size} height={size} viewBox="0 0 26 26">
      <path d="M1 8h17v13H1z" fill={body} />
      <path d="M15 3v20M21.5 3v20M13.5 3H23" stroke="var(--mark-on-field)" strokeWidth="3" fill="none" />
    </svg>
  );
}

export type Place = "work" | "fleet" | "parts" | "reports" | "settings";
const places: { id: Place; href: string; icon: IconName }[] = [
  { id: "work", href: "/", icon: "queue" },
  { id: "fleet", href: "/fleet", icon: "drone" },
  { id: "parts", href: "/parts", icon: "battery" },
  { id: "reports", href: "/reports", icon: "report" },
  { id: "settings", href: "/settings/people", icon: "settings" },
];
/** What the frame shows about the signed-in person. It comes from GET /me and the number of open to-dos. */
export type Who = {
  person: string;
  personId: string;
  role: string;
  organisation: string;
  organisationId: string;
  sample: boolean;
  toDos: number;
  /** Only for /ui: a drone there exists on paper, so no page listens to it. */
  preview?: boolean;
};
export const initials = (name: string) =>
  name
    .split(/[\s-]+/)
    .filter(Boolean)
    .filter((_, i, all) => i === 0 || i === all.length - 1)
    .map((part) => part[0]?.toUpperCase())
    .join("");

/** Every page on the computer stands in this frame. */
export function Frame({ active, who, children }: { active: Place; who: Who; children: ReactNode }) {
  const link = ({ id, href, icon }: (typeof places)[number]) => (
    <li key={id}>
      <Link href={href} aria-current={id === active ? "page" : undefined}>
        <Icon name={icon} size={21} />
        <span>{text.places[id]}</span>
        {id === "work" && who.toDos > 0 && (
          <span className="a-badge">
            {who.toDos}
            <span className="a-only-read"> {text.frame.toDos(who.toDos)}</span>
          </span>
        )}
      </Link>
    </li>
  );
  return (
    <div className="a-app">
      <a className="a-skip" href="#content">
        {text.frame.skip}
      </a>
      <header className="a-rail">
        <div>
          <Link href="/" className="a-logo" aria-label={text.frame.toQueue}>
            <Sign />
            <span lang="en">{text.product}</span>
          </Link>
          <Link href="/settings/organisation" className="a-org">
            <span>
              <strong>{who.organisation}</strong>
              {who.sample && <small>{text.frame.sample}</small>}
            </span>
            <Icon name="down" size={18} />
            <span className="a-only-read">{text.frame.change}</span>
          </Link>
          {/* screens/Search.tsx listens. It looks in the organisation of this page: there may be two windows. */}
          <button type="button" className="a-find" data-search={who.organisationId} aria-keyshortcuts="/">
            <Icon name="search" size={20} />
            <span>{text.search.open}</span>
            <kbd aria-hidden="true">/</kbd>
          </button>
          <nav aria-label={text.frame.places}>
            <ul className="a-places">{places.filter((p) => p.id !== "settings").map(link)}</ul>
          </nav>
          <div className="a-rail-end">
            <ul className="a-places">{places.filter((p) => p.id === "settings").map(link)}</ul>
            <OtherLanguage className="a-language" />
            <div className="a-me">
              <Link href="/settings/account">
                <span className="a-face" aria-hidden="true">
                  {initials(who.person)}
                </span>
                <span>
                  <strong>
                    <bdi>
                      {who.person.split(" ").map((word, i) => (
                        // "Al-Marri" stays together
                        <span key={i}>{word} </span>
                      ))}
                    </bdi>
                  </strong>
                  <small>{who.role}</small>
                </span>
                <span className="a-only-read">{text.people.tabs.account}</span>
              </Link>
              <SignOut>
                <button type="submit" aria-label={text.session.leave} title={text.session.leave}>
                  <Icon name="leave" size={21} />
                </button>
              </SignOut>
            </div>
          </div>
        </div>
      </header>
      <main className="a-main" id="content">
        {children}
      </main>
      <PhoneBar {...{ active, who }} />
    </div>
  );
}

/**
 * On a phone the places lie under the thumb, with the camera in the middle. What does not fit stands behind "More", also
 * the way out: whoever signs in on a phone has to be able to sign out there.
 */
function PhoneBar({ active, who }: { active: Place; who: Who }) {
  const t = text.frame;
  const below = ["work", "fleet", "parts"];
  const tab = ({ id, href, icon }: (typeof places)[number]) => (
    <Link key={id} href={href} aria-current={id === active ? "page" : undefined}>
      <Icon name={icon} size={23} />
      <span>{id === "work" ? t.queue : text.places[id]}</span>
      {id === "work" && who.toDos > 0 && (
        <span className="a-badge">
          {who.toDos}
          <span className="a-only-read"> {t.toDos(who.toDos)}</span>
        </span>
      )}
    </Link>
  );
  const [work, fleet, parts] = places.filter(({ id }) => below.includes(id)).map(tab);
  return (
    <nav className="a-bar" aria-label={t.places}>
      {work}
      {fleet}
      <Link href="/scan" className="a-bar-scan">
        <span>
          <Icon name="scan" size={27} weight={2.1} />
        </span>
        <span>{t.scan}</span>
      </Link>
      {parts}
      <button type="button" popoverTarget="more" aria-current={below.includes(active) ? undefined : "page"}>
        <Icon name="more" size={23} />
        <span>{t.more}</span>
      </button>
      <div id="more" popover="auto" className="a-more">
        <div className="a-more-who">
          <span className="a-face" aria-hidden="true">
            {initials(who.person)}
          </span>
          <span>
            <strong>{who.person}</strong>
            <small>{who.role}</small>
          </span>
        </div>
        {places.filter(({ id }) => !below.includes(id)).map(tab)}
        <Link href="/settings/account">
          <Icon name="person" size={23} />
          <span>{text.people.tabs.account}</span>
        </Link>
        <OtherLanguage />
        <SignOut>
          <button type="submit">
            <Icon name="leave" size={23} />
            <span>{text.session.leave}</span>
          </button>
        </SignOut>
      </div>
    </nav>
  );
}

/** Where this page is, and what can be done with it. */
export function TopBar({
  path,
  children,
}: {
  path: { label: string; href?: string }[];
  children?: ReactNode;
}) {
  return (
    <div className="a-topbar">
      <nav aria-label={text.frame.path}>
        <ol className="a-path">
          {path.map((step, i) => (
            <li key={step.label}>
              {step.href ? (
                <Link href={step.href}>{step.label}</Link>
              ) : (
                <span aria-current={i === path.length - 1 ? "page" : undefined}>{step.label}</span>
              )}
            </li>
          ))}
        </ol>
      </nav>
      {children && <div className="a-actions">{children}</div>}
    </div>
  );
}
export function Head({ title, lead, children }: { title: string; lead?: ReactNode; children?: ReactNode }) {
  return (
    <div className="a-head">
      <div>
        <h1 className="a-title">{title}</h1>
        {lead && <p className="a-lead">{lead}</p>}
      </div>
      {children && <div className="a-actions">{children}</div>}
    </div>
  );
}
/** One white area with one subject. */
export function Panel({
  title,
  right,
  dark,
  children,
}: {
  title?: ReactNode;
  right?: ReactNode;
  dark?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={dark ? "a-panel a-panel-field" : "a-panel"}>
      {title && (
        <div className="a-panel-head">
          <h2 className="a-heading">{title}</h2>
          {right && <div className="a-actions">{right}</div>}
        </div>
      )}
      {children}
    </section>
  );
}
/** The main thing and what belongs to it. `main` says how much wider the main column is, for example 2.2. */
export function Columns({ main, children }: { main?: number; children: ReactNode }) {
  const one = main === 0;
  return (
    <div
      className={one ? "a-columns a-columns-one" : "a-columns"}
      style={main ? ({ "--main": `${main}fr` } as CSSProperties) : undefined}
    >
      {children}
    </div>
  );
}
export type Column = { label: string; width?: string; end?: boolean; extra?: boolean; hidden?: boolean };
/** A table that can be scrolled with the keyboard. Columns marked `extra` step back on a phone. */
export function Table({
  label,
  columns,
  children,
}: {
  label: string;
  columns: Column[];
  children: ReactNode;
}) {
  return (
    <div className="a-table" role="region" aria-label={label} tabIndex={0}>
      <table>
        <thead>
          <tr>
            {columns.map((c) => (
              <th
                key={c.label}
                scope="col"
                className={[c.end && "a-end", c.extra && "a-extra"].filter(Boolean).join(" ") || undefined}
                style={c.width ? { width: c.width } : undefined}
              >
                {c.hidden ? <span className="a-only-read">{c.label}</span> : c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
export function Tabs({
  label,
  tabs,
}: {
  label: string;
  tabs: { label: string; href: string; active?: boolean }[];
}) {
  return (
    <nav className="a-tabs" aria-label={label}>
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} aria-current={t.active ? "page" : undefined}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
/** One line with a sign, a sentence and its explanation. */
export function Line({
  icon,
  tone,
  title,
  children,
}: {
  icon: IconName;
  tone?: "good" | "worn" | "weak";
  title: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li className="a-line-icon">
      <span style={tone ? { color: `var(--${tone})` } : undefined}>
        <Icon name={icon} size={21} weight={tone ? 2.6 : 1.8} />
      </span>
      <div>
        <p className="a-strong">{title}</p>
        {children && <p className="a-note">{children}</p>}
      </div>
    </li>
  );
}

/** Pages for the phone: one thing at a time, big buttons at the bottom, under the thumb. */
export function PhonePage({
  title,
  about,
  back,
  top,
  children,
  actions,
}: {
  title: string;
  about?: ReactNode;
  back: string;
  top?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <main className="a-phone" id="content">
      <header className="a-phone-head">
        <div className="a-phone-top">
          <Link href={back} aria-label={text.frame.back}>
            <Icon name="back" size={26} weight={2.2} />
          </Link>
          <div>
            <h1 className="a-heading">{title}</h1>
            {about && <p style={{ color: "var(--on-field-2)", lineHeight: 1.35 }}>{about}</p>}
          </div>
        </div>
        {top}
      </header>
      <div className="a-phone-body">{children}</div>
      {actions && <div className="a-phone-end">{actions}</div>}
    </main>
  );
}
