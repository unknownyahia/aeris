# The EU battery passport: every field, who may see it, and its place in AERIS

What the EU asks of a battery passport, and where each fact stands in AERIS. Written on 22 December 2026 from Regulation (EU) 2023/1542, Annex XIII, together with Annexes IV, VI (part A) and VII. Nobody who knows the law has confirmed it, so AERIS claims nothing because of it.

**Who needs a passport from 18 February 2027:** every battery of an electric vehicle or light means of transport, and every industrial battery above 2 kWh. Whether a drone pack counts as industrial or portable is open. `battery_model.eu_battery_class` holds the answer. While it is `UNKNOWN`, AERIS asks for everything, so nobody is surprised later.

**In the program:** `PassportFields.java` holds the fields of the model, and `BatteryFields.java` those of one battery (4 to 6, and 36 to 50). `PublicFields` and `RestrictedFields` in `openapi.yaml` say what each key looks like. The page "Battery passport" of a battery shows all of them, and `OfficialPassport.java` writes them into the official forms at the end of this page.

**Places:** `model.x` is a column of `battery_model`. `public.x` and `restricted.x` are keys inside its `public_fields` and `restricted_fields`. `unit.x` is a column of `battery_unit`. `evidence X` is a property in `evidence_property`. `document X` is a kind of `model_document`. "Needed" says whether the field is needed for industrial batteries above 2 kWh, the class that is most likely for large drone packs.

## 1. Public: facts about the model (Annex XIII, point 1)

| # | Field | Law | Needed | Place in AERIS |
| --- | --- | --- | --- | --- |
| 1 | Manufacturer: name, trade name, address, web address | Annex VI A 1, Art. 38(7) | yes | `component_type.manufacturer`, `public.manufacturer` (`name`, `address`, `url`, `email`) |
| 2 | Battery category | Annex VI A 2 | yes | `model.eu_battery_class` |
| 3 | Model identifier | Annex VI A 2, Art. 38(6) | yes | `component_type.manufacturer_part_number` |
| 4 | Batch or serial number | Annex VI A 2, Art. 38(6) | yes | `unit.batch_code`, `part_identifier`. Shown only to people with access, see "Open points" |
| 5 | Place of manufacture | Annex VI A 3 | yes | `unit.manufactured_place` |
| 6 | Month and year of manufacture | Annex VI A 4 | yes | `unit.manufactured_month` |
| 7 | Weight | Annex VI A 5 | yes | `model.mass_kg` |
| 8 | Capacity | Annex VI A 6 | yes | `model.rated_capacity_ah`, `model.rated_energy_wh` |
| 9 | Chemistry | Annex VI A 7, point 1(b) | yes | `model.chemistry` |
| 10 | Hazardous substances other than mercury, cadmium and lead | Annex VI A 8, point 1(b) | yes | `public.hazardousSubstances` (list of name, CAS number, share) |
| 11 | Usable extinguishing agent | Annex VI A 9 | yes | `public.extinguishingAgent` |
| 12 | Critical raw materials above 0.1% by weight | Annex VI A 10, point 1(b) | yes | `public.criticalRawMaterials` |
| 13 | Material composition | point 1(b) | yes | `public.materialComposition` |
| 14 | Carbon footprint: declaration, performance class, link to the study | point 1(c), Art. 7 | yes, by the dates in Art. 7 | `public.carbonFootprint` (`kgCo2ePerKwh`, `class`, `studyUrl`) |
| 15 | Responsible sourcing report | point 1(d), Art. 52(3) | yes | `document DUE_DILIGENCE`, public |
| 16 | Recycled content: cobalt, lithium, nickel, lead | point 1(e), Art. 8(1) | yes, by the dates in Art. 8 | `public.recycledContent` |
| 17 | Share of renewable content | point 1(f) | yes | `public.renewableContentPercent` |
| 18 | Rated capacity in Ah | point 1(g) | yes | `model.rated_capacity_ah` |
| 19 | Minimum, nominal and maximum voltage, with temperature ranges where they matter | point 1(h) | yes | `model.minimum_voltage_v`, `model.nominal_voltage_v`, `model.maximum_voltage_v`, `public.voltageTemperatureRange` |
| 20 | Original power capability in W, and its limits | point 1(i) | yes | `public.originalPower` (`watts`, `limits`, `temperatureRange`) |
| 21 | Expected life in cycles, and the reference test | point 1(j) | yes | `model.expected_cycles`, `public.cycleLifeReferenceTest` |
| 22 | Capacity threshold for exhaustion | point 1(k) | only electric vehicles | `public.exhaustionThresholdPercent` |
| 23 | Temperature range when not in use, and the reference test | point 1(l) | yes | `public.storageTemperature` (`minimumC`, `maximumC`, `referenceTest`) |
| 24 | Period of the commercial warranty | point 1(m) | yes | `public.warranty` |
| 25 | Round trip energy efficiency at the start and at half of the cycle life | point 1(n) | yes | `public.roundTripEfficiency` (`initialPercent`, `halfLifePercent`) |
| 26 | Internal resistance of cell and pack | point 1(o) | yes | `public.internalResistance` (`cellMilliohm`, `packMilliohm`) |
| 27 | C-rate of the cycle life test | point 1(p) | yes | `public.cycleLifeCRate` |
| 28 | Marking: separate collection, cadmium and lead symbols | point 1(q), Art. 13(3) and (4) | yes | `public.markings` |
| 29 | EU declaration of conformity | point 1(r), Art. 18 | yes | `document DECLARATION_OF_CONFORMITY`, public |
| 30 | Prevention and management of waste batteries | point 1(s), Art. 74(1)(a) to (f) | yes | `document WASTE_INFORMATION`, public, and `public.wasteUrl` |

