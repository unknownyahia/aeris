package aeris.identity;

import static org.junit.jupiter.api.Assertions.*;

import aeris.identity.api.Permission;
import aeris.identity.api.Role;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.TestFactory;

/**
 * The table of docs/access.md, typed again by hand. Whoever changes the program must also change this
 * table, and then sees what the change means for each role.
 */
class RoleTableTest {
    private static final List<Role> COLUMNS =
            List.of(Role.OWNER, Role.FLEET_MANAGER, Role.TECHNICIAN, Role.ASSESSOR, Role.AUDITOR);
    private static final String TABLE =
            """
            READ              yes yes yes yes yes
            ASSET_ADD         yes yes yes no  no
            PART_CHANGE       yes yes yes no  no
            EVIDENCE_ADD      yes yes yes yes no
            EVIDENCE_CORRECT  yes yes no  yes no
            SETUP             yes yes no  yes no
            DECIDE            yes yes no  yes no
            TRANSFER          yes yes no  no  no
            SHARE             yes yes no  no  no
            EXPORT            yes yes no  yes yes
            FLEETS            yes yes no  no  no
            PEOPLE            yes no  no  no  no
            """;

    @TestFactory
    Stream<DynamicTest> everyRoleMayDoExactlyWhatTheTableSays() {
        List<String[]> rows = TABLE.lines().map(line -> line.split(" +")).toList();
        assertEquals(Permission.values().length, rows.size(), "every permission has a row");
        assertEquals(Role.values().length, COLUMNS.size(), "every role has a column");
        return rows.stream()
                .flatMap(row ->
                        Stream.iterate(0, i -> i < COLUMNS.size(), i -> i + 1)
                                .map(i -> check(row[0], COLUMNS.get(i), row[i + 1])));
    }

    private static DynamicTest check(String permission, Role role, String expected) {
        return DynamicTest.dynamicTest(
                role + " " + permission + ": " + expected,
                () ->
                        assertEquals(
                                expected.equals("yes"),
                                role.permissions().contains(Permission.valueOf(permission))));
    }
}
