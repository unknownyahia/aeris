package aeris.evidence;

import static aeris.testing.Workshop.*;
import static org.junit.jupiter.api.Assertions.*;

import aeris.shared.Days;
import aeris.testing.ApiTest;
import aeris.testing.Workshop;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** All tests of a period in one table, the wrong ones too. */
class TestTableApiTest extends ApiTest {
    private static final Instant NOW = Instant.now().truncatedTo(ChronoUnit.SECONDS);

    private Workshop workshop;
    private Person owner;
    private UUID organisation;
    private UUID battery;
    private UUID bench;

    @BeforeEach
    void aBatteryAndATester() {
        workshop = new Workshop(admin);
        owner = person("Tariq Table");
        organisation = organisation(owner, "Tables");
        battery = workshop.part(organisation, workshop.model());
        bench = as(owner).post("/sources", tester()).expect(201).id();
    }

    private static Instant daysAgo(int days) {
        return NOW.minus(days, ChronoUnit.DAYS);
    }

    private String test(int days, double capacity) {
        return as(owner)
                .post(
                        "/parts/" + battery + "/evidence",
                        capacityTest(bench, daysAgo(days), capacity))
                .expect(201)
                .text("evidence.id");
    }

    private List<String> lines(Person who, int first, int last) {
        String path =
                "/evidence?from=" + Days.of(daysAgo(first)) + "&until=" + Days.of(daysAgo(last));
        return as(who).get(path).expect(200).raw().body().lines().toList();
    }

    @Test
    void everyTestIsOneLineAndTheWrongOnesSaySo() {
        String wrong = test(5, 3.41);
        String right =
                as(owner)
                        .post(
                                "/evidence/" + wrong + "/corrections",
                                Map.of(
                                        "reason",
                                        "The decimal point",
                                        "evidence",
                                        capacityTest(bench, daysAgo(5), 34.1)))
                        .expect(201)
                        .text("evidence.id");
        String gone = test(3, 30);
        as(owner)
                .post("/evidence/" + gone + "/withdrawal", Map.of("reason", "Another battery"))
                .expect(201);
        as(owner)
                .post(
                        "/parts/" + battery + "/evidence",
                        Map.of(
                                "kind",
                                "INSPECTION",
                                "place",
                                "ON_SHELF",
                                "observedAt",
                                daysAgo(1).toString(),
                                "note",
                                "=1+1",
                                "values",
                                List.of()))
                .expect(201);

        List<String> lines = lines(owner, 9, 0);
        assertEquals(5, lines.size());
        assertTrue(
                lines.getFirst().startsWith("\uFEFFTested on,Battery,Serial number,Model,Kind,"));
        assertTrue(
                lines.getFirst()
                        .contains(
                                "Capacity delivered in a full discharge (Ah),Plus or minus (Ah),"),
                lines.getFirst());
        assertFalse(lines.getFirst().contains("Self"), "nobody has measured that");
        long width = lines.getFirst().chars().filter(c -> c == ',').count();
        for (String line : lines)
            assertEquals(width, line.chars().filter(c -> c == ',').count(), line);
        String first = lines.stream().filter(l -> l.endsWith(wrong)).findFirst().orElseThrow();
        assertTrue(first.contains(",Capacity test,Measured,"), first);
        assertTrue(first.contains(",No,Corrected by " + right), first);
        assertTrue(lines.stream().anyMatch(l -> l.contains(",No,Taken back: Another battery,")));
        assertTrue(lines.stream().anyMatch(l -> l.contains(",34.1,0.4,") && l.contains(",Yes,")));
        assertTrue(lines.getLast().contains(",Inspection,"));
        assertTrue(lines.getLast().contains(",'=1+1,"), "Excel must not calculate a note");
    }

    @Test
    void bothDaysAreInItAndNothingElse() {
        test(6, 33);
        test(4, 34);
        test(2, 35);
        assertEquals(4, lines(owner, 6, 2).size());
        assertEquals(2, lines(owner, 5, 3).size());
        assertEquals(1, lines(owner, 1, 0).size(), "only the names of the columns");
        as(owner).get("/evidence?from=2026-02-01&until=2026-01-31").refused(400, "BAD_REQUEST");
        as(owner).get("/evidence?from=yesterday").refused(400, "BAD_REQUEST");
    }

    @Test
    void onlyTheOwnOnesAndOnlyForWhoeverMayExport() {
        test(2, 35);
        Person stranger = person("Stella Stranger");
        organisation(stranger, "Strangers");
        assertEquals(1, lines(stranger, 9, 0).size());
        Person technician = member(as(owner), "Tom Technician", "TECHNICIAN");
        as(technician).get("/evidence").refused(403, "PERMISSION_MISSING");
        assertEquals(2, lines(member(as(owner), "Ada Auditor", "AUDITOR"), 9, 0).size());
    }
}
