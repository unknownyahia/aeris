"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { FlightNow } from "@/api/types";
import { text } from "@/text";
import { ButtonLink } from "@/ui/controls";
import { listen, withLeg } from "./live";

const t = text.flight;

/**
 * Keeps the page of a drone fresh: as soon as somebody swaps its battery or enters a test, everybody who looks at it sees
 * that. In an organisation with sample data the drone can also fly, and here is the way to it.
 */
export function InTheAir({
  drone,
  organisation,
  person,
  mayFly,
  preview,
}: {
  drone: string;
  organisation: string;
  person: string;
  mayFly: boolean;
  preview?: boolean;
}) {
  const router = useRouter();
  const [flight, setFlight] = useState<FlightNow | null>(null);
  useEffect(() => {
    if (preview) return;
    return listen(drone, organisation, {
      flight: setFlight,
      leg: (news) => setFlight((now) => now && withLeg(now, news)),
      changed: () => router.refresh(),
    });
  }, [drone, organisation, preview, router]);
  const flies = flight?.leg && flight.leg.doing !== "LANDED";
  const mine = flight?.pilot?.id === person;
  return (
    <div className="t-live">
      <p role="status" className="a-strong">
        {flies ? `${t.inTheAir} ${mine ? "" : t.watch(flight.pilot?.name)}`.trim() : ""}
      </p>
      {(mayFly || flies) && (
        <ButtonLink kind="field-plain" icon="drone" href={`/drones/${drone}/flight`}>
          {flies && !mine ? t.look : t.fly}
        </ButtonLink>
      )}
    </div>
  );
}
