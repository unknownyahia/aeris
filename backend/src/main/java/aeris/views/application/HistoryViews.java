package aeris.views.application;

import aeris.identity.api.Access;
import aeris.identity.api.OrganisationShort;
import aeris.identity.api.Permission;
import aeris.identity.api.PersonShort;
import aeris.shared.Page;
import aeris.shared.Refusal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/**
 * Everything that happened to a drone or a part, and whether anybody changed it behind the back of AERIS. And what is
 * different in the organisation around them.
 */
@Service
public class HistoryViews {
    public record Short(UUID id, String code) {}

    public record Entry(
            UUID id,
            Instant at,
            String type,
            String text,
            Short drone,
            Short part,
            OrganisationShort organisation,
            PersonShort person,
            Long sealPosition) {}

    /** @param record what kind of record it is, in plain words */
    public record Problem(long position, String record, String problem) {}

    public record Integrity(
            boolean intact,
            long records,
            List<Problem> problems,
            Instant checkedAt,
            Instant lastOutsideCheckpoint) {}

    /**
     * Every branch names the same columns: id, at, type, table and record of the seal, drone, part, organisation, person,
     * and the facts for the sentence. The row rules decide what each reader gets to see.
     */
    private static final String PART =
            """
            past AS (
                SELECT c.*, lag(c.owner_organisation_id) OVER w AS owner_before, lag(c.holder_organisation_id) OVER w AS holder_before, row_number() OVER w AS n
                  FROM past_of_part(:id) c WINDOW w AS (ORDER BY c.valid_from)),
            line AS (
                SELECT c.id, c.valid_from AS at,
                       CASE WHEN c.valid_from = p.created_at THEN 'REGISTERED' WHEN c.owner_organisation_id IS DISTINCT FROM c.owner_before AND c.n > 1 THEN 'OWNER_CHANGED' ELSE 'HOLDER_CHANGED' END AS type,
                       CASE WHEN c.valid_from = p.created_at THEN 'component_instance' ELSE 'part_custody' END AS source, CASE WHEN c.valid_from = p.created_at THEN p.id ELSE c.id END AS record, NULL::uuid AS drone, coalesce(c.owner_before, c.owner_organisation_id) AS organisation, c.recorded_by AS person,
                       jsonb_build_object('to', organisation_name(CASE WHEN c.owner_organisation_id IS DISTINCT FROM c.owner_before AND c.n > 1 THEN c.owner_organisation_id ELSE c.holder_organisation_id END),
                                          'from', organisation_name(c.holder_before), 'back', c.holder_organisation_id = c.owner_organisation_id AND c.n > 1, 'reason', c.reason, 'without', p.no_number_reason,
                                          'numbers', f.numbers, 'twice', f.twice) AS facts
                  FROM past c JOIN component_instance p ON p.id = :id
                  LEFT JOIN LATERAL (SELECT string_agg(n.value, ', ' ORDER BY n.scheme DESC) AS numbers,
                                            string_agg(coalesce(x.was_note, n.note), '. ') FILTER (WHERE coalesce(x.was, n.status) = 'DISPUTED') AS twice
                                       FROM part_identifier n LEFT JOIN LATERAL (SELECT w.was, w.was_note FROM part_identifier_change w WHERE w.part_identifier_id = n.id ORDER BY w.changed_at LIMIT 1) x ON true
                                      WHERE n.component_instance_id = p.id AND n.recorded_at = p.created_at AND n.scheme <> 'OWN_CODE') f ON true
                UNION ALL
                SELECT i.id, i.valid_from, 'COMPONENT_INSTALLED', 'component_installation', i.id, i.drone_id, c.owner_organisation_id, w.id, jsonb_build_object('drone', d.public_code)
                  FROM installations_of_part(:id) i LEFT JOIN drone d ON d.id = i.drone_id LEFT JOIN lifecycle_event e ON e.drone_id = i.drone_id AND e.lifecycle_version = i.installed_lifecycle_version
                  LEFT JOIN person w ON w.issuer = e.actor_issuer AND w.subject = e.actor_subject LEFT JOIN past c ON i.valid_from >= c.valid_from AND (c.valid_to IS NULL OR i.valid_from < c.valid_to)
                UNION ALL
                SELECT substr(sha256_hex(i.id || 'out'), 1, 32)::uuid, i.valid_to, 'COMPONENT_REMOVED', 'component_installation', i.id, i.drone_id, c.owner_organisation_id, w.id,
                       jsonb_build_object('drone', d.public_code, 'reason', coalesce(r.reason, o.reason))
                  FROM installations_of_part(:id) i LEFT JOIN drone d ON d.id = i.drone_id LEFT JOIN lifecycle_event e ON e.drone_id = i.drone_id AND e.lifecycle_version = i.removed_lifecycle_version
                  LEFT JOIN person w ON w.issuer = e.actor_issuer AND w.subject = e.actor_subject LEFT JOIN replacement_event r ON r.removed_installation_id = i.id
                  LEFT JOIN removal_event o ON o.removed_installation_id = i.id LEFT JOIN past c ON i.valid_to >= c.valid_from AND (c.valid_to IS NULL OR i.valid_to < c.valid_to)
                 WHERE i.valid_to IS NOT NULL
                UNION ALL
                SELECT * FROM test
                UNION ALL
                SELECT x.id, x.decided_at, 'DECIDED', 'decision', x.id, NULL, x.organisation_id, x.decided_by, jsonb_build_object('route', x.route, 'reason', x.reason)
                  FROM decision x WHERE x.component_instance_id = :id
                UNION ALL
                SELECT y.id, y.recorded_at, 'OUTCOME', 'decision_outcome', y.id, NULL, x.organisation_id, y.recorded_by, jsonb_build_object('outcome', y.outcome, 'reason', y.note)
                  FROM decision x JOIN decision_outcome y ON y.decision_id = x.id WHERE x.component_instance_id = :id
                UNION ALL
                SELECT y.id, y.written_at, 'OPINION', 'decision_opinion', y.id, NULL, y.organisation_id, y.written_by, jsonb_build_object('route', y.route, 'reason', y.opinion)
                  FROM decision_opinion y WHERE y.component_instance_id = :id
                UNION ALL
                SELECT n.id, n.recorded_at, 'NUMBER_RECORDED', 'part_identifier', n.id, NULL, c.owner_organisation_id, n.recorded_by,
                       jsonb_build_object('number', n.value, 'scheme', n.scheme, 'reason', CASE WHEN coalesce(f.was, n.status) = 'DISPUTED' THEN CASE WHEN f.id IS NULL THEN n.note ELSE f.was_note END END)
                  FROM part_identifier n JOIN component_instance p ON p.id = n.component_instance_id LEFT JOIN past c ON n.recorded_at >= c.valid_from AND (c.valid_to IS NULL OR n.recorded_at < c.valid_to)
                  LEFT JOIN LATERAL (SELECT x.* FROM part_identifier_change x WHERE x.part_identifier_id = n.id ORDER BY x.changed_at LIMIT 1) f ON true
                 WHERE n.component_instance_id = :id AND n.scheme <> 'OWN_CODE' AND n.recorded_at <> p.created_at
                UNION ALL
                SELECT x.id, x.changed_at, 'NUMBER_CHANGED', 'part_identifier_change', x.id, NULL, c.owner_organisation_id, x.changed_by, jsonb_build_object('number', n.value, 'status', x.status, 'reason', x.note)
                  FROM part_identifier_change x JOIN part_identifier n ON n.id = x.part_identifier_id LEFT JOIN past c ON x.changed_at >= c.valid_from AND (c.valid_to IS NULL OR x.changed_at < c.valid_to)
                 WHERE x.component_instance_id = :id
                UNION ALL
                SELECT l.id, l.voided_at, 'LABEL_REPLACED', 'part_label', l.id, NULL, c.owner_organisation_id, l.voided_by, jsonb_build_object('reason', l.void_reason)
                  FROM part_label l LEFT JOIN past c ON l.voided_at >= c.valid_from AND (c.valid_to IS NULL OR l.voided_at < c.valid_to) WHERE l.component_instance_id = :id AND l.voided_at IS NOT NULL
                UNION ALL
                SELECT n.id, n.recorded_at, 'CODE_CHANGED', 'part_identifier', n.id, NULL, c.owner_organisation_id, n.recorded_by, jsonb_build_object('code', n.value)
                  FROM part_identifier n LEFT JOIN past c ON n.recorded_at >= c.valid_from AND (c.valid_to IS NULL OR n.recorded_at < c.valid_to) WHERE n.component_instance_id = :id AND n.scheme = 'OWN_CODE'
                UNION ALL
                SELECT x.id, x.changed_at, 'ELECTRONICS_REPLACED', 'electronics_change', x.id, NULL, x.organisation_id, x.recorded_by, jsonb_build_object('cycles', x.cycles_before, 'exact', x.cycles_are_exact, 'reason', x.note)
                  FROM electronics_change x WHERE x.component_instance_id = :id
                UNION ALL
                SELECT h.id, h.changed_at, 'FACTS_CHANGED', 'battery_unit_history', h.id, NULL, c.owner_organisation_id, h.changed_by, jsonb_build_object('changes', h.changes)
                  FROM battery_unit_history h JOIN component_instance p ON p.id = h.component_instance_id LEFT JOIN past c ON h.changed_at >= c.valid_from AND (c.valid_to IS NULL OR h.changed_at < c.valid_to)
                 WHERE h.component_instance_id = :id AND h.changed_at <> p.created_at
                UNION ALL
                SELECT g.id, g.valid_from, 'SHARED', NULL, NULL, NULL, g.grantor_organisation_id, g.granted_by,
                       jsonb_build_object('to', organisation_name(g.grantee_organisation_id), 'until', to_char(g.valid_to AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'reason', g.purpose)
                  FROM access_grant g WHERE g.component_instance_id = :id AND g.grantor_organisation_id = app_organisation()
                UNION ALL
                SELECT substr(sha256_hex(g.id || 'end'), 1, 32)::uuid, g.revoked_at, 'SHARING_ENDED', NULL, NULL, NULL, g.grantor_organisation_id, g.revoked_by, jsonb_build_object('to', organisation_name(g.grantee_organisation_id))
                  FROM access_grant g WHERE g.component_instance_id = :id AND g.grantor_organisation_id = app_organisation() AND g.revoked_at IS NOT NULL
                UNION ALL
                SELECT p.id, p.retired_at, 'RETIRED', NULL, NULL, NULL, c.owner_organisation_id, NULL, '{}'
                  FROM component_instance p LEFT JOIN past c ON p.retired_at >= c.valid_from AND (c.valid_to IS NULL OR p.retired_at < c.valid_to) WHERE p.id = :id AND p.retired_at IS NOT NULL)
            """;

