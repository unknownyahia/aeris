export type Language = "en" | "ar";
export const languages: Language[] = ["en", "ar"];
export const isLanguage = (word: unknown): word is Language => languages.includes(word as Language);
export const directionOf = (language: Language) => (language === "ar" ? "rtl" : "ltr");

/** The first language of the browser that AERIS speaks: "ar-QA,ar;q=0.9,en;q=0.8" is Arabic. */
export function wished(header: string | null | undefined): Language {
  const words = (header ?? "").split(",").map((one) => {
    const [name, ...rest] = one.trim().toLowerCase().split(";");
    const weight = rest.find((word) => word.trim().startsWith("q="));
    return { name: name.split("-")[0], weight: weight ? Number(weight.trim().slice(2)) || 0 : 1 };
  });
  const best = words
    .sort((a, b) => b.weight - a.weight)
    .find(({ name, weight }) => weight && isLanguage(name));
  return (best?.name as Language | undefined) ?? "en";
}
