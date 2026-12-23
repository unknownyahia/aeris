import { text } from "@/text";
import { Icon } from "./icons";

/** The other language, written in itself, so whoever needs it can read it. An ordinary form: it needs no program. */
export function OtherLanguage({ className }: { className?: string }) {
  const t = text.language;
  return (
    <form action="/language" method="post" className={className}>
      <input type="hidden" name="to" value={t.other} />
      <button type="submit" lang={t.other}>
        <Icon name="language" size={21} />
        <span>{t.name}</span>
      </button>
    </form>
  );
}
