import type { ReactNode } from "react";
import type { Me, Organisation, OrganisationShort } from "@/api/types";
import { text } from "@/text";
import { Button, Sign, type Save } from "@/ui";
import { countries } from "@/ui/countries";
import { AcceptInvitation, CreateOrganisation, OpenInvitation } from "./OrganisationForms";
import { PackDrawing } from "./PackDrawing";

export type JoinData = {
  me: Pick<Me, "name" | "email" | "memberships">;
  create: Save<[name: string, kind: Organisation["kind"], country: string], Organisation>;
  accept: Save<[], OrganisationShort>;
};
const t = text.join;

/** The same two halves as the sign-in page, because it comes right after it. */
function Half({ children }: { children: ReactNode }) {
  return (
    <div className="s-sign-in s-join">
      <div>
        <PackDrawing />
      </div>
      <main>
        <header>
          <span className="a-logo" style={{ margin: 0 }}>
            <Sign size={28} body="var(--ink)" />
            <span lang="en">{text.product}</span>
          </span>
          <form method="post" action="/auth/signout">
            <button type="submit" className="a-link">
              {text.session.leave}
            </button>
          </form>
        </header>
        <div>{children}</div>
        <span />
      </main>
    </div>
  );
}

/** The first page of a person who belongs to no organisation yet. */
export function JoinScreen({ me, create }: Omit<JoinData, "accept">) {
  return (
    <Half>
      <h1 className="a-title">{me.memberships.length ? t.titleMore : t.title(me.name)}</h1>
      <p className="a-lead">{t.lead}</p>
      <h2 className="a-heading">{t.create}</h2>
      <CreateOrganisation create={create} countries={countries()} />
      <h2 className="a-heading s-or">{t.invited}</h2>
      <OpenInvitation />
    </Half>
  );
}

/** Behind the link of an invitation. */
export function InvitationScreen({ me, accept }: Omit<JoinData, "create">) {
  return (
    <Half>
      <h1 className="a-title">{t.ask}</h1>
      <p className="a-lead">{t.askWhat(me.name, me.email ?? null)}</p>
      <AcceptInvitation accept={accept} />
      <form method="post" action="/auth/signout" style={{ marginTop: "12px" }}>
        <Button type="submit" large wide>
          {t.other}
        </Button>
      </form>
    </Half>
  );
}
