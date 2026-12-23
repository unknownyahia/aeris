-- Which battery is this, exactly?

-- Facts about a battery model. Every value needs a source, see battery_model_source.
CREATE TABLE battery_model (
    component_type_id uuid PRIMARY KEY REFERENCES component_type (id),
    chemistry varchar(32) NOT NULL CHECK (chemistry IN ('LIPO', 'LIHV', 'LI_ION_NMC', 'LI_ION_NCA', 'LFP', 'SEMI_SOLID', 'OTHER')),
    cells_in_series smallint CHECK (cells_in_series BETWEEN 1 AND 200),
    nominal_voltage_v numeric(8, 3) NOT NULL CHECK (nominal_voltage_v > 0),
    minimum_voltage_v numeric(8, 3) CHECK (minimum_voltage_v > 0),
    maximum_voltage_v numeric(8, 3) CHECK (maximum_voltage_v > 0),
    rated_capacity_ah numeric(10, 4) NOT NULL CHECK (rated_capacity_ah > 0),
    rated_energy_wh numeric(12, 3) NOT NULL CHECK (rated_energy_wh > 0),
    mass_kg numeric(8, 3) NOT NULL CHECK (mass_kg > 0),
    maximum_discharge_a numeric(10, 3) CHECK (maximum_discharge_a > 0),
    expected_cycles integer CHECK (expected_cycles > 0),
    -- A lawyer confirms this class. UNKNOWN blocks the official passport export.
    eu_battery_class varchar(16) NOT NULL DEFAULT 'UNKNOWN' CHECK (eu_battery_class IN ('UNKNOWN', 'PORTABLE', 'INDUSTRIAL', 'LMT', 'EV', 'SLI')),
    -- Fields of the EU passport that have no column of their own. The keys are in build-kit/spec/BATTERY_PASSPORT_FIELDS.md.
    public_fields jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(public_fields) = 'object'),
    -- Only for people with a legitimate interest, such as repairers and recyclers.
    restricted_fields jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(restricted_fields) = 'object'),
    CHECK (minimum_voltage_v IS NULL OR maximum_voltage_v IS NULL OR minimum_voltage_v < maximum_voltage_v),
    -- Energy must fit voltage times capacity within 10 percent, which catches unit mistakes.
    CHECK (rated_energy_wh BETWEEN nominal_voltage_v * rated_capacity_ah * 0.9 AND nominal_voltage_v * rated_capacity_ah * 1.1)
);
-- Every change of a model stays readable. Results keep the rated capacity they were calculated with.
CREATE TABLE battery_model_history (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    component_type_id uuid NOT NULL REFERENCES component_type (id),
    changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    changed_by uuid REFERENCES person (id),
    before jsonb NOT NULL
);
CREATE FUNCTION keep_battery_model_history() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    IF NEW IS DISTINCT FROM OLD THEN INSERT INTO battery_model_history (component_type_id, changed_by, before) VALUES (OLD.component_type_id, app_person(), to_jsonb(OLD)); END IF;
    RETURN NULL;
END $$;
CREATE TRIGGER battery_model_changed AFTER UPDATE ON battery_model FOR EACH ROW EXECUTE FUNCTION keep_battery_model_history();
CREATE TRIGGER battery_model_history_keeps_history BEFORE UPDATE OR DELETE ON battery_model_history FOR EACH ROW EXECUTE FUNCTION refuse_history_change();
CREATE TABLE battery_model_source (
    component_type_id uuid NOT NULL REFERENCES battery_model (component_type_id),
    field varchar(64) NOT NULL,
    -- Which document, and the page: "Data sheet, page 2".
    document varchar(200) NOT NULL CHECK (btrim(document) <> ''),
    stated_as text NOT NULL,
    source_url text NOT NULL CHECK (source_url ~ '^https?://'),
    retrieved_on date NOT NULL,
    PRIMARY KEY (component_type_id, field)
);

-- Facts about one battery that never change with a test, and its status in the words of the EU rules.
CREATE TABLE battery_unit (
    component_instance_id uuid PRIMARY KEY REFERENCES component_instance (id),
    manufactured_month date CHECK (extract(day FROM manufactured_month) = 1),
    manufactured_place varchar(200),
    batch_code varchar(128),
    first_used_on date,
    eu_status varchar(16) NOT NULL DEFAULT 'ORIGINAL' CHECK (eu_status IN ('ORIGINAL', 'REPURPOSED', 'REUSED', 'REMANUFACTURED', 'WASTE')),
    changed_by uuid REFERENCES person (id),
    changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CHECK (first_used_on IS NULL OR manufactured_month IS NULL OR first_used_on >= manufactured_month)
);

