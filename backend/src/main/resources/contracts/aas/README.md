# Pinned AAS serialization schema

`aas-3.0.8.json` is the unchanged JSON Schema from **admin-shell-io / aas-specs-metamodel contributors**, release `IDTA-01001-3-0-1_schemasV3.0.8`, commit `a4e1473752e622e19bc5496762193ba7d02ac1f3`.

- Original: https://github.com/admin-shell-io/aas-specs-metamodel/blob/a4e1473752e622e19bc5496762193ba7d02ac1f3/schemas/json/aas.json
- Original filename: `aas.json`; local filename changed to identify the pinned release. Schema contents are unchanged.
- SHA-256: `36d254b75a918c80a24d2bc4d6bf023ca3e24a8085f7c30961cc4baa1cc0af71`.
- License: Creative Commons Attribution 4.0 International, https://creativecommons.org/licenses/by/4.0/ . Original repository license text is preserved in `LICENSE.txt`.
- No endorsement by IDTA, Plattform Industrie 4.0 or the original contributors is implied.

AERIS maps coherent current passport snapshots and their historical installation, telemetry and assessment records into an AAS Environment containing a **project-specific** passport Submodel. Empty collections omit their optional `value` member as required by this schema; null scientific values are omitted while explicit insufficiency status is retained.

`EVIDENCE/validate-aas.mjs` validates the generated fixture and negative mutations using JSON Schema draft 2019-09. The secured E2E runner also validates the real authenticated export. These checks establish JSON serialization against this selected schema, not a standardized DPP submodel, semantic interoperability, AAS API conformance or certification.
