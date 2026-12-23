import { notFound } from "next/navigation";

/** The previews are for people who build AERIS. In a real installation these pages do not exist. */
export const forBuilders = () => process.env.NODE_ENV !== "production" || process.env.AERIS_SHOW_UI === "yes";
export function onlyForBuilders() {
  if (!forBuilders()) notFound();
}