    private static final String DRONE =
            """
            past AS (SELECT c.*, row_number() OVER (ORDER BY c.valid_from) AS n FROM past_of_drone(:id) c),
            line AS (
                SELECT e.id, e.effective_at AS at, e.event_type AS type, 'lifecycle_event' AS source, e.id AS record, e.drone_id AS drone, c.owner_organisation_id AS organisation, w.id AS person,
                       jsonb_build_object('slot', s.display_name, 'in', coalesce(new.public_code, i_part.public_code), 'out', coalesce(old.public_code, o_part.public_code),
                                          'reason', coalesce(r.reason, o.reason), 'description', m.description) AS facts, coalesce(new.id, i_part.id, o_part.id, m.component_instance_id) AS part
                  FROM lifecycle_event e JOIN drone d ON d.id = e.drone_id
                  LEFT JOIN past c ON e.effective_at >= c.valid_from AND (c.valid_to IS NULL OR e.effective_at < c.valid_to)
                  LEFT JOIN person w ON w.issuer = e.actor_issuer AND w.subject = e.actor_subject
                  LEFT JOIN replacement_event r ON r.lifecycle_event_id = e.id LEFT JOIN removal_event o ON o.lifecycle_event_id = e.id LEFT JOIN maintenance_event m ON m.lifecycle_event_id = e.id
                  LEFT JOIN component_installation i ON e.event_type = 'COMPONENT_INSTALLED' AND i.drone_id = e.drone_id AND i.installed_lifecycle_version = e.lifecycle_version
                  LEFT JOIN component_instance new ON new.id = r.installed_component_instance_id LEFT JOIN component_instance old ON old.id = r.removed_component_instance_id
                  LEFT JOIN component_instance i_part ON i_part.id = i.component_instance_id LEFT JOIN component_instance o_part ON o_part.id = o.removed_component_instance_id
                  LEFT JOIN product_slot_definition s ON s.product_model_id = d.product_model_id AND s.slot_code = coalesce(r.slot_code, o.slot_code, i.slot_code)
                 WHERE e.drone_id = :id
                UNION ALL
                SELECT c.id, c.valid_from, 'OWNER_CHANGED', 'drone_custody', c.id, :id, b.owner_organisation_id, NULL, jsonb_build_object('to', organisation_name(c.owner_organisation_id)), NULL
                  FROM past c JOIN past b ON b.n = c.n - 1 WHERE b.owner_organisation_id <> c.owner_organisation_id
                UNION ALL
                SELECT x.id, x.changed_at, 'DRONE_' || x.kind, 'drone_change', x.id, x.drone_id, x.organisation_id, x.changed_by, jsonb_build_object('before', x.before, 'after', x.after, 'reason', x.reason), NULL
                  FROM drone_change x WHERE x.drone_id = :id
                UNION ALL
                SELECT t.*, coalesce((SELECT e.component_instance_id FROM evidence e WHERE e.id = t.id), (SELECT w.component_instance_id FROM evidence_withdrawal w WHERE w.id = t.id)) FROM test t)
            """;

