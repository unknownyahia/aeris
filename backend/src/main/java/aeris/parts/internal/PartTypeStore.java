package aeris.parts.internal;

import aeris.identity.api.PersonShort;
import aeris.parts.api.BatteryModel;
import aeris.parts.api.BatteryModel.Change;
import aeris.parts.api.BatteryModel.SourcedValue;
import aeris.parts.api.ModelFacts.EuField;
import aeris.parts.api.PartType;
import aeris.parts.api.PartType.Whose;
import aeris.parts.api.PublicFields;
import aeris.parts.api.RestrictedFields;
import aeris.parts.domain.ModelHistory;
import aeris.parts.domain.PassportFields;
import aeris.shared.Refusal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** Models of parts in the database. The row rules decide which ones exist for this organisation. */
@Repository
public class PartTypeStore {
    private static final String TYPE =
            """
            WITH known AS MATERIALIZED (SELECT known_part_types() AS id)
            SELECT t.id, t.type_code, t.name, t.category, t.manufacturer, t.manufacturer_part_number, t.version,
                   CASE WHEN t.organisation_id IS NULL THEN 'SHARED' WHEN t.organisation_id = app_organisation() THEN 'YOURS' ELSE 'OTHER' END AS whose,
                   t.organisation_id = app_organisation() OR t.id IN (SELECT id FROM known) AS interest,
                   coalesce(u.parts, 0) AS in_use,
                   m.component_type_id IS NOT NULL AS described, m.chemistry, m.cells_in_series, trim_scale(m.nominal_voltage_v) AS nominal,
                   trim_scale(m.minimum_voltage_v) AS minimum, trim_scale(m.maximum_voltage_v) AS maximum, trim_scale(m.rated_capacity_ah) AS capacity,
                   trim_scale(m.rated_energy_wh) AS energy, trim_scale(m.mass_kg) AS mass, trim_scale(m.maximum_discharge_a) AS discharge,
                   m.expected_cycles, m.eu_battery_class, m.public_fields::text, m.restricted_fields::text,
                   ARRAY(SELECT DISTINCT d.kind FROM model_document d JOIN stored_file f ON f.id = d.file_id AND f.removed_at IS NULL WHERE d.component_type_id = t.id AND d.removed_at IS NULL AND d.access_level = 'PUBLIC') AS documents,
                   ARRAY(SELECT DISTINCT d.kind FROM model_document d JOIN stored_file f ON f.id = d.file_id AND f.removed_at IS NULL WHERE d.component_type_id = t.id AND d.removed_at IS NULL AND d.access_level <> 'PUBLIC') AS files,
                   (SELECT coalesce(jsonb_agg(jsonb_build_object('field', s.field, 'document', s.document, 'statedAs', s.stated_as,
                                                                'url', nullif(s.source_url, ''), 'readOn', s.retrieved_on) ORDER BY s.field), '[]')
                      FROM battery_model_source s WHERE s.component_type_id = t.id)::text AS sources
              FROM component_type t LEFT JOIN battery_model m ON m.component_type_id = t.id LEFT JOIN my_parts_by_type() u ON u.component_type_id = t.id
            """;

    private static final BatteryModel UNKNOWN =
            new BatteryModel(
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    BatteryModel.BatteryClass.UNKNOWN,
                    null,
                    null,
                    List.of(),
                    null,
                    null);

    /** Who and what a model is, besides the facts of a battery. */
    public record Names(String code, String name, String maker, String makerPartNumber) {}

    private final JdbcClient jdbc;
    private final ObjectMapper json;

