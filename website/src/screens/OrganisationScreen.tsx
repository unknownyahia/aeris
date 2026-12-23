import type { Organisation } from "@/api/types";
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
  type Save,
  type Who,
} from "@/ui";
import { countryName } from "@/ui/countries";
import { OrganisationName } from "./OrganisationForms";
import { settingsTabs } from "./PeopleScreen";

export type OrganisationData = {
  who: Who;
  me: MeInside;
  rename: Save<[name: string], Organisation>;
  /** Opens another organisation of the same person. */
  open: (organisationId: string) => Promise<void>;
};
const t = text.organisation;

export function OrganisationScreen({ who, me, rename, open }: OrganisationData) {
  const { organisation, memberships } = me;
  return (
    <Frame active="settings" who={who}>
      <Head title={organisation.name} />
      <Tabs label={text.people.settings} tabs={settingsTabs("organisation", who.preview)} />
      <Columns>
        <Panel title={t.title}>
          {organisation.demo && (
            <div style={{ marginTop: "var(--space-4)" }}>
              <Message tone="worn" title={t.sample}>
                {t.sampleWhat}
              </Message>
            </div>
          )}
          {me.permissions.includes("PEOPLE") && <OrganisationName name={organisation.name} rename={rename} />}
          <dl className="a-lines" style={{ marginTop: "var(--space-5)" }}>
            <div>
              <dt className="a-note">{t.kind}</dt>
              <dd className="a-strong">{t.kinds[organisation.kind]}</dd>
            </div>
            <div>
              <dt className="a-note">{t.country}</dt>
              <dd className="a-strong">{countryName(organisation.country)}</dd>
            </div>
          </dl>
        </Panel>
        <aside>
          <Panel title={t.yours}>
            <ul className="s-own">
              {memberships.map((m) => {
                const here = m.organisation.id === organisation.id;
                return (
                  <li key={m.organisation.id}>
                    <span>
                      <strong>{m.organisation.name}</strong>
                      <small>{text.roles[m.role].name}</small>
                    </span>
                    {here ? (
                      <span className="a-note s-now">
                        <Icon name="check" size={17} weight={2.4} />
                        {t.now}
                      </span>
                    ) : (
                      <form action={open.bind(null, m.organisation.id)}>
                        <Button type="submit" aria-label={t.openIt(m.organisation.name)}>
                          {text.actions.open}
                        </Button>
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
            <ButtonLink href="/join" wide icon="plus">
              {t.another}
            </ButtonLink>
          </Panel>
          <Panel title={t.account}>
            <p style={{ marginBlock: "var(--space-3) var(--space-4)", overflowWrap: "anywhere" }}>
              <strong>{me.name}</strong>
              {me.email && (
                <>
                  <br />
                  {me.email}
                </>
              )}
            </p>
            <div className="s-form" style={{ gap: "10px" }}>
              <ButtonLink href="/settings/account" wide icon="lock">
                {t.toAccount}
              </ButtonLink>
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
