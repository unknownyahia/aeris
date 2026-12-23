import NextLink from "next/link";
import type { ComponentProps } from "react";

/**
 * A link inside AERIS. It asks for the next page when somebody clicks. Next.js would load every page that a link
 * leads to in advance: ten requests for one page, and nothing gets faster, because our pages are always fresh.
 */
export function Link(props: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={false} {...props} />;
}