-- A part can carry several numbers. They can be worn, replaced or used twice, and AERIS must be able to say so.
ALTER TABLE component_instance ADD CONSTRAINT uq_component_instance_type UNIQUE (id, component_type_id);
CREATE TABLE part_identifier (
    id uuid PRIMARY KEY,
    component_instance_id uuid NOT NULL,
    component_type_id uuid NOT NULL,
    scheme varchar(24) NOT NULL CHECK (scheme IN ('MAKER_SERIAL', 'ELECTRONICS_ID', 'GS1_DIGITAL_LINK', 'OTHER')),
    value varchar(256) NOT NULL CHECK (value = btrim(value) AND value <> ''),
    status varchar(16) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'UNREADABLE', 'REPLACED', 'DISPUTED')),
    note text,
    recorded_by uuid REFERENCES person (id),
    recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    ended_at timestamptz,
    FOREIGN KEY (component_instance_id, component_type_id) REFERENCES component_instance (id, component_type_id),
    CHECK ((status IN ('REPLACED', 'UNREADABLE')) = (ended_at IS NOT NULL)),
    CHECK (status = 'ACTIVE' OR note IS NOT NULL)
);
-- The same number twice on the same model is refused as ACTIVE. Record the second one as DISPUTED, with a note.
CREATE UNIQUE INDEX uq_part_identifier_active ON part_identifier (component_type_id, scheme, lower(value)) WHERE status = 'ACTIVE';
CREATE INDEX ix_part_identifier_lookup ON part_identifier (lower(value));

-- The code on the sticker: 26 characters, random, so nobody can guess the next one.
CREATE TABLE part_label (
    token char(26) PRIMARY KEY CHECK (token ~ '^[0-9A-HJKMNP-TV-Z]{26}$'),
    component_instance_id uuid NOT NULL REFERENCES component_instance (id),
    created_by uuid NOT NULL REFERENCES person (id),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    voided_at timestamptz,
    void_reason text,
    CHECK ((voided_at IS NULL) = (void_reason IS NULL))
);
CREATE INDEX ix_part_label_part ON part_label (component_instance_id);

ALTER TABLE battery_unit ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON battery_unit FOR SELECT USING (component_instance_id IN (SELECT my_parts()));
CREATE POLICY add ON battery_unit FOR INSERT WITH CHECK (component_instance_id IN (SELECT my_testable_parts()));
CREATE POLICY change ON battery_unit FOR UPDATE USING (component_instance_id IN (SELECT my_testable_parts()));
ALTER TABLE part_identifier ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON part_identifier FOR SELECT USING (component_instance_id IN (SELECT my_parts()) OR component_instance_id IN (SELECT known_parts()));
CREATE POLICY add ON part_identifier FOR INSERT WITH CHECK (component_instance_id IN (SELECT my_testable_parts()));
CREATE POLICY change ON part_identifier FOR UPDATE USING (component_instance_id IN (SELECT my_testable_parts()));
ALTER TABLE part_label ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON part_label FOR SELECT USING (component_instance_id IN (SELECT my_parts()));
CREATE POLICY add ON part_label FOR INSERT WITH CHECK (component_instance_id IN (SELECT my_testable_parts()));
CREATE POLICY change ON part_label FOR UPDATE USING (component_instance_id IN (SELECT my_testable_parts()));

-- What anyone may see after scanning a label. Only model-level facts: the health and history of one battery
-- are for people with a legitimate interest (EU Batteries Regulation, Annex XIII, points 1 and 4).
CREATE FUNCTION public_passport(label char(26)) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT jsonb_strip_nulls(jsonb_build_object(
        'partCode', p.public_code, 'type', t.name, 'maker', t.manufacturer, 'partNumber', t.manufacturer_part_number, 'category', t.category,
        'chemistry', m.chemistry, 'nominalVoltageV', trim_scale(m.nominal_voltage_v), 'minimumVoltageV', trim_scale(m.minimum_voltage_v),
        'maximumVoltageV', trim_scale(m.maximum_voltage_v), 'ratedCapacityAh', trim_scale(m.rated_capacity_ah), 'ratedEnergyWh', trim_scale(m.rated_energy_wh),
        'massKg', trim_scale(m.mass_kg), 'expectedCycles', m.expected_cycles, 'modelFields', nullif(m.public_fields, '{}'), 'retired', (p.status = 'RETIRED')))
    FROM part_label l JOIN component_instance p ON p.id = l.component_instance_id JOIN component_type t ON t.id = p.component_type_id
    LEFT JOIN battery_model m ON m.component_type_id = t.id
    WHERE l.token = label AND l.voided_at IS NULL
$$;
