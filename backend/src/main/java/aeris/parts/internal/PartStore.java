package aeris.parts.internal;

import aeris.parts.api.BatteryUnit;
import aeris.parts.api.NumberScheme;
import aeris.parts.api.NumberStatus;
import java.sql.Date;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.YearMonth;
import java.util.Arrays;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Parts and their numbers in the database. The triggers there keep the history of everything that changes. */
@Repository
public class PartStore {
    /**
     * @param inHand the own organisation owns it or has it in hand, so it may say what the part is
     * @param own the own organisation owns it
     */
    public record Found(
            UUID id,
            String code,
            UUID typeId,
            String category,
            boolean inHand,
            boolean own,
            boolean installed,
            UUID owner,
            UUID holder) {}

    public record Number(UUID id, String scheme, String value, NumberStatus status) {}

    /** What tests have seen before and after a moment. */
    public record CyclesSeen(Integer before, Instant after) {}

    /** The last time the electronics were replaced, before a moment. */
    public record Earlier(Instant at, int cycles) {}

    private final JdbcClient jdbc;

    PartStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public Instant now() {
        return jdbc.sql("SELECT now()").query(Timestamp.class).single().toInstant();
    }

    /** The kind of part behind a model, if this organisation can see the model. */
    public Optional<String> category(UUID type) {
        return jdbc.sql("SELECT category FROM component_type WHERE id = ?")
                .param(type)
                .query(String.class)
                .optional();
    }

    public Optional<Found> find(UUID part) {
        return jdbc.sql(
                        """
                        SELECT p.id, p.public_code, p.component_type_id, t.category, is_my_part(p.id, false), c.owner_organisation_id = app_organisation(),
                               EXISTS (SELECT 1 FROM component_installation i WHERE i.component_instance_id = p.id AND i.valid_to IS NULL),
                               c.owner_organisation_id, c.holder_organisation_id
                          FROM component_instance p JOIN component_type t ON t.id = p.component_type_id LEFT JOIN LATERAL custody_of_part(p.id) c ON true
                         WHERE p.id = ? AND is_my_part(p.id)
                        """)
                .param(part)
                .query((row, n) ->
                        new Found(
                                row.getObject(1, UUID.class),
                                row.getString(2),
                                row.getObject(3, UUID.class),
                                row.getString(4),
                                row.getBoolean(5),
                                row.getBoolean(6),
                                row.getBoolean(7),
                                row.getObject(8, UUID.class),
                                row.getObject(9, UUID.class)))
                .optional();
    }

    /** The version now. Whoever asks holds the part until the end of the transaction, so changes come one by one. */
    public long lock(UUID part) {
        return jdbc.sql("SELECT version FROM component_instance WHERE id = ? FOR UPDATE")
                .param(part)
                .query(Long.class)
                .single();
    }

    /** Whoever has loaded the part before now learns that it has changed. */
    public void touch(UUID part) {
        jdbc.sql("UPDATE component_instance SET version = version + 1 WHERE id = ?")
                .param(part)
                .update();
    }

    public boolean codeIsTaken(String code, UUID except) {
        return jdbc.sql(
                        "SELECT EXISTS (SELECT 1 FROM component_instance WHERE coded_by = app_organisation() AND lower(public_code) = lower(?) AND id IS DISTINCT FROM ?::uuid)")
                .params(Arrays.asList(code, except))
                .query(Boolean.class)
                .single();
    }

    public String nextCode(String word) {
        return jdbc.sql("SELECT next_part_code(?)").param(word).query(String.class).single();
    }

    public void insert(UUID part, UUID type, String code, String noNumberReason, Instant at) {
        jdbc.sql(
                        """
                        INSERT INTO component_instance (id, public_code, component_type_id, status, created_at, no_number_reason)
                        VALUES (?, ?, ?, 'AVAILABLE', ?, nullif(btrim(?), ''))
                        """)
                .params(Arrays.asList(part, code, type, Timestamp.from(at), noNumberReason))
                .update();
    }

    public void rename(UUID part, String code) {
        jdbc.sql("UPDATE component_instance SET public_code = ? WHERE id = ?")
                .params(code, part)
                .update();
    }

    public void insertNumber(
            UUID id,
            Found part,
            NumberScheme scheme,
            String value,
            NumberStatus status,
            String note,
            UUID person,
            Instant at) {
        jdbc.sql(
                        """
                        INSERT INTO part_identifier (id, component_instance_id, component_type_id, scheme, value, status, note, recorded_by, recorded_at)
                        VALUES (?, ?, ?, ?, btrim(?), ?, nullif(btrim(?), ''), ?, coalesce(?, clock_timestamp()))
                        """)
                .params(
                        Arrays.asList(
                                id,
                                part.id(),
                                part.typeId(),
                                scheme.name(),
                                value,
                                status.name(),
                                note,
                                person,
                                at == null ? null : Timestamp.from(at)))
                .update();
    }

