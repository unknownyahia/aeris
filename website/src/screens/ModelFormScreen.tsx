import type { NewPartType, PartType } from "@/api/types";
import { text } from "@/text";
import { calendarDay } from "@/ui/format";
import { Frame, Head, TopBar, type Save, type Who } from "@/ui";
import { ModelForm } from "./ModelForm";
import { typedFrom } from "./model-facts";

export type ModelFormData = {
  who: Who;
  now: string;
  /** What the form starts with: the model itself, or the one that gets copied. */
  from: PartType | null;
  copy?: boolean;
  /** Somebody came here on the way to a new battery, and goes on there. */
  then?: "battery";
  save: Save<[model: NewPartType], PartType>;
};
const t = text.model;

/** Enter a battery model, or change one. */
export function ModelFormScreen({ who, now, from, copy, then, save }: ModelFormData) {
  const changes = from && !copy ? from : null;
  const today = calendarDay(now);
  return (
    <Frame active="settings" who={who}>
      <TopBar
        path={[
          { label: t.models, href: "/settings/models" },
          ...(changes ? [{ label: changes.code, href: `/models/${changes.id}` }] : []),
          { label: changes ? t.change : text.models.add },
        ]}
      />
      <Head
        title={changes ? t.changeTitle(`${changes.maker} ${changes.code}`) : t.newTitle}
        lead={t.formLead}
      />
      <ModelForm
        start={typedFrom(from, today)}
        today={today}
        rated={changes?.battery?.ratedCapacityAh ?? null}
        inUse={changes?.inUse ?? 0}
        backHref={changes ? `/models/${changes.id}` : then ? "/parts/new" : "/settings/models"}
        {...{ then, save }}
      />
    </Frame>
  );
}
