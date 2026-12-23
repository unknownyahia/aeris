# The official forms of the battery passport

The seven submodel templates "Digital Battery Passport" (IDTA 02035, parts 1 to 7) of the Industrial Digital Twin Association, exactly as they were published. AERIS fills them in (`OfficialForm.java`), so the names, the meanings and the units of an export always are those of the template.

| File | Template | Version |
| --- | --- | --- |
| `part-1.json` | Digital Nameplate | 1.0.1 |
| `part-2.json` | Handover Documentation | 1.0.2 |
| `part-3.json` | Product Carbon Footprint | 1.0.2 |
| `part-4.json` | Technical Data | 1.0.2 |
| `part-5.json` | Product Condition | 1.0.2 |
| `part-6.json` | Material Composition | 1.0.1 |
| `part-7.json` | Circularity | 1.0.2 |

- Where they come from: [admin-shell-io/submodel-templates](https://github.com/admin-shell-io/submodel-templates), folder `published/Digital Battery Passport`, commit `e629f8ecfa05253b0e3b3e9aa1e2307404855bdd`, taken on 23 December 2026. The variants without example values, except for part 5, which has none in this version. Only the file names are ours.
- Licence: Creative Commons Attribution 4.0 International, see `LICENSE.txt`. Nobody at the IDTA has looked at AERIS.
- For a new version: replace the file, change the table, and run `OfficialPassportTest`. It says which values have no place any more.
