import { Link } from "./link";
import type { ComponentProps, ReactNode } from "react";
import { text } from "@/text";
import { Icon, type IconName } from "./icons";

type Look = {
  /** One main button per screen. "field" is for the dark areas. */
  kind?: "main" | "plain" | "quiet" | "field" | "field-plain";
  icon?: IconName;
  large?: boolean;
  wide?: boolean;
};
const classes = ({ kind = "plain", large, wide }: Look) =>
  ["a-button", kind !== "plain" && `a-button-${kind}`, large && "a-button-large", wide && "a-button-wide"]
    .filter(Boolean)
    .join(" ");

export function Button({
  kind,
  icon,
  large,
  wide,
  busy,
  children,
  ...rest
}: Look & { busy?: boolean; children: ReactNode } & Omit<ComponentProps<"button">, "className">) {
  return (
    <button
      type="button"
      {...rest}
      className={classes({ kind, large, wide })}
      disabled={rest.disabled || busy}
      aria-busy={busy || undefined}
    >
      {icon && !busy && <Icon name={icon} size={large ? 22 : 18} />}
      <span>{busy ? text.states.saving : children}</span>
    </button>
  );
}
/** `direct` is for addresses that are not a page: the way to the sign-in service, or a file to save. */
export function ButtonLink({
  kind,
  icon,
  large,
  wide,
  direct,
  href,
  children,
  ...rest
}: Look & { href: string; direct?: boolean; children: ReactNode } & Omit<ComponentProps<"a">, "className">) {
  const Kind = direct ? "a" : Link;
  return (
    <Kind {...rest} href={href} className={classes({ kind, large, wide })}>
      {icon && <Icon name={icon} size={large ? 22 : 18} />}
      <span>{children}</span>
    </Kind>
  );
}

type Around = {
  label: string;
  /** Stands behind the value, for example "Ah". */
  unit?: string;
  hint?: string;
  /** What is wrong, and how to fix it. */
  error?: string;
  children: (ids: { id: string; "aria-describedby"?: string; "aria-invalid"?: true }) => ReactNode;
  id: string;
};
function Around({ label, unit, hint, error, id, children }: Around) {
  const note = error ?? hint;
  return (
    <div>
      <label className="a-label" htmlFor={id}>
        {label}
      </label>
      <div className={error ? "a-input a-input-bad" : "a-input"}>
        {children({
          id,
          ...(note ? { "aria-describedby": `${id}-note` } : {}),
          ...(error ? { "aria-invalid": true as const } : {}),
        })}
        {unit && <span>{unit}</span>}
      </div>
      {note && (
        <p id={`${id}-note`} className={error ? "a-hint a-hint-bad" : "a-hint"}>
          {note}
        </p>
      )}
    </div>
  );
}
type Common = { label: string; hint?: string; error?: string; id: string };

export function Field({
  label,
  unit,
  hint,
  error,
  id,
  ...rest
}: Common & { unit?: string } & Omit<ComponentProps<"input">, "className" | "id">) {
  return (
    <Around {...{ label, unit, hint, error, id }}>{(ids) => <input name={id} {...rest} {...ids} />}</Around>
  );
}
export function SelectField({
  label,
  hint,
  error,
  id,
  options,
  ...rest
}: Common & { options: { value: string; label: string }[] } & Omit<
    ComponentProps<"select">,
    "className" | "id"
  >) {
  return (
    <Around {...{ label, hint, error, id }}>
      {(ids) => (
        <select name={id} {...rest} {...ids}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Around>
  );
}
export function TextArea({
  label,
  hint,
  error,
  id,
  ...rest
}: Common & Omit<ComponentProps<"textarea">, "className" | "id">) {
  return (
    <Around {...{ label, hint, error, id }}>
      {(ids) => <textarea name={id} rows={3} {...rest} {...ids} />}
    </Around>
  );
}

/** One answer out of a few, each with a line that explains it. */
export function Choice({
  legend,
  name,
  options,
  value,
  onChoose,
}: {
  legend: string;
  name: string;
  options: { value: string; label: string; about: string }[];
  value: string | null;
  onChoose: (value: string) => void;
}) {
  return (
    <fieldset>
      <legend className="a-heading">{legend}</legend>
      <div style={{ display: "grid", gap: "var(--space-2)", marginTop: "var(--space-4)" }}>
        {options.map((o) => (
          <label className="a-choice" key={o.value}>
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChoose(o.value)}
            />
            <span>
              <strong>{o.label}</strong>
              {o.about && <small>{o.about}</small>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
