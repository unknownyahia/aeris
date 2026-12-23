import { Button, Field } from "@/ui";

/** Searches with an ordinary form, so the address of the page says what was looked for, and no program is needed. */
export function SearchHere({
  action,
  label,
  button,
  value,
  more = {},
}: {
  action: string;
  label: string;
  button: string;
  value?: string;
  /** What the address said before and still has to say. */
  more?: Record<string, string>;
}) {
  return (
    <form action={action} role="search" className="s-search-here">
      {Object.entries(more).map(([name, word]) => (
        <input key={name} type="hidden" name={name} value={word} />
      ))}
      <Field
        id="search"
        type="search"
        label={label}
        defaultValue={value}
        autoComplete="off"
        autoCapitalize="characters"
        maxLength={100}
      />
      <Button type="submit">{button}</Button>
    </form>
  );
}
