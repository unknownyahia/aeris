package aeris.drones.internal;

import aeris.drones.api.DroneModel;
import aeris.drones.api.DroneModel.Place;
import aeris.drones.api.DroneModel.Whose;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Kinds of drones in the database. The row rules decide which ones exist for this organisation. */
@Repository
public class DroneModelStore {
    private final JdbcClient jdbc;

    DroneModelStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public List<DroneModel> list() {
        return read(null);
    }

    public Optional<DroneModel> find(UUID id) {
        return read(id).stream().findFirst();
    }

    private List<DroneModel> read(UUID one) {
        Map<UUID, List<Place>> places = new HashMap<>();
        jdbc.sql(
                        """
                        WITH used AS (SELECT m.id, used_places(m.id) AS code FROM product_model m WHERE CAST(:one AS uuid) IS NULL OR m.id = :one)
                        SELECT s.product_model_id, s.slot_code, s.display_name, s.expected_category, (s.product_model_id, s.slot_code::text) IN (SELECT id, code FROM used)
                          FROM product_slot_definition s WHERE CAST(:one AS uuid) IS NULL OR s.product_model_id = :one
                         ORDER BY s.expected_category <> 'BATTERY', s.expected_category, s.position, length(s.slot_code), s.slot_code
                        """)
                .param("one", one)
                .query(r -> {
                    places.computeIfAbsent(r.getObject(1, UUID.class), id -> new ArrayList<>())
                            .add(
                                    new Place(
                                            r.getString(2),
                                            r.getString(3),
                                            r.getString(4),
                                            r.getBoolean(5)));
                });
        return jdbc.sql(
                        """
                        SELECT m.id, m.maker, m.name, m.version, CASE WHEN m.organisation_id IS NULL THEN 'SHARED' WHEN m.organisation_id = app_organisation() THEN 'YOURS' ELSE 'OTHER' END,
                               (SELECT count(*) FROM drone d JOIN drone_custody c ON c.drone_id = d.id AND c.valid_to IS NULL AND c.owner_organisation_id = app_organisation()
                                 WHERE d.product_model_id = m.id AND d.status <> 'RETIRED')
                          FROM product_model m WHERE m.active AND (CAST(:one AS uuid) IS NULL OR m.id = :one)
                         ORDER BY lower(coalesce(m.maker, '')), lower(m.name), m.id LIMIT 500
                        """)
                .param("one", one)
                .query((r, n) ->
                        new DroneModel(
                                r.getObject(1, UUID.class),
                                r.getString(2),
                                r.getString(3),
                                places.getOrDefault(r.getObject(1, UUID.class), List.of()),
                                r.getInt(6),
                                Whose.valueOf(r.getString(5)),
                                r.getLong(4)))
                .list();
    }

    public boolean isTaken(String maker, String name, UUID except) {
        return jdbc.sql(
                        """
                        SELECT EXISTS (SELECT 1 FROM product_model WHERE organisation_id = app_organisation() AND plain_number(coalesce(maker, '')) = plain_number(?)
                                          AND plain_number(name) = plain_number(?) AND id IS DISTINCT FROM CAST(? AS uuid))
                        """)
                .params(Arrays.asList(maker, name, except))
                .query(Boolean.class)
                .single();
    }

    /** The version now. Whoever asks holds the model until the end of the transaction. */
    public long lock(UUID id) {
        return jdbc.sql("SELECT version FROM product_model WHERE id = ? FOR UPDATE")
                .param(id)
                .query(Long.class)
                .single();
    }

    public void insert(UUID id, String maker, String name, UUID organisation, UUID person) {
        // The old column "code" is unique for all organisations. Nobody sees it any more.
        jdbc.sql(
                        "INSERT INTO product_model (id, code, maker, name, organisation_id, created_by) VALUES (?, ?, btrim(?), btrim(?), ?, ?)")
                .params(id, id.toString(), maker, name, organisation, person)
                .update();
    }

    public void rename(UUID id, String maker, String name) {
        jdbc.sql(
                        "UPDATE product_model SET maker = btrim(?), name = btrim(?), version = version + 1 WHERE id = ?")
                .params(maker, name, id)
                .update();
    }

    /** Exactly these places from now on, in this order. The database refuses to take one away in which a part has been. */
    public void setPlaces(UUID model, List<Place> places) {
        String[] codes = places.stream().map(Place::code).toArray(String[]::new);
        jdbc.sql(
                        "DELETE FROM product_slot_definition WHERE product_model_id = ? AND slot_code <> ALL (?)")
                .params(model, codes)
                .update();
        jdbc.sql(
                        """
                        INSERT INTO product_slot_definition (product_model_id, slot_code, display_name, expected_category, mandatory, position)
                        SELECT ?, x.code, x.name, x.category, x.category = 'BATTERY', x.position
                          FROM unnest(?::text[], ?::text[], ?::text[]) WITH ORDINALITY AS x (code, name, category, position)
                        ON CONFLICT (product_model_id, slot_code) DO UPDATE SET display_name = excluded.display_name, position = excluded.position
                        """)
                .params(
                        model,
                        codes,
                        places.stream().map(Place::name).toArray(String[]::new),
                        places.stream().map(Place::category).toArray(String[]::new))
                .update();
    }
}
