import type { Drone, FlightNow, Permission } from "@/api/types";
import { text } from "@/text";
import { Flight } from "@/twin/Flight";
import { Frame, TopBar, type Who } from "@/ui";
import { has } from "./pages";
import { shownOf } from "./places";

/** A simulated drone in the air. Whoever took off steers, and everybody else sees the same at the same moment. */
export function FlightScreen({
  who,
  may,
  drone,
  flight,
}: {
  who: Who;
  may: Permission[];
  drone: Drone;
  flight: FlightNow;
}) {
  return (
    <Frame active="fleet" who={who}>
      <TopBar
        path={[
          { label: text.places.fleet, href: has("fleet", who) ? "/fleet" : undefined },
          { label: drone.code, href: `/drones/${drone.id}` },
          { label: text.flight.fly },
        ]}
      />
      <Flight
        first={flight}
        organisation={who.organisationId}
        person={who.personId}
        mayOrder={flight.ours && may.includes("PART_CHANGE")}
        shown={shownOf(drone)}
        preview={who.preview}
      />
    </Frame>
  );
}
