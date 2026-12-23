import type { PartSummary } from "@/api/types";
import { text } from "@/text";
import { Button, Code, Empty, Field, Icon, PhonePage } from "@/ui";
import { Link } from "@/ui/link";
import { whereText } from "./battery-facts";
import { addressFor, goingOut, type Purpose } from "./scan-facts";

export type TypeCodeData = {
  purpose: Purpose;
  /** What was typed, and what AERIS found with it. */
  code?: string;
  found?: { part: PartSummary; href: string | null }[];
};
const t = text.scan;

/** For a label that no camera can read any more. An ordinary form: it works without a program and with gloves on. */
export function TypeCodeScreen({ purpose, code, found = [] }: TypeCodeData) {
  const title = purpose.drone ? t.in : goingOut(purpose) ? t.out : t.typed.title;
  return (
    <PhonePage title={title} back={addressFor("/scan", purpose)}>
      <form action="/scan/type" className="s-form">
        {Object.entries(purpose).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <Field
          id="code"
          label={t.typed.label}
          hint={t.typed.hint}
          defaultValue={code}
          autoFocus
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={100}
          required
        />
        <Button type="submit" kind="main" large wide>
          {t.typed.find}
        </Button>
      </form>
      {code && !found.length && (
        <div role="alert">
          <Empty level={2} title={t.typed.nothing(code)}>
            {t.typed.nothingWhat}
          </Empty>
        </div>
      )}
      {found.length > 0 && (
        <section aria-labelledby="several">
          <h2 id="several" className="a-heading">
            {t.typed.several}
          </h2>
          <ul className="s-pick">
            {found.map(({ part, href }) => (
              <li key={part.id}>
                <Link href={href ?? `/scan/${part.id}`}>
                  <span>
                    <strong>
                      <Code plain>{part.code}</Code>
                    </strong>
                    <small>
                      {part.typeName}. {href ? whereText(part.where) : t.says.loose[0]}
                    </small>
                  </span>
                  <Icon name="next" size={20} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </PhonePage>
  );
}
