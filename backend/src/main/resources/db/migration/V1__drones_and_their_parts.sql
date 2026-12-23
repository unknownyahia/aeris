-- Drones, their parts, and what happened to them. A part lies on a shelf or sits in one place of one drone, and never in two.

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- A kind of part. What the maker promises about a battery stands in `battery_model`.
CREATE TABLE component_type (
    id uuid PRIMARY KEY,
    type_code varchar(64) NOT NULL UNIQUE,
    name varchar(128) NOT NULL,
    category varchar(64) NOT NULL,
    manufacturer varchar(128),
    manufacturer_part_number varchar(128),
    description text
);

CREATE TABLE component_instance (
    id uuid PRIMARY KEY,
    public_code varchar(64) NOT NULL UNIQUE,
    component_type_id uuid NOT NULL CONSTRAINT fk_component_instance_type REFERENCES component_type (id),
    serial_number varchar(128),
    status varchar(32) NOT NULL CONSTRAINT ck_component_instance_status CHECK (status IN ('AVAILABLE', 'RETIRED')),
    created_at timestamptz NOT NULL,
    retired_at timestamptz
);

-- A kind of drone, and the places for parts that every drone of this kind has.
CREATE TABLE product_model (
    id uuid PRIMARY KEY,
    code varchar(64) NOT NULL,
    name varchar(160) NOT NULL,
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_product_model_code_ci ON product_model (lower(code));
CREATE TABLE product_slot_definition (
    product_model_id uuid NOT NULL CONSTRAINT fk_product_slot_product_model REFERENCES product_model (id),
    slot_code varchar(64) NOT NULL,
    display_name varchar(128) NOT NULL,
    expected_category varchar(64) NOT NULL,
    mandatory boolean NOT NULL,
    PRIMARY KEY (product_model_id, slot_code)
);

CREATE TABLE drone (
    id uuid PRIMARY KEY,
    product_model_id uuid NOT NULL CONSTRAINT fk_drone_product_model REFERENCES product_model (id),
    public_code varchar(64) NOT NULL,
    serial_number varchar(128) NOT NULL,
    status varchar(32) NOT NULL CONSTRAINT ck_drone_status CHECK (status IN ('REGISTERED', 'ACTIVE', 'RETIRED')),
    -- Grows with everything that happens to the drone, so two people never overwrite each other (If-Match).
    lifecycle_version bigint NOT NULL CONSTRAINT ck_drone_lifecycle_version CHECK (lifecycle_version >= 1),
    created_at timestamptz NOT NULL
);
CREATE UNIQUE INDEX uq_drone_public_code_ci ON drone (lower(public_code));
CREATE UNIQUE INDEX uq_drone_serial_number_ci ON drone (lower(serial_number));

-- ---------------------------------------------------------------------------------------------
-- Which part sat in which place, and from when to when. The database itself refuses one part in two places at the same time,
-- and two parts in one place.
CREATE TABLE component_installation (
    id uuid PRIMARY KEY,
    drone_id uuid NOT NULL CONSTRAINT fk_component_installation_drone REFERENCES drone (id),
    component_instance_id uuid NOT NULL CONSTRAINT fk_component_installation_component REFERENCES component_instance (id),
    slot_code varchar(64) NOT NULL,
    valid_from timestamptz NOT NULL,
    valid_to timestamptz,
    installed_lifecycle_version bigint NOT NULL CONSTRAINT ck_component_installation_version CHECK (installed_lifecycle_version >= 1),
    removed_lifecycle_version bigint,
    valid_range tstzrange GENERATED ALWAYS AS (tstzrange(valid_from, valid_to, '[)')) STORED,
    CONSTRAINT ck_component_installation_range CHECK (valid_to IS NULL OR valid_to > valid_from),
    CONSTRAINT ex_component_installation_component_overlap EXCLUDE USING gist (component_instance_id WITH =, valid_range WITH &&),
    CONSTRAINT ex_component_installation_slot_overlap EXCLUDE USING gist (drone_id WITH =, slot_code WITH =, valid_range WITH &&),
    -- The records below name an installation together with its drone, its place and its part, and all four have to fit.
    CONSTRAINT uq_component_installation_replacement_binding UNIQUE (id, drone_id, slot_code, component_instance_id)
);
CREATE UNIQUE INDEX uq_component_installation_current_component ON component_installation (component_instance_id) WHERE valid_to IS NULL;
CREATE UNIQUE INDEX uq_component_installation_current_slot ON component_installation (drone_id, slot_code) WHERE valid_to IS NULL;

-- What happened to a drone, in one row for each thing, numbered without a gap. What it was in detail stands in a table of its
-- own, which can only point to a row of the right kind.
CREATE TABLE lifecycle_event (
    id uuid PRIMARY KEY,
    drone_id uuid NOT NULL CONSTRAINT fk_lifecycle_event_drone REFERENCES drone (id),
    lifecycle_version bigint NOT NULL CONSTRAINT ck_lifecycle_event_version CHECK (lifecycle_version >= 1),
    event_type varchar(64) NOT NULL CONSTRAINT ck_lifecycle_event_type
        CHECK (event_type IN ('DRONE_REGISTERED', 'COMPONENT_INSTALLED', 'COMPONENT_REPLACED', 'COMPONENT_REMOVED', 'MAINTENANCE_RECORDED')),
    effective_at timestamptz NOT NULL,
    recorded_at timestamptz NOT NULL,
    actor_issuer text NOT NULL,
    actor_subject text NOT NULL,
    correlation_id uuid NOT NULL,
    CONSTRAINT uq_lifecycle_event_drone_version UNIQUE (drone_id, lifecycle_version),
    CONSTRAINT uq_lifecycle_event_replacement_binding UNIQUE (id, drone_id, event_type)
);

CREATE TABLE maintenance_event (
    lifecycle_event_id uuid PRIMARY KEY,
    drone_id uuid NOT NULL,
    event_type varchar(64) NOT NULL DEFAULT 'MAINTENANCE_RECORDED' CONSTRAINT ck_maintenance_event_type CHECK (event_type = 'MAINTENANCE_RECORDED'),
    component_installation_id uuid,
    component_instance_id uuid,
    slot_code varchar(64),
    maintenance_type varchar(64) NOT NULL CONSTRAINT ck_maintenance_type_nonblank CHECK (btrim(maintenance_type) <> '' AND maintenance_type = btrim(maintenance_type)),
    description text NOT NULL CONSTRAINT ck_maintenance_description_nonblank CHECK (btrim(description) <> ''),
    performed_at timestamptz NOT NULL,
    -- It is about the whole drone, or about one part in one place.
    CONSTRAINT ck_maintenance_target_completeness CHECK ((component_installation_id IS NULL AND component_instance_id IS NULL AND slot_code IS NULL)
        OR (component_installation_id IS NOT NULL AND component_instance_id IS NOT NULL AND slot_code IS NOT NULL)),
    CONSTRAINT fk_maintenance_event_lifecycle FOREIGN KEY (lifecycle_event_id, drone_id, event_type) REFERENCES lifecycle_event (id, drone_id, event_type),
    CONSTRAINT fk_maintenance_event_installation FOREIGN KEY (component_installation_id, drone_id, slot_code, component_instance_id)
        REFERENCES component_installation (id, drone_id, slot_code, component_instance_id)
);
CREATE INDEX ix_maintenance_event_component_history ON maintenance_event (component_installation_id, performed_at) WHERE component_installation_id IS NOT NULL;
CREATE INDEX ix_maintenance_event_drone ON maintenance_event (drone_id, lifecycle_event_id);

CREATE TABLE removal_event (
    lifecycle_event_id uuid PRIMARY KEY,
    drone_id uuid NOT NULL,
    event_type varchar(64) NOT NULL DEFAULT 'COMPONENT_REMOVED' CONSTRAINT ck_removal_event_type CHECK (event_type = 'COMPONENT_REMOVED'),
    slot_code varchar(64) NOT NULL,
    removed_component_instance_id uuid NOT NULL,
    removed_installation_id uuid NOT NULL UNIQUE,
    reason text,
    CONSTRAINT fk_removal_event_lifecycle FOREIGN KEY (lifecycle_event_id, drone_id, event_type) REFERENCES lifecycle_event (id, drone_id, event_type),
    CONSTRAINT fk_removal_event_installation FOREIGN KEY (removed_installation_id, drone_id, slot_code, removed_component_instance_id)
        REFERENCES component_installation (id, drone_id, slot_code, component_instance_id)
);
CREATE INDEX ix_removal_event_drone ON removal_event (drone_id, lifecycle_event_id);

CREATE TABLE replacement_event (
    lifecycle_event_id uuid PRIMARY KEY,
    drone_id uuid NOT NULL,
    event_type varchar(64) NOT NULL DEFAULT 'COMPONENT_REPLACED' CONSTRAINT ck_replacement_event_type CHECK (event_type = 'COMPONENT_REPLACED'),
    slot_code varchar(64) NOT NULL,
    removed_component_instance_id uuid NOT NULL,
    installed_component_instance_id uuid NOT NULL,
    removed_installation_id uuid NOT NULL UNIQUE,
    installed_installation_id uuid NOT NULL UNIQUE,
    reason text,
    CONSTRAINT ck_replacement_distinct_components CHECK (removed_component_instance_id <> installed_component_instance_id),
    CONSTRAINT ck_replacement_distinct_installations CHECK (removed_installation_id <> installed_installation_id),
    CONSTRAINT fk_replacement_lifecycle_event FOREIGN KEY (lifecycle_event_id, drone_id, event_type) REFERENCES lifecycle_event (id, drone_id, event_type),
    CONSTRAINT fk_replacement_old_installation FOREIGN KEY (removed_installation_id, drone_id, slot_code, removed_component_instance_id)
        REFERENCES component_installation (id, drone_id, slot_code, component_instance_id),
    CONSTRAINT fk_replacement_new_installation FOREIGN KEY (installed_installation_id, drone_id, slot_code, installed_component_instance_id)
        REFERENCES component_installation (id, drone_id, slot_code, component_instance_id)
);
CREATE INDEX ix_replacement_event_drone ON replacement_event (drone_id, lifecycle_event_id);
