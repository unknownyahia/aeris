"use client";
import { text } from "@/text";
import { Alone } from "@/ui/alone";
import { Button } from "@/ui/controls";

/**
 * `digest` is the number of the request. It also stands in the logs, so support finds the reason. Whoever opened very many
 * pages in one minute needs no support, only a moment.
 */
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { title, what, tooMany } = text.broken;
  const wait = error.digest === "TOO_MANY_REQUESTS";
  return (
    <Alone
      title={wait ? tooMany : title}
      lead={wait ? text.errors.TOO_MANY_REQUESTS : what}
      number={wait ? undefined : error.digest}
    >
      <Button kind="main" large onClick={reset}>
        {text.states.retry}
      </Button>
    </Alone>
  );
}
