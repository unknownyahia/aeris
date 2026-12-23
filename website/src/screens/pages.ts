import type { Who } from "@/ui";

/** Pages that other screens lead to. A link appears as soon as its page exists: the package that adds a page turns it on here. */
const ready = {
  share: true,
  label: true,
  decide: true,
  drone: true,
  fleet: true,
  swap: true,
  maintenance: true,
  import: true,
  addPart: true,
  allParts: false,
  correct: true,
  remark: true,
  scan: true,
  exports: false,
};
export const has = (page: keyof typeof ready, who?: Pick<Who, "preview">) => ready[page] || !!who?.preview;
