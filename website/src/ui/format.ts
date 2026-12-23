import { language } from "#speaker";

/** AERIS shows the time of Qatar, wherever the server stands. The API always speaks UTC. */
const timeZone = "Asia/Qatar";
/**
 * Making a format takes fifty times as long as using it, and one page writes hundreds of days and numbers. So each kind is
 * made once. No other file makes one of its own.
 */
const kept = new Map<string, Intl.DateTimeFormat | Intl.NumberFormat>();
function once<T extends Intl.DateTimeFormat | Intl.NumberFormat>(kind: string, make: () => T): T {
  const known = kept.get(kind) as T | undefined;
  if (known) return known;
  const made = make();
  kept.set(kind, made);
  return made;
}
const dates = (language: string, options: Intl.DateTimeFormatOptions) =>
  once(language + JSON.stringify(options), () => new Intl.DateTimeFormat(language, options));
/** The months have their names in Arabic. The digits stay those of the plates and the codes. */
const spoken = () => (language() === "ar" ? "ar-QA-u-nu-latn" : "en-US");
const read = (iso: string, options: Intl.DateTimeFormatOptions, spoke = spoken()) =>
  dates(spoke, { timeZone, ...options }).format(new Date(iso));
const written = (iso: string, month: "short" | "long", withYear: boolean) =>
  [read(iso, { day: "numeric" }), read(iso, { month }), withYear && read(iso, { year: "numeric" })]
    .filter(Boolean)
    .join(" ");
/** The year is only written when it could be misunderstood: another year, and more than half a year away. */
const needsYear = (iso: string, now?: string) =>
  !now ||
  (read(iso, { year: "numeric" }) !== read(now, { year: "numeric" }) &&
    Math.abs(Date.parse(iso) - Date.parse(now)) > 183 * 86_400_000);

/** "12 Dec", or "12 Dec 2025" when it is long ago. */
export const shortDay = (iso: string, now: string) => written(iso, "short", needsYear(iso, now));
/** "12 December", or "12 December 2025" when it is long ago. Always with the year when there is no `now`. */
export const longDay = (iso: string, now?: string) => written(iso, "long", needsYear(iso, now));
/** "Dec 2026" */
export const monthYear = (iso: string) =>
  `${read(iso, { month: "short" })} ${read(iso, { year: "numeric" })}`;
/** "Dec" for a moment on an axis that counts in UTC. */
export const monthOf = (at: number) => dates(spoken(), { timeZone: "UTC", month: "short" }).format(at);
/** "August 2024" for a month without a day, such as "2024-08". */
export const longMonth = (month: string) =>
  dates(spoken(), { timeZone: "UTC", month: "long", year: "numeric" }).format(
    new Date(`${month.slice(0, 7)}-15T00:00:00Z`),
  );
/** "14:32" */
export const clock = (iso: string) =>
  read(iso, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, "en-US");
/** The day on the calendar of Qatar, for an input: "2026-12-22". */
export const calendarDay = (iso: string) => dates("en-CA", { timeZone }).format(new Date(iso));
/** For an input with day and time: "2026-12-22T14:32" in the time of Qatar, which never changes its clocks, and back. */
export const dayAndTime = (iso: string) => `${calendarDay(iso)}T${clock(iso)}`;
export const fromDayAndTime = (value: string) => new Date(`${value}+03:00`).toISOString();
/** Whole days between two moments, counted by the calendar. */
export function daysBetween(from: string, to: string) {
  const day = (iso: string) => Date.parse(`${calendarDay(iso)}T00:00:00Z`);
  return Math.round((day(to) - day(from)) / 86_400_000);
}
/** In an Arabic line, "34.0 ± 0.4 Ah" would turn around at its sign and at its unit. These two marks keep it together. */
const inOnePiece = (value: string) => (language() === "ar" ? `\u2066${value}\u2069` : value);
/** "41 Ah". An Arabic word behind the number reads the other way, and needs no marks. */
export const withUnit = (value: string, unit: string) =>
  /[\u0600-\u06ff]/.test(unit) ? `${value} ${unit}` : inOnePiece(`${value} ${unit}`);
/** An Arabic keyboard writes ٣٤٫٥ for 34.5, and a Persian one ۳۴٫۵. */
export const latinDigits = (typed: string) =>
  typed
    .replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15))
    .replaceAll("٫", ".")
    .replaceAll("٬", ",");
/** "± 0.4" or "± 0.4 Ah" */
export const tolerance = (value: string, unit?: string) =>
  inOnePiece(["±", value, unit].filter(Boolean).join(" "));
/** "2,124" or "34.0" */
export const amount = (value: number, digits?: number) =>
  once(
    `number ${digits}`,
    () =>
      new Intl.NumberFormat("en-GB", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits ?? 3,
      }),
  ).format(value);
/**
 * A measured value and its uncertainty with as many digits as the uncertainty has: "34.0 ± 0.4" for a large battery and
 * "4.60 ± 0.05" for a small one. With one digit for everything, ± 0.05 would read as ± 0.1.
 */
export function measured(value: number, uncertainty?: number | null) {
  const digits = !uncertainty
    ? Math.abs(value) < 10
      ? 2
      : 1
    : uncertainty >= 0.095
      ? 1
      : uncertainty >= 0.0095
        ? 2
        : 3;
  const exact = uncertainty == null ? null : amount(uncertainty, digits);
  const both = inOnePiece(`${amount(value, digits)} ± ${exact ?? "?"}`);
  return { value: amount(value, digits), exact, both };
}
/** "45 min", or "2 h 5 min" */
export function duration(minutes: number) {
  const whole = Math.max(1, Math.round(minutes));
  const [hours, rest] = [Math.floor(whole / 60), whole % 60];
  const [h, min] = language() === "ar" ? ["س", "د"] : ["h", "min"];
  return [hours && `${amount(hours)} ${h}`, (rest || !hours) && `${rest} ${min}`].filter(Boolean).join(" ");
}
/** "48 KB" or "3.2 MB" */
export function fileSize(bytes: number) {
  const [kilo, mega] = language() === "ar" ? ["كيلوبايت", "ميغابايت"] : ["KB", "MB"];
  return bytes < 1_000_000
    ? `${amount(Math.max(1, Math.round(bytes / 1000)))} ${kilo}`
    : `${amount(bytes / 1_000_000, bytes < 10_000_000 ? 1 : 0)} ${mega}`;
}
/** "83%" */
export const percent = (value: number) => inOnePiece(`${Math.round(value)}%`);
/** "63.4%", with every digit that somebody measured. */
export const exactPercent = (value: number) => inOnePiece(`${amount(value)}%`);
/** Arabic has a word of its own for one, for two, for three to ten, and for more: "one", "two", "few", "many" and "other". */
export const kindOfNumber = (n: number) => plurals.select(n);
const plurals = new Intl.PluralRules("ar");
/** Plus or minus in whole points, never "0 points". */
export const points = (value: number) => Math.max(1, Math.round(value));
/** "Qatar (Asia)", so the first letter that somebody types finds the city. */
export function clockName(zone: string) {
  const [first, ...rest] = zone.split("/");
  return rest.length ? `${rest.join(", ").replaceAll("_", " ")} (${first})` : zone;
}