    /** The tests of a part, or of all parts while they were in a drone. */
    private static final String TESTS =
            """
            WITH test AS (
                SELECT e.id, CASE WHEN e.corrects_evidence_id IS NULL THEN e.observed_at ELSE e.recorded_at END AS at, e.kind AS type, 'evidence' AS source, e.id AS record, e.drone_id AS drone,
                       e.organisation_id AS organisation, e.recorded_by AS person,
                       jsonb_build_object('part', p.public_code, 'value', trim_scale(v.value), 'uncertainty', trim_scale(v.uncertainty), 'unit', u.unit, 'note', e.note, 'reason', e.correction_reason,
                           'percent', (SELECT a.capacity_retention * 100 FROM part_assessment_evidence x JOIN part_assessment a ON a.id = x.assessment_id WHERE x.evidence_id = e.id ORDER BY a.assessed_at DESC LIMIT 1),
                           'corrects', (SELECT to_char(b.observed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM evidence b WHERE b.id = e.corrects_evidence_id),
                           'corrected', EXISTS (SELECT 1 FROM evidence n WHERE n.corrects_evidence_id = e.id),
                           'withdrawn', EXISTS (SELECT 1 FROM evidence_withdrawal n WHERE n.evidence_id = e.id),
                           'simulated', e.basis = 'SIMULATED',
                           'minutes', (SELECT x.value FROM evidence_value x WHERE x.evidence_id = e.id AND x.property_code = 'FLIGHT_TIME'),
                           'charge', (SELECT x.value FROM evidence_value x WHERE x.evidence_id = e.id AND x.property_code = 'CHARGE_USED')) AS facts
                  FROM evidence e JOIN component_instance p ON p.id = e.component_instance_id
                  LEFT JOIN evidence_value v ON v.evidence_id = e.id AND v.property_code = CASE e.kind WHEN 'CAPACITY_TEST' THEN 'DISCHARGE_CAPACITY' WHEN 'RESISTANCE_TEST' THEN 'PACK_RESISTANCE' END
                  LEFT JOIN evidence_property u ON u.code = v.property_code
                 WHERE {whose} = :id
                UNION ALL
                SELECT w.id, w.withdrawn_at, 'TEST_TAKEN_BACK', 'evidence_withdrawal', w.id, e.drone_id, w.organisation_id, w.withdrawn_by,
                       jsonb_build_object('part', p.public_code, 'of', to_char(e.observed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'kind', e.kind, 'reason', w.reason,
                           'moved', (SELECT q.public_code FROM evidence m JOIN component_instance q ON q.id = m.component_instance_id WHERE m.id = w.moved_to_evidence_id))
                  FROM evidence_withdrawal w JOIN evidence e ON e.id = w.evidence_id JOIN component_instance p ON p.id = e.component_instance_id
                 WHERE {whose} = :id),
            """;

