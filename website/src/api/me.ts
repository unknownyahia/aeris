import type { Me, Organisation, Role } from "./types";

/** The signed-in person inside an organisation. Pages behind /join always have one. */
export type MeInside = Me & { organisation: Organisation; role: Role };
