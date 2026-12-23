import { text } from "@/text";
import { ButtonLink, Message, PhonePage } from "@/ui";

const t = text.test;
const places = { device: "/settings/devices", capacity: "/models" } as const;

/** Says what is missing before a test can be added, and leads there. */
export function TestNotPossible({
  part,
  missing,
  maySetUp,
}: {
  part: { id: string; code: string; type: { id: string } };
  missing: keyof typeof t.not;
  maySetUp: boolean;
}) {
  const why = t.not[missing];
  const href =
    missing === "device"
      ? places.device
      : missing === "capacity"
        ? `${places.capacity}/${part.type.id}`
        : null;
  return (
    <PhonePage
      title={t.title}
      about={part.code}
      back={`/parts/${part.id}`}
      actions={
        href &&
        maySetUp &&
        "link" in why && (
          <ButtonLink kind="main" wide href={href}>
            {why.link}
          </ButtonLink>
        )
      }
    >
      <Message tone="worn" title={why.title}>
        {why.what}
      </Message>
    </PhonePage>
  );
}
