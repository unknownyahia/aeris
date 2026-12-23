/** Fields of the EU battery passport in plain words. The keys are the names that the API uses for a missing field. */
export const euFields: Record<string, string> = {
  manufacturer: "Address of the maker",
  category: "Battery class",
  modelIdentifier: "Model number of the maker",
  weight: "Weight",
  capacity: "Capacity and energy",
  chemistry: "Chemistry",
  hazardousSubstances: "Hazardous substances",
  extinguishingAgent: "What puts out a fire",
  criticalRawMaterials: "Critical raw materials",
  materialComposition: "What it is made of",
  carbonFootprint: "Carbon footprint",
  dueDiligence: "Report on responsible sourcing",
  recycledContent: "Recycled content",
  renewableContent: "Renewable content",
  ratedCapacity: "Rated capacity",
  voltages: "Lowest, nominal and highest voltage",
  originalPower: "Power when new",
  expectedLife: "Expected life, and the test behind it",
  exhaustionThreshold: "Capacity at the end of its life",
  storageTemperature: "Storage temperature",
  warranty: "Warranty",
  roundTripEfficiency: "Energy efficiency",
  internalResistance: "Internal resistance",
  cycleLifeCRate: "Current in the life test",
  markings: "Symbols on the battery",
  declarationOfConformity: "EU declaration of conformity",
  wasteInformation: "What to do with an old one",
  detailedComposition: "Cathode, anode and electrolyte",
  spareParts: "Spare parts",
  dismantling: "How to open it",
  safetyMeasures: "Safety steps",
  testReports: "Test reports of the maker",
};

type Input = { name: string; hint?: string; parts?: Record<string, string> };
/** What people fill in for it. The keys are the names of the values in the API. */
export const euInputs: Record<string, Input> = {
  "publicFields.manufacturer": {
    name: euFields.manufacturer,
    parts: { name: "Company", address: "Postal address", url: "Web address", email: "E-mail" },
  },
  "publicFields.warranty": { name: euFields.warranty, hint: "For how long, and under which conditions." },
  "publicFields.storageTemperature": {
    name: euFields.storageTemperature,
    parts: { minimumC: "From", maximumC: "To", referenceTest: "Test behind it" },
  },
  "publicFields.voltageTemperatureRange": {
    name: "Temperature for these voltages",
    parts: { minimumC: "From", maximumC: "To" },
  },
  "publicFields.originalPower": {
    name: euFields.originalPower,
    parts: { watts: "Power", limits: "Limits", temperatureRange: "At which temperature" },
  },
  "publicFields.internalResistance": {
    name: euFields.internalResistance,
    parts: { packMilliohm: "Whole battery", cellMilliohm: "One cell" },
  },
  "publicFields.roundTripEfficiency": {
    name: euFields.roundTripEfficiency,
    hint: "How much of the charged energy comes out again.",
    parts: { initialPercent: "When new", halfLifePercent: "At half of its life" },
  },
  "publicFields.cycleLifeReferenceTest": {
    name: "Test behind the expected life",
    hint: "The name of the standard or the method.",
  },
  "publicFields.cycleLifeCRate": {
    name: euFields.cycleLifeCRate,
    hint: "For example 0.5C to charge and 1C to discharge.",
  },
  "publicFields.exhaustionThresholdPercent": { name: euFields.exhaustionThreshold },
  "publicFields.materialComposition": {
    name: euFields.materialComposition,
    parts: { name: "Material", casNumber: "CAS number", sharePercent: "Share of the weight" },
  },
  "publicFields.criticalRawMaterials": {
    name: euFields.criticalRawMaterials,
    hint: "Every one above 0.1% of the weight, with commas between them.",
  },
  "publicFields.hazardousSubstances": {
    name: euFields.hazardousSubstances,
    hint: "All but mercury, cadmium and lead.",
    parts: { name: "Substance", casNumber: "CAS number", sharePercent: "Share of the weight" },
  },
  "publicFields.extinguishingAgent": {
    name: euFields.extinguishingAgent,
    hint: "Exactly as the maker says it.",
  },
  "publicFields.carbonFootprint": {
    name: euFields.carbonFootprint,
    parts: { kgCo2ePerKwh: "Footprint", performanceClass: "Class", studyUrl: "Web address of the study" },
  },
  "publicFields.recycledContent": {
    name: euFields.recycledContent,
    parts: {
      cobaltPercent: "Cobalt",
      lithiumPercent: "Lithium",
      nickelPercent: "Nickel",
      leadPercent: "Lead",
    },
  },
  "publicFields.renewableContentPercent": { name: euFields.renewableContent },
  "publicFields.markings": { name: euFields.markings },
  "publicFields.wasteUrl": {
    name: euFields.wasteInformation,
    hint: "The page of the maker about returning and recycling.",
  },
  "restrictedFields.detailedComposition": {
    name: euFields.detailedComposition,
    parts: { cathode: "Cathode", anode: "Anode", electrolyte: "Electrolyte" },
  },
  "restrictedFields.dismantling": {
    name: euFields.dismantling,
    parts: {
      fasteners: "Screws and clips",
      tools: "Tools",
      cellCount: "Number of cells",
      layout: "How they are arranged",
      warnings: "Warnings",
    },
  },
  "restrictedFields.spareParts": {
    name: euFields.spareParts,
    parts: { name: "Part", number: "Number", supplier: "Supplier", contact: "How to reach them" },
  },
  "restrictedFields.safetyMeasures": { name: euFields.safetyMeasures },
};
export const markings: Record<string, string> = {
  SEPARATE_COLLECTION: "Crossed-out bin",
  CADMIUM: "Cd, for cadmium",
  LEAD: "Pb, for lead",
};