## 2. Legitimate interest: facts about the model (Annex XIII, point 2)

| # | Field | Needed | Place in AERIS |
| --- | --- | --- | --- |
| 31 | Detailed composition: cathode, anode, electrolyte | yes | `restricted.detailedComposition` |
| 32 | Part numbers of components, and where to get spares | yes | `restricted.spareParts` (list of name, number, supplier, contact), `document SPARE_PARTS` |
| 33 | Dismantling: exploded drawings, order of steps, fasteners, tools, warnings, number of cells and layout | yes | `document DISMANTLING`, `restricted.dismantling` (`fasteners`, `tools`, `cellCount`, `layout`, `warnings`) |
| 34 | Safety measures | yes | `document SAFETY`, `restricted.safetyMeasures` |

## 3. Authorities only (Annex XIII, point 3)

| # | Field | Needed | Place in AERIS |
| --- | --- | --- | --- |
| 35 | Test reports that prove the rules are met | yes | `document TEST_REPORT`. The database refuses any other access level |

## 4. Legitimate interest: facts about one battery (Annex XIII, point 4)

| # | Field | Law | Needed | Place in AERIS |
| --- | --- | --- | --- | --- |
| 36 | Performance and durability values when it was sold, and when its status changes | point 4(a), Art. 10(1), Annex IV A | yes | evidence `DISCHARGE_CAPACITY`, `POWER_CAPABILITY`, `PACK_RESISTANCE`, `ROUND_TRIP_EFFICIENCY`, kind `MAKER_DATA` or a test |
| 37 | State of health: remaining capacity | point 4(b), Art. 14, Annex VII A | storage systems and light transport | `part_assessment.capacity_retention` |
| 38 | State of health: remaining power, round trip efficiency, self-discharge, resistance | Annex VII A | same | evidence `POWER_CAPABILITY`, `ROUND_TRIP_EFFICIENCY`, `SELF_DISCHARGE`, `PACK_RESISTANCE` |
| 39 | State of certified energy | Annex VII A | only electric vehicles | gap |
| 40 | Status: original, repurposed, re-used, remanufactured, waste | point 4(c) | yes | `unit.eu_status` |
| 41 | Date of first use | Annex VII B 1 | storage and light transport | `unit.first_used_on` |
| 42 | Energy throughput, capacity throughput | Annex VII B 2 and 3 | same | evidence `ENERGY_THROUGHPUT`, `CAPACITY_THROUGHPUT` |
| 43 | Number of cycles | point 4(d), Annex VII B 5 | yes | evidence `CYCLE_COUNT`: all cycles of the battery. After new electronics, `CYCLE_COUNTER` keeps what the display showed, and `electronics_change.cycles_before` what is added |
| 44 | Harmful events: deep discharges, time and charging in extreme temperatures | Annex VII B 4 | storage and light transport | evidence `DEEP_DISCHARGE_COUNT`, `EXTREME_TEMPERATURE_TIME`, `EXTREME_TEMPERATURE_CHARGING` |
| 45 | Negative events, such as accidents | point 4(d) | yes | evidence of kind `INSPECTION` with a note and photos |
| 46 | Operating conditions over time: temperature, state of charge | point 4(d) | yes | evidence `TEMPERATURE_MAX`, `STATE_OF_CHARGE`, kind `FLIGHT_SUMMARY` |

