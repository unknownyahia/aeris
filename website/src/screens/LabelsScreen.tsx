import type { PartLabel } from "@/api/types";
import { text } from "@/text";
import { Button, Empty, Field, Frame, Head, Panel, TopBar, type Who } from "@/ui";
import { Link } from "@/ui/link";
import { LabelsChoice } from "./LabelsChoice";

export type LabelsData = {
  who: Who;
  now: string;
  /** GET /labels?category=BATTERY&limit=96, the battery that was registered last first */
  labels: { items: PartLabel[]; next: string | null };
  search?: string;
  /** This is not the first page of them. */
  later?: boolean;
  /** This AERIS has no address that a phone could open. */
  onThisComputer: boolean;
};
const t = text.labels;

/** For the day when somebody begins with a hundred batteries, and every one of them needs its label. */
export function LabelsScreen({ who, now, labels, search, later, onThisComputer }: LabelsData) {
  const page = (more: Record<string, string>) =>
    `/parts/labels?${new URLSearchParams({ ...(search ? { search } : {}), ...more })}`;
  return (
    <Frame active="parts" who={who}>
      <TopBar path={[{ label: text.places.parts, href: "/parts" }, { label: t.title }]} />
      <Head title={t.title} lead={t.lead}>
        <form action="/parts/labels" className="s-find" role="search">
          <Field id="search" name="search" label={t.search} defaultValue={search} maxLength={100} />
          <Button type="submit">{t.find}</Button>
        </form>
      </Head>
      {labels.items.length === 0 ? (
        <Panel>
          <Empty level={2} title={t.empty} />
        </Panel>
      ) : (
        <LabelsChoice
          key={labels.items[0].token}
          {...{ now, onThisComputer }}
          labels={labels.items}
          pages={
            (labels.next || later) && (
              <p className="s-pages s-after-lines">
                {later && (
                  <Link className="a-link" href={page({})}>
                    {t.first}
                  </Link>
                )}
                {labels.next && (
                  <Link className="a-link a-strong" href={page({ after: labels.next })}>
                    {t.more}
                  </Link>
                )}
              </p>
            )
          }
        />
      )}
    </Frame>
  );
}
