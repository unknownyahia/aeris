# Battery test protocol CAP-TEST, version 0.1, DRAFT

**Not reviewed yet. Do not test any battery with it before a battery expert has checked and signed it.** AERIS treats results from a draft protocol as "not enough data", so a mistake here cannot reach a customer.

It is written for large lithium packs of professional drones, about 0.5 to 3 kWh. The method follows the usual way of testing rechargeable lithium batteries (IEC 61960-3 describes it for portable ones, IEC 62620 for industrial ones). The expert compares every number with the standard and with the maker's manual. Where the maker's limit is stricter, the maker's limit wins.

## Safety comes first

- Only a trained person tests, in a room made for it, with a second person nearby.
- Never test a pack that is swollen, wet, damaged, hot, or that smells. Isolate it and follow the maker's instructions.
- Use only the maker's charger, or a tester that the maker or the expert allows for this pack. The pack's own electronics stay connected.
- Stop at once if any cell leaves the maker's voltage range, the pack gets hotter than the maker's limit, or a sensor fails.
- Keep the extinguishing agent that the maker names within reach.

## What must be true before the test

| Item | Value | Why |
| --- | --- | --- |
| Tester | Calibrated, certificate not expired | Without it the result does not count |
| Current measurement | Error of at most 0.5% of the reading | It decides how exact the capacity is |
| Voltage measurement | Error of at most 0.1% | It decides when the test ends |
| Room temperature | 20 to 25 degrees C, recorded | Capacity changes with temperature |
| Pack temperature at the start | 20 to 25 degrees C, after at least 4 hours in the room | Same reason |
| Rated capacity and voltage limits | From the maker's documents, with the source in AERIS | The result is a share of the rated value |

## The capacity test

1. Scan the label. Check that the number on the pack is the number in AERIS. Take one photo of the plate and one of the whole pack.
2. Discharge the pack to the maker's lower limit, so every test starts from the same point.
3. Let it rest for 1 hour.
4. Charge it fully, the way the maker says.
5. Let it rest for at least 1 hour and at most 4 hours.
6. Discharge it with a constant current of 0.2 x rated capacity, for example 8.2 A for a 41 Ah pack, down to the maker's lower limit. This takes about 5 hours for a new pack.
7. Write down the delivered capacity in Ah, the energy in Wh, the current, the end voltage, and the pack temperature at the start and at its highest.
8. Charge the pack to its storage level.

## The resistance test

Do it right after step 5, before the long discharge.

1. Discharge with 0.2 x rated capacity for 10 seconds. Read voltage U1 at the end.
2. Raise the current to 1 x rated capacity for 1 second. Read voltage U2 at the end.
3. Resistance = (U1 - U2) / (I2 - I1).
4. If the tester measures with alternating current at 1 kHz instead, say so in the note. The two methods give different numbers, and AERIS never compares them.

## How exact is it?

Uncertainty of the capacity in Ah = delivered capacity x square root of (error of the current meter squared + repeatability squared).

Repeatability is the difference between two tests of the same pack, divided by the square root of 2 and by the capacity. Until ten packs have been tested twice, use 1%.

Example: 34.0 Ah, meter 0.5%, repeatability 1% gives 34.0 x 1.12% = 0.4 Ah.

## When a test counts

- The temperature stayed within the table above, and the pack never went above the maker's limit.
- The current stayed within 2% of the target.
- The rest times were kept.
- Nothing stopped the test early.
- For the first ten packs of a model: two tests, at most 14 days apart, that agree within 2 percentage points. If they do not, the method is wrong, not the pack.

## In AERIS

| Property | Unit | Needed |
| --- | --- | --- |
| `DISCHARGE_CAPACITY`, with uncertainty | Ah | yes |
| `DISCHARGE_ENERGY` | Wh | yes |
| `DISCHARGE_CURRENT` | A | yes |
| `CUTOFF_VOLTAGE` | V | yes |
| `TEMPERATURE_START`, `TEMPERATURE_MAX` | degC | yes |
| `PACK_RESISTANCE`, with uncertainty | mOhm | if measured |
| `CYCLE_COUNT` | cycles | if the pack reports it |

The limits stand in the `body` of `test_protocol` as JSON, so AERIS checks them itself:

```json
{
  "dischargeRate": 0.2,
  "dischargeRateTolerance": 0.02,
  "startTemperatureC": { "minimum": 20, "maximum": 25 },
  "requires": ["DISCHARGE_CAPACITY", "DISCHARGE_ENERGY", "DISCHARGE_CURRENT", "CUTOFF_VOLTAGE", "TEMPERATURE_START", "TEMPERATURE_MAX"],
  "asksFor": ["CYCLE_COUNT"],
  "requiresUncertainty": ["DISCHARGE_CAPACITY"]
}
```

## Questions for the expert

1. Is 0.2 x rated capacity right for these packs, or should the test copy a real flight with a higher current? A slow test shows what is left. A fast one shows what the drone can use.
2. Which temperature limits does the maker of the first model set?
3. Is 1% repeatability realistic for packs of 1 to 3 kWh?
4. Which tester can handle this voltage and energy, and how is it calibrated in Qatar?
5. Can the pack's own electronics stop the discharge earlier than the maker's lower limit? Then what counts as empty?
6. Which signs should make a tester refuse a pack?

Signed by the expert: ______________________  Date: ____________  Changes asked for: ______________________