## The passport itself

| # | Field | Place in AERIS |
| --- | --- | --- |
| 47 | Unique identifier of the battery, behind the QR code | `part_label.token`. A registered identifier needs the registry of the EU |
| 48 | Unique identifier of the operator who issued the passport | gap |
| 49 | Registration number in the EU registry | gap |
| 50 | Link to the passport of the battery before it was repurposed or remanufactured (Art. 77(7)) | gap. AERIS keeps the same part, so its history continues |

## Open points

1. **Class of a drone pack.** Industrial, portable, or neither? Only somebody who knows the law can say it. Everything in the column "Needed" depends on it.
2. **Fields 4 to 6 on the label but not in the public passport.** Annex VI puts batch or serial number, place and date on the printed label. They describe one battery, so AERIS shows them only to people with access for now.
3. **What repairers may see.** The Commission still has to publish that rule. Then `docs/access.md` has to be compared with it.
4. **Numbers of the Commission's guidance.** The Commission published a guidance with 71 data points in August 2026. Nobody has compared this list with it yet.
5. **Gaps:** 39 is about electric cars. 48, 49 and 50 depend on the EU registry.

## The official forms

The IDTA has published seven templates for exactly this passport: [IDTA 02035, "Digital Battery Passport"](../backend/src/main/resources/contracts/idta-02035/README.md). AERIS fills them in like forms on paper, so the names, the meanings and the units of a file always are those of the template, and a program that has never heard of AERIS can read it. There are two languages to choose from:

- **AAS**: an environment of the Asset Administration Shell, the language of the templates themselves. A test compares every file with the official schema.
- **JSON-LD**: the same values as linked data. Behind every name stands the address of its meaning.

What nobody knows is not in the file. A value whose meaning does not fit exactly is not in it either: a wrong value in an official form is worse than an empty line.

### Basis

Every value about the condition of the battery says how somebody came to know it, with the four words that AERIS uses everywhere: `MEASURED`, `ESTIMATED`, `DECLARED` (somebody said it) or `SIMULATED` (made up, for practising). The templates have no place for this word. In an AAS file it is an extension of the value, and in JSON-LD the name `basis`, whose address is this heading.

A simulated value is used only when there is no other one, and nothing is ever calculated from it.

### What the forms want and AERIS cannot give

Even when every field of this page is filled in, these lines stay empty:

| Form | Line | Why |
| --- | --- | --- |
| BatteryNameplate | AddressInformation | AERIS keeps the address as one text, and the form wants street, town and country one by one |
| BatteryNameplate | UniqueFacilityIdentifier | The makers of drone batteries do not state it |
| BatteryNameplate | ManufacturerIdentifier | Needs the registry of the EU |
| HandoverDocumentation | Documents.DocumentVersions.Language | AERIS does not ask in which language a document is written |
| CarbonFootprint | ProductCarbonFootprints.PcfCalculationMethods | Stands in the study, to which AERIS keeps the link |
| CarbonFootprint | ProductCarbonFootprints.LifeCyclePhases | The same |
| TechnicalData | GeneralInformation.ManufacturerIdentifier | Needs the registry of the EU |
| TechnicalData | TechnicalPropertyAreas.PowerCapability.OriginalPowerCapability | The form wants the power at several states of charge. The makers state one number, which stands in MaximumPermittedBatteryPower |
| TechnicalData | TechnicalPropertyAreas.Lifetime.ExpectedLifetimeInCalendarYears | The makers state cycles and no years |
| ProductCondition | InformationOnAccidents | AERIS has what people wrote after an inspection. Whether that was an accident, only a person can say |
| MaterialComposition | BatteryMaterials.BatteryMaterial.BatteryMaterialLocation | The makers state what is in a battery, but not where |
| Circularity | RecycledContentInformation | The form wants to know how much comes from waste before and how much from waste after use. The law, and AERIS, have one number |
| Circularity | SparePartSources.AddressOfSupplier | AERIS keeps no postal address of a supplier |
| Circularity | SparePartSources.SupplierWebAddress | AERIS keeps one contact. When it is a web address, the e-mail address is missing instead |
