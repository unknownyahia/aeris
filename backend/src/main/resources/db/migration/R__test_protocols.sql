-- The test protocols that come with AERIS. The text for people is docs/battery-test-protocol.md, and a test
-- compares both. A protocol never changes: a better one gets a new version. CAP-TEST 0.1 counts for an organisation
-- only after an expert has checked it there.
INSERT INTO test_protocol (code, version, title, status, body) VALUES
    ('CAP-TEST', '0.1', 'Capacity test for large lithium packs, first draft', 'DRAFT', '{
  "dischargeRate": 0.2,
  "dischargeRateTolerance": 0.02,
  "startTemperatureC": { "minimum": 20, "maximum": 25 },
  "requires": ["DISCHARGE_CAPACITY", "DISCHARGE_ENERGY", "DISCHARGE_CURRENT", "CUTOFF_VOLTAGE", "TEMPERATURE_START", "TEMPERATURE_MAX"],
  "asksFor": ["CYCLE_COUNT"],
  "requiresUncertainty": ["DISCHARGE_CAPACITY"]
}') ON CONFLICT (code, version) DO NOTHING;