    public Optional<Number> number(UUID part, UUID id) {
        return jdbc.sql(
                        "SELECT id, scheme, value, status FROM part_identifier WHERE id = ? AND component_instance_id = ?")
                .params(id, part)
                .query((row, n) -> number(row.getObject(1, UUID.class), row))
                .optional();
    }

    /** The number of this kind that the part carries now, disputed or not. */
    public Optional<Number> counting(UUID part, NumberScheme scheme) {
        return jdbc.sql(
                        "SELECT id, scheme, value, status FROM part_identifier WHERE component_instance_id = ? AND scheme = ? AND ended_at IS NULL ORDER BY recorded_at DESC LIMIT 1")
                .params(part, scheme.name())
                .query((row, n) -> number(row.getObject(1, UUID.class), row))
                .optional();
    }

    private static Number number(UUID id, java.sql.ResultSet row) throws java.sql.SQLException {
        return new Number(
                id, row.getString(2), row.getString(3), NumberStatus.valueOf(row.getString(4)));
    }

    /** The database fills in when a number ended, and who said so. */
    public void change(UUID number, NumberStatus status, String note) {
        jdbc.sql("UPDATE part_identifier SET status = ?, note = btrim(?) WHERE id = ?")
                .params(status.name(), note, number)
                .update();
    }

    public void saveFacts(UUID part, BatteryUnit battery, UUID person, Instant at) {
        jdbc.sql(
                        """
                        INSERT INTO battery_unit (component_instance_id, manufactured_month, manufactured_place, batch_code, first_used_on, eu_status, changed_by, changed_at)
                        VALUES (?, ?, nullif(btrim(?), ''), nullif(btrim(?), ''), ?, ?, ?, ?)
                        ON CONFLICT (component_instance_id) DO UPDATE SET manufactured_month = excluded.manufactured_month, manufactured_place = excluded.manufactured_place,
                            batch_code = excluded.batch_code, first_used_on = excluded.first_used_on, eu_status = excluded.eu_status, changed_by = excluded.changed_by, changed_at = excluded.changed_at
                        """)
                .params(
                        Arrays.asList(
                                part,
                                battery.manufacturedMonth() == null
                                        ? null
                                        : Date.valueOf(
                                                YearMonth.parse(battery.manufacturedMonth())
                                                        .atDay(1)),
                                battery.manufacturedPlace(),
                                battery.batchCode(),
                                battery.firstUsedOn() == null
                                        ? null
                                        : Date.valueOf(battery.firstUsedOn()),
                                (battery.euStatus() == null
                                                ? BatteryUnit.EuStatus.ORIGINAL
                                                : battery.euStatus())
                                        .name(),
                                person,
                                Timestamp.from(at)))
                .update();
    }

    public CyclesSeen cyclesSeen(UUID part, Instant moment) {
        return jdbc.sql("SELECT before, after FROM cycles_seen(?, ?)")
                .params(part, Timestamp.from(moment))
                .query((row, n) ->
                        new CyclesSeen(
                                row.getObject(1, Integer.class),
                                row.getTimestamp(2) == null
                                        ? null
                                        : row.getTimestamp(2).toInstant()))
                .single();
    }

    public Optional<Earlier> lastElectronics(UUID part) {
        return jdbc.sql(
                        "SELECT changed_at, cycles_before FROM electronics_change WHERE component_instance_id = ? ORDER BY changed_at DESC LIMIT 1")
                .param(part)
                .query((row, n) -> new Earlier(row.getTimestamp(1).toInstant(), row.getInt(2)))
                .optional();
    }

    public void insertElectronics(
            UUID id,
            UUID part,
            Instant at,
            int cyclesBefore,
            boolean exact,
            String note,
            UUID organisation,
            UUID person) {
        jdbc.sql(
                        """
                        INSERT INTO electronics_change (id, component_instance_id, changed_at, cycles_before, cycles_are_exact, note, organisation_id, recorded_by)
                        VALUES (?, ?, ?, ?, ?, nullif(btrim(?), ''), ?, ?)
                        """)
                .params(
                        Arrays.asList(
                                id,
                                part,
                                Timestamp.from(at),
                                cyclesBefore,
                                exact,
                                note,
                                organisation,
                                person))
                .update();
    }
}