    /**
     * People, names, devices and models of an organisation. Some of them keep their past in their own rows, and what would
     * have been written over stands in setting_change. What happens to a battery or a drone is not repeated here.
     */
    private static final String ORGANISATION =
            """
            WITH change AS (
                SELECT s.id, s.changed_at AS at, s.changed_by AS person,
                       jsonb_build_object('about', s.about, 'field', s.field, 'before', s.before, 'after', s.after, 'name', CASE s.about
                           WHEN 'FLEET' THEN (SELECT f.name FROM fleet f WHERE f.id = s.about_id) WHEN 'DEVICE' THEN (SELECT v.name FROM evidence_source v WHERE v.id = s.about_id)
                           WHEN 'DRONE_MODEL' THEN (SELECT concat_ws(' ', m.maker, m.name) FROM product_model m WHERE m.id = s.about_id) END) AS facts
                  FROM setting_change s WHERE s.organisation_id = :id AND s.about <> 'TO_DO'
                UNION ALL -- who came, and who got another role; nobody invited the one who made the organisation
                SELECT m.id, m.granted_at, coalesce(m.granted_by, m.person_id), jsonb_build_object('field', 'ROLE', 'name', p.display_name, 'before', o.role, 'after', m.role)
                  FROM membership m JOIN person p ON p.id = m.person_id LEFT JOIN membership o ON o.id = m.follows WHERE m.organisation_id = :id AND m.role IS DISTINCT FROM o.role
                UNION ALL -- who left
                SELECT substr(sha256_hex(m.id || 'end'), 1, 32)::uuid, m.ended_at, m.ended_by, jsonb_build_object('field', 'ROLE', 'name', p.display_name, 'before', m.role)
                  FROM membership m JOIN person p ON p.id = m.person_id
                 WHERE m.organisation_id = :id AND m.ended_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM membership n WHERE n.follows = m.id)
                UNION ALL -- who sees other fleets now; without one, a person sees all of them
                SELECT substr(sha256_hex(m.id || 'fleets'), 1, 32)::uuid, m.granted_at, m.granted_by, jsonb_build_object('field', 'FLEETS', 'name', p.display_name, 'before', b.names, 'after', a.names)
                  FROM membership m JOIN person p ON p.id = m.person_id
                  CROSS JOIN LATERAL (SELECT string_agg(f.name, ', ' ORDER BY f.name) AS names FROM membership_fleet x JOIN fleet f ON f.id = x.fleet_id WHERE x.membership_id = m.follows) b
                  CROSS JOIN LATERAL (SELECT string_agg(f.name, ', ' ORDER BY f.name) AS names FROM membership_fleet x JOIN fleet f ON f.id = x.fleet_id WHERE x.membership_id = m.id) a
                 WHERE m.organisation_id = :id AND a.names IS DISTINCT FROM b.names
                UNION ALL
                SELECT substr(sha256_hex(a.organisation_id || a.protocol_code || ' ' || a.protocol_version), 1, 32)::uuid, a.activated_at, a.activated_by,
                       jsonb_build_object('field', 'CHECKED_BY', 'name', a.protocol_code || ' ' || a.protocol_version, 'after', a.reviewed_by)
                  FROM protocol_activation a WHERE a.organisation_id = :id
                UNION ALL
                SELECT t.id, t.created_at, t.created_by, jsonb_build_object('about', 'BATTERY_MODEL', 'field', 'NEW', 'name', t.name)
                  FROM component_type t WHERE t.organisation_id = :id AND t.category = 'BATTERY'
                UNION ALL
                SELECT substr(sha256_hex('battery model ' || h.id), 1, 32)::uuid, h.changed_at, h.changed_by, jsonb_build_object('field', 'VALUES', 'name', t.name)
                  FROM battery_model_history h JOIN component_type t ON t.id = h.component_type_id WHERE t.organisation_id = :id),
            line AS (SELECT c.*, 'SETTING' AS type, NULL::text AS source, NULL::uuid AS record, NULL::uuid AS drone, NULL::uuid AS part, CAST(:id AS uuid) AS organisation FROM change c)
            """;

