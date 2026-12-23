import { notFound } from "next/navigation";

/** Every address that no page answers. The page for it is not-found.tsx, with the look of AERIS. */
export default function Page() {
  notFound();
}
