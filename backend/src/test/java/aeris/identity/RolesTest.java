package aeris.identity;

import static org.junit.jupiter.api.Assertions.*;

import aeris.identity.api.Permission;
import aeris.identity.api.Role;
import aeris.testing.ApiTest;
import aeris.testing.Contract;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/** Every role may do exactly what docs/access.md says, at every address that exists. */
class RolesTest extends ApiTest {
    private static final List<Role> COLUMNS =
            List.of(Role.OWNER, Role.FLEET_MANAGER, Role.TECHNICIAN, Role.ASSESSOR, Role.AUDITOR);

    /** The table "Roles inside an organisation". "only own, ..." is a rule of its own, not a yes. */
    private static Map<Role, Set<Permission>> document() throws IOException {
        Map<Role, Set<Permission>> table = new EnumMap<>(Role.class);
        for (Role role : COLUMNS) table.put(role, EnumSet.noneOf(Permission.class));
        Pattern permission = Pattern.compile("\\(`([A-Z_]+)`\\)");
        for (String line : Files.readAllLines(Path.of("../docs/access.md"))) {
            var name = permission.matcher(line);
            if (!line.startsWith("|") || !name.find()) continue;
            String[] cells = line.split("\\|");
            for (int i = 0; i < COLUMNS.size(); i++)
                if (cells[i + 2].strip().startsWith("yes"))
                    table.get(COLUMNS.get(i)).add(Permission.valueOf(name.group(1)));
        }
        return table;
    }

    @Test
    void theTableInTheProgramIsTheTableInTheDocument() throws IOException {
        Map<Role, Set<Permission>> document = document();
        for (Role role : Role.values())
            assertEquals(document.get(role), role.permissions(), role.name());
        assertEquals(
                EnumSet.allOf(Permission.class),
                document.get(Role.OWNER),
                "the document knows every permission");
    }

    @Test
    void everyAddressAsksForItsPermission() {
        Person owner = person("Owner of roles");
        UUID organisation = organisation(owner, "Roles");
        Map<Role, Person> people = new EnumMap<>(Role.class);
        for (Role role : COLUMNS)
            people.put(role, member(as(owner).in(organisation), "Role " + role, role.name()));
        List<String> asked = new ArrayList<>();
        for (String address : Contract.addresses().keySet()) {
            var needed = Contract.permission(address).map(Permission::valueOf);
            var body = Contract.smallestBody(address);
            if (needed.isEmpty() || address.equals("POST /files")) continue; // files: EvidenceTest
            String method = address.split(" ")[0];
            String path =
                    address.split(" ")[1]
                                    .replace("{protocolId}", "CAP-TEST:0.1")
                                    .replaceAll("\\{token}", "0".repeat(26))
                                    .replace("{slot}", "BATTERY_PRIMARY")
                                    .replaceAll("\\{\\w+}", UUID.randomUUID().toString())
                            + Contract.question(address);
            for (var who : people.entrySet()) {
                Caller caller = as(who.getValue()).in(organisation).seen("\"1\"");
                Call call =
                        switch (method) {
                            case "GET" -> caller.get(path);
                            case "POST" -> caller.post(path, body.orElse(null));
                            case "PUT" -> caller.put(path, body.orElse(null));
                            case "PATCH" -> caller.patch(path, body.orElse(null));
                            default -> caller.delete(path);
                        };
                if (call.answer().text("detail").startsWith("This address")) break; // not built yet
                if (who.getKey() == Role.OWNER) asked.add(address);
                String what = who.getKey() + " " + address + ": " + call.answer().raw().body();
                if (who.getKey().permissions().contains(needed.get())) {
                    assertNotEquals("PERMISSION_MISSING", call.answer().text("code"), what);
                    assertNotEquals(500, call.answer().status(), what);
                } else if (address.equals("POST /evidence/{evidenceId}/corrections")
                        && who.getKey() == Role.TECHNICIAN) {
                    // The own tests within 24 hours. The tests of evidence look at that closely.
                } else {
                    assertEquals(403, call.answer().status(), what);
                    assertEquals("PERMISSION_MISSING", call.answer().text("code"), what);
                }
            }
        }
        assertTrue(asked.size() >= 10, () -> "too few addresses were tried: " + asked);
    }
}