    /** Names, the place in the chain, and one page, the newest first. */
    private static final String REST =
            """
            SELECT l.id, l.at, l.type, l.facts::text, d.id AS drone_id, d.public_code AS drone_code, p.id AS part_id, p.public_code AS part_code,
                   l.organisation, organisation_name(l.organisation) AS organisation_name, w.id AS person_id, w.display_name,
                   (SELECT CASE WHEN l.type LIKE '%REMOVED' OR l.type LIKE '%ENDED' THEN max(s.position) ELSE min(s.position) END
                      FROM history_seal s WHERE s.asset_id = :id AND s.record_id = l.record AND s.table_name = l.source) AS seal
              FROM line l LEFT JOIN drone d ON d.id = l.drone LEFT JOIN component_instance p ON p.id = {part} LEFT JOIN person w ON w.id = l.person
             WHERE CAST(:before AS timestamptz) IS NULL OR (l.at, l.id) < (:before, CAST(:beforeId AS uuid))
             ORDER BY l.at DESC, l.id DESC LIMIT :limit
            """;

    private static final TypeReference<Map<String, Object>> FACTS = new TypeReference<>() {};
    private final JdbcClient jdbc;
    private final Access access;
    private final ObjectMapper json;

    HistoryViews(JdbcClient jdbc, Access access, ObjectMapper json) {
        this.jdbc = jdbc;
        this.access = access;
        this.json = json;
    }

