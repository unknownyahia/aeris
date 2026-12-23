"use client";
import { text } from "@/text";
import { Alone } from "@/ui/alone";
import { Button } from "@/ui/controls";

/** `digest` is the number of the request. It also stands in the logs, so support finds the reason. */
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Alone title={text.broken.title} lead={text.broken.what} number={error.digest}>
      <Button kind="main" large onClick={reset}>
        {text.states.retry}
      </Button>
    </Alone>
  );
}