    PartTypeStore(JdbcClient jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    public List<PartType> list(String category, String afterName, UUID afterId, int limit) {
        return jdbc.sql(
                        TYPE
                                + """
                                 WHERE (CAST(:category AS text) IS NULL OR t.category = :category)
                                   AND (CAST(:name AS text) IS NULL OR (lower(t.name), t.id) > (:name, CAST(:id AS uuid)))
                                 ORDER BY lower(t.name), t.id LIMIT :limit
                                """)
                .param("category", category)
                .param("name", afterName)
                .param("id", afterId)
                .param("limit", limit)
                .query((row, n) -> read(row, null))
                .list();
    }

    public Optional<PartType> find(UUID id) {
        List<Change> changes = changes(id);
        return jdbc.sql(TYPE + " WHERE t.id = ?")
                .param(id)
                .query((row, n) -> read(row, changes))
                .optional();
    }

    /** What the EU asks of this model, and what is there. Nothing is, when nobody has entered its facts. */
    public List<EuField> euFields(UUID id) {
        return jdbc.sql(TYPE + " WHERE t.id = ?")
                .param(id)
                .query((row, n) ->
                        PassportFields.all(
                                asked(row, row.getBoolean("described") ? facts(row) : UNKNOWN)))
                .optional()
                .orElseThrow(() -> Refusal.notFound("This part type"));
    }

    /** Is there already a model with this code in the own list? `except` is the model that gets changed. */
    public boolean codeIsTaken(String code, UUID except) {
        return jdbc.sql(
                        "SELECT EXISTS (SELECT 1 FROM component_type WHERE organisation_id = app_organisation() AND lower(type_code) = lower(btrim(?)) AND id IS DISTINCT FROM ?::uuid)")
                .params(Arrays.asList(code, except))
                .query(Boolean.class)
                .single();
    }

    /** The version now. Whoever asks holds the model until the end of the transaction, so changes come one by one. */
    public long lock(UUID id) {
        return jdbc.sql("SELECT version FROM component_type WHERE id = ? FOR UPDATE")
                .param(id)
                .query(Long.class)
                .single();
    }

    public void insert(UUID id, String category, Names names, UUID organisation, UUID person) {
        jdbc.sql(
                        """
                        INSERT INTO component_type (id, type_code, name, category, manufacturer, manufacturer_part_number, organisation_id, created_by)
                        VALUES (?, btrim(?), btrim(?), ?, btrim(?), nullif(btrim(?), ''), ?, ?)
                        """)
                .params(
                        Arrays.asList(
                                id,
                                names.code(),
                                names.name(),
                                category,
                                names.maker(),
                                names.makerPartNumber(),
                                organisation,
                                person))
                .update();
    }

    /** Comes after `save`: the history then still finds the old names. */
    public void rename(UUID id, Names names) {
        jdbc.sql(
                        """
                        UPDATE component_type SET type_code = btrim(?), name = btrim(?), manufacturer = btrim(?), manufacturer_part_number = nullif(btrim(?), ''),
                               version = version + 1 WHERE id = ?
                        """)
                .params(
                        Arrays.asList(
                                names.code(),
                                names.name(),
                                names.maker(),
                                names.makerPartNumber(),
                                id))
                .update();
    }

    /** The facts first and the sources after them. The database keeps what was there before the first of the two. */
    public void save(UUID id, BatteryModel model) {
        jdbc.sql(
                        """
                        INSERT INTO battery_model (component_type_id, chemistry, cells_in_series, nominal_voltage_v, minimum_voltage_v, maximum_voltage_v,
                               rated_capacity_ah, rated_energy_wh, mass_kg, maximum_discharge_a, expected_cycles, eu_battery_class, public_fields, restricted_fields)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?::jsonb)
                        ON CONFLICT (component_type_id) DO UPDATE SET chemistry = excluded.chemistry, cells_in_series = excluded.cells_in_series,
                               nominal_voltage_v = excluded.nominal_voltage_v, minimum_voltage_v = excluded.minimum_voltage_v,
                               maximum_voltage_v = excluded.maximum_voltage_v, rated_capacity_ah = excluded.rated_capacity_ah,
                               rated_energy_wh = excluded.rated_energy_wh, mass_kg = excluded.mass_kg, maximum_discharge_a = excluded.maximum_discharge_a,
                               expected_cycles = excluded.expected_cycles, eu_battery_class = excluded.eu_battery_class,
                               public_fields = excluded.public_fields, restricted_fields = excluded.restricted_fields, saved_at = clock_timestamp()
                        """)
                .params(
                        Arrays.asList(
                                id,
                                model.chemistry() == null ? null : model.chemistry().name(),
                                model.cellsInSeries(),
                                model.nominalVoltageV(),
                                model.minimumVoltageV(),
                                model.maximumVoltageV(),
                                model.ratedCapacityAh(),
                                model.ratedEnergyWh(),
                                model.massKg(),
                                model.maximumDischargeA(),
                                model.expectedCycles(),
                                model.euBatteryClass().name(),
                                model.publicFields() == null
                                        ? "{}"
                                        : json.writeValueAsString(model.publicFields()),
                                model.restrictedFields() == null
                                        ? "{}"
                                        : json.writeValueAsString(model.restrictedFields())))
                .update();
        jdbc.sql("DELETE FROM battery_model_source WHERE component_type_id = ?").param(id).update();
        jdbc.sql(
                        """
                        INSERT INTO battery_model_source (component_type_id, field, document, stated_as, source_url, retrieved_on)
                        SELECT ?, s.field, btrim(s.document), btrim(s."statedAs"), coalesce(s.url, ''), s."readOn"
                          FROM jsonb_to_recordset(?::jsonb) AS s (field text, document text, "statedAs" text, url text, "readOn" date)
                        """)
                .params(id, json.writeValueAsString(model.sources()))
                .update();
    }

    private PartType read(ResultSet row, List<Change> changes) throws SQLException {
        String maker = row.getString("manufacturer");
        String partNumber = row.getString("manufacturer_part_number");
        BatteryModel facts = null;
        if (row.getBoolean("described")) {
            BatteryModel all = facts(row);
            facts =
                    all.with(
                            PassportFields.of(asked(row, all)),
                            changes,
                            row.getBoolean("interest"));
        }
        return new PartType(
                row.getObject("id", UUID.class),
                row.getString("type_code"),
                row.getString("name"),
                row.getString("category"),
                maker == null ? "" : maker,
                partNumber,
                row.getInt("in_use"),
                Whose.valueOf(row.getString("whose")),
                row.getInt("version"),
                facts);
    }

    private static PassportFields.Model asked(ResultSet row, BatteryModel facts)
            throws SQLException {
        return new PassportFields.Model(
                row.getString("manufacturer"),
                row.getString("manufacturer_part_number"),
                facts,
                words(row, "documents"),
                words(row, "files"));
    }

    private static Set<String> words(ResultSet row, String column) throws SQLException {
        return Set.of((String[]) row.getArray(column).getArray());
    }

    private BatteryModel facts(ResultSet row) throws SQLException {
        String chemistry = row.getString("chemistry");
        String open = row.getString("public_fields");
        String restricted = row.getString("restricted_fields");
        return new BatteryModel(
                chemistry == null ? null : BatteryModel.Chemistry.valueOf(chemistry),
                row.getObject("cells_in_series", Integer.class),
                row.getBigDecimal("nominal"),
                row.getBigDecimal("minimum"),
                row.getBigDecimal("maximum"),
                row.getBigDecimal("capacity"),
                row.getBigDecimal("energy"),
                row.getBigDecimal("mass"),
                row.getBigDecimal("discharge"),
                row.getObject("expected_cycles", Integer.class),
                BatteryModel.BatteryClass.valueOf(row.getString("eu_battery_class")),
                open.equals("{}") ? null : json.readValue(open, PublicFields.class),
                restricted.equals("{}") ? null : json.readValue(restricted, RestrictedFields.class),
                json.readValue(
                        row.getString("sources"), new TypeReference<List<SourcedValue>>() {}),
                null,
                null);
    }

    /** What the model said before, the newest change first. */
    private List<Change> changes(UUID id) {
        record Before(Instant at, PersonShort person, JsonNode state) {}
        List<Before> kept =
                jdbc.sql(
                                """
                                SELECT h.changed_at, p.id, p.display_name, h.before::text FROM battery_model_history h LEFT JOIN person p ON p.id = h.changed_by
                                 WHERE h.component_type_id = ? ORDER BY h.id DESC LIMIT 50
                                """)
                        .param(id)
                        .query((row, n) ->
                                new Before(
                                        row.getTimestamp(1).toInstant(),
                                        row.getString(3) == null
                                                ? null
                                                : new PersonShort(
                                                        row.getObject(2, UUID.class),
                                                        row.getString(3)),
                                        json.readTree(row.getString(4))))
                        .list();
        if (kept.isEmpty()) return List.of();
        JsonNode after =
                json.readTree(
                        jdbc.sql(
                                        """
                                        SELECT (to_jsonb(m) || jsonb_build_object(
                                                'type', jsonb_build_object('code', t.type_code, 'name', t.name, 'maker', t.manufacturer, 'makerPartNumber', t.manufacturer_part_number),
                                                'sources', (SELECT coalesce(jsonb_agg(to_jsonb(s) - 'component_type_id' ORDER BY s.field), '[]') FROM battery_model_source s WHERE s.component_type_id = t.id)))::text
                                          FROM battery_model m JOIN component_type t ON t.id = m.component_type_id WHERE t.id = ?
                                        """)
                                .param(id)
                                .query(String.class)
                                .single());
        List<Change> changes = new ArrayList<>();
        for (Before before : kept) {
            var fields = ModelHistory.changed(before.state(), after);
            if (!fields.isEmpty()) changes.add(new Change(before.at(), before.person(), fields));
            after = before.state();
        }
        return changes;
    }
}