    @Transactional(readOnly = true)
    public Page<Entry> ofPart(UUID id, int limit, String cursor) {
        seesPart(id);
        return page(
                TESTS.replace("{whose}", "e.component_instance_id")
                        + PART
                        + REST.replace("{part}", ":id"),
                id,
                limit,
                cursor,
                false);
    }

    @Transactional(readOnly = true)
    public Page<Entry> ofDrone(UUID id, int limit, String cursor) {
        seesDrone(id);
        return page(
                TESTS.replace("{whose}", "e.drone_id") + DRONE + REST.replace("{part}", "l.part"),
                id,
                limit,
                cursor,
                true);
    }

    @Transactional(readOnly = true)
    public Page<Entry> ofOrganisation(int limit, String cursor) {
        access.require(Permission.READ);
        return page(
                ORGANISATION + REST.replace("{part}", "l.part"),
                access.organisation(),
                limit,
                cursor,
                false);
    }

    private Page<Entry> page(String sql, UUID id, int limit, String cursor, boolean ofDrone) {
        List<String> after = Page.after(cursor, 2);
        List<Entry> found =
                jdbc.sql(sql)
                        .param("id", id)
                        .param(
                                "before",
                                after == null ? null : Timestamp.from(Instant.parse(after.get(0))))
                        .param("beforeId", after == null ? null : UUID.fromString(after.get(1)))
                        .param("limit", limit + 1)
                        .query((r, n) -> entry(r, ofDrone))
                        .list();
        return Page.of(found, limit, e -> List.of(e.at(), e.id()));
    }

