import type { components, operations } from "./schema";

// Short names for the shapes of the API. schema.ts is made from docs/api/openapi.yaml: npm run api:types
type Shapes = components["schemas"];

export type AccessGrant = Shapes["AccessGrant"];
export type Assessment = Shapes["Assessment"];
export type Basis = Shapes["Basis"];
/** What a form sends about a battery model. */
export type BatteryFacts = Shapes["BatteryFacts"];
export type BatteryModel = Shapes["BatteryModel"];
export type BatteryUnit = Shapes["BatteryUnit"];
export type Decision = Shapes["Decision"];
export type Drone = Shapes["Drone"];
export type DroneModel = Shapes["DroneModel"];
export type Leg = Shapes["Leg"];
/** What a simulated drone does. */
export type FlightNow = Shapes["FlightNow"];
export type FlightOrder = Sent<"orderFlight">;
export type NewMaintenance = Sent<"recordMaintenance">;
export type DroneSummary = Shapes["DroneSummary"];
export type ElectronicsChange = Shapes["ElectronicsChange"];
export type ErrorCode = Shapes["ErrorCode"];
export type Evidence = Shapes["Evidence"];
export type Finding = Shapes["Finding"];
export type Fleet = Shapes["Fleet"];
export type Health = Shapes["Health"];
export type HealthReason = Shapes["HealthReason"];
export type HistoryEntry = Shapes["HistoryEntry"];
export type Identifier = Shapes["Identifier"];
export type Import = Shapes["Import"];
export type ImportRow = Shapes["ImportRow"];
export type Integrity = Shapes["Integrity"];
export type Invitation = Shapes["Invitation"];
export type Label = Shapes["Label"];
export type LegNews = Shapes["LegNews"];
export type Lesson = Shapes["Lesson"];
export type Me = Shapes["Me"];
export type ModelDocument = Shapes["ModelDocument"];
export type Member = Shapes["Member"];
/** What a form sends for a new test. */
export type EvidenceInput = Shapes["NewEvidence"];
export type NewDroneModel = Shapes["NewDroneModel"];
export type NewPartType = Shapes["NewPartType"];
export type NumberCheck = Shapes["NumberCheck"];
export type NumberMatch = Shapes["NumberMatch"];
export type NumberScheme = Shapes["NumberScheme"];
export type Opinion = Shapes["Opinion"];
export type Organisation = Shapes["Organisation"];
export type OrganisationShort = Shapes["OrganisationShort"];
export type OtherRoute = Shapes["OtherRoute"];
export type Outcome = Shapes["Outcome"];
export type Part = Shapes["Part"];
export type PartLabel = Shapes["PartLabel"];
export type PartSummary = Shapes["PartSummary"];
export type PartType = Shapes["PartType"];
export type Partners = Shapes["Partners"];
export type Permission = Shapes["Permission"];
export type PlaceChange = Shapes["PlaceChange"];
export type Problem = Shapes["Problem"];
export type Protocol = Shapes["Protocol"];
export type PublicPassport = Shapes["PublicPassport"];
export type BatteryPassport = Shapes["BatteryPassport"];
export type Role = Shapes["Role"];
export type Route = Shapes["Route"];
export type Slot = Shapes["Slot"];
export type Source = Shapes["Source"];
/** A photo, a report or a table. The browser has its own `File`. */
export type StoredFile = Shapes["File"];
export type WorkItem = Shapes["WorkItem"];

type Sent<Name extends keyof operations> = operations[Name] extends {
  requestBody: { content: { "application/json": infer Body } };
}
  ? Body
  : never;
/** What the forms send. */
export type NewPart = Sent<"addPart">;
export type NewDrone = Sent<"addDrone">;
export type NewDrones = Sent<"addDrones">;
export type DroneNames = Sent<"changeDrone">;
export type DroneUse = Sent<"useDrone">;
export type PartChange = Sent<"changePart">;
export type NewNumber = Sent<"addIdentifier">;
export type NumberChange = Sent<"changeIdentifier">;
export type NewElectronics = Sent<"replaceElectronics">;
export type NewGrant = Sent<"share">;
export type Transfer = Sent<"transferPart">;
/** What is in one place of a drone from now on. */
export type NewContent = Sent<"fillSlot">;
export type NewDecision = Sent<"decide">;
export type NewOutcome = Sent<"recordOutcome">;
export type NewOpinion = Sent<"writeOpinion">;
export type LessonAnswer = Sent<"answerLesson">;
export type WorkChange = Sent<"changeWork">;
export type NewImport = Sent<"startImport">;
export type NewBatteries = Sent<"registerFromImport">;

type Got<Name extends keyof operations> = operations[Name] extends {
  responses: { 200: { content: { "application/json": infer Body } } };
}
  ? Body
  : never;
export type WorkQueue = Got<"listWork">;
/** Somebody who may solve a to-do. */
export type Solver = Got<"listSolvers">["items"][number];
export type YearInNumbers = Got<"yearInNumbers">;