    private Entry entry(ResultSet r, boolean ofDrone) throws SQLException {
        String type = r.getString("type");
        UUID organisation = r.getObject("organisation", UUID.class);
        UUID person = r.getObject("person_id", UUID.class);
        return new Entry(
                r.getObject("id", UUID.class),
                r.getTimestamp("at").toInstant(),
                type,
                HistorySentence.in(LocaleContextHolder.getLocale())
                        .of(
                                type,
                                new HistoryFacts(json.readValue(r.getString("facts"), FACTS)),
                                ofDrone),
                thing(r, "drone"),
                thing(r, "part"),
                organisation == null
                        ? null
                        : new OrganisationShort(organisation, r.getString("organisation_name")),
                person == null ? null : new PersonShort(person, r.getString("display_name")),
                r.getObject("seal", Long.class));
    }

    private static Short thing(ResultSet r, String which) throws SQLException {
        UUID id = r.getObject(which + "_id", UUID.class);
        return id == null ? null : new Short(id, r.getString(which + "_code"));
    }

    @Transactional(readOnly = true)
    public Integrity integrityOfPart(UUID id) {
        seesPart(id);
        return integrity(id);
    }

    @Transactional(readOnly = true)
    public Integrity integrityOfDrone(UUID id) {
        seesDrone(id);
        return integrity(id);
    }

    /** Works out every fingerprint again, at this moment. */
    private Integrity integrity(UUID asset) {
        List<Problem> problems =
                jdbc.sql(
                                "SELECT position_in_chain, table_name, problem FROM check_history(?) ORDER BY 1")
                        .param(asset)
                        .query((r, n) ->
                                new Problem(r.getLong(1), words(r.getString(2)), r.getString(3)))
                        .list();
        return jdbc.sql(
                        """
                        SELECT coalesce((SELECT length FROM history_chain WHERE asset_id = ?), 0), clock_timestamp(),
                               (SELECT max(stored_outside_at) FROM history_checkpoint)
                        """)
                .param(asset)
                .query((r, n) ->
                        new Integrity(
                                problems.isEmpty(),
                                r.getLong(1),
                                problems,
                                r.getTimestamp(2).toInstant(),
                                r.getTimestamp(3) == null ? null : r.getTimestamp(3).toInstant()))
                .single();
    }

    private static String words(String table) {
        return switch (table) {
            case "evidence" -> "a test";
            case "evidence_withdrawal" -> "a test that was taken back";
            case "part_assessment" -> "a result";
            case "decision" -> "a decision";
            case "decision_outcome" -> "the outcome of a decision";
            case "decision_basis" -> "what was known at a decision";
            case "decision_opinion" -> "another opinion about a decision";
            case "part_identifier" -> "a number of the part";
            case "part_identifier_change" -> "a change of a number";
            case "component_instance" -> "what the part is";
            case "drone" -> "what the drone is";
            case "drone_change" -> "a change of the drone";
            case "battery_unit" -> "facts about the battery";
            case "battery_unit_history" -> "earlier facts about the battery";
            case "electronics_change" -> "new electronics";
            case "component_installation" -> "an installation";
            case "drone_custody", "part_custody" -> "an owner";
            case "maintenance_event" -> "a maintenance";
            case "history_chain" -> "the end of the history";
            default -> "an event";
        };
    }

    private void seesPart(UUID id) {
        sees("SELECT is_my_part(?)", id, "This part");
    }

    private void seesDrone(UUID id) {
        sees("SELECT is_my_drone(?)", id, "This drone");
    }

    private void sees(String question, UUID id, String what) {
        access.require(Permission.READ);
        if (!jdbc.sql(question).param(id).query(Boolean.class).single())
            throw Refusal.notFound(what);
    }
}
