package aeris;

import static com.tngtech.archunit.library.dependencies.SlicesRuleDefinition.slices;
import static org.junit.jupiter.api.Assertions.*;

import aeris.parts.fixture.ForbiddenUse;
import com.tngtech.archunit.core.domain.Dependency;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

/** The walls between the modules stand where docs/how-it-works.md draws them. */
class ModuleWallsTest {
    private static final Path SPEC = Path.of("../docs/how-it-works.md");

    /** `null` means everything. */
    private record Module(Set<String> mayUse, Set<String> except) {
        boolean allows(String other) {
            return mayUse == null ? !except.contains(other) : mayUse.contains(other);
        }
    }

    private static final Pattern NAME = Pattern.compile("`([a-z]+)`");

    private static Map<String, Module> modules() throws IOException {
        Map<String, Module> found = new LinkedHashMap<>();
        for (String line : Files.readAllLines(SPEC)) {
            String[] cells = line.split("\\|");
            if (cells.length != 4 || !cells[1].strip().matches("`[a-z]+`")) continue;
            Set<String> named =
                    NAME.matcher(cells[3])
                            .results()
                            .map(m -> m.group(1))
                            .collect(Collectors.toSet());
            boolean everything = cells[3].contains("everything");
            found.put(
                    cells[1].strip().replace("`", ""),
                    new Module(everything ? null : named, everything ? named : Set.of()));
        }
        return found;
    }

    private static JavaClasses program() {
        return new ClassFileImporter()
                .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
                .importPackages("aeris");
    }

    /** "parts" for aeris.parts.web, or an empty text for the program itself. */
    private static String module(JavaClass one) {
        String[] steps = one.getPackageName().split("\\.");
        return steps.length < 2 || !steps[0].equals("aeris") ? "" : steps[1];
    }

    /** Every use that goes around a wall. */
    private static Set<String> problems(JavaClasses classes) throws IOException {
        Map<String, Module> modules = modules();
        Set<String> problems = new TreeSet<>();
        for (JavaClass one : classes) {
            String from = module(one);
            if (from.isEmpty()) continue;
            Module own = modules.get(from);
            if (own == null) {
                problems.add(from + " is missing in the table of docs/how-it-works.md");
                continue;
            }
            for (Dependency use : one.getDirectDependenciesFromSelf()) {
                JavaClass other = use.getTargetClass().getBaseComponentType();
                String to = module(other);
                if (to.isEmpty() || to.equals(from) || to.equals("shared")) continue;
                String place = other.getPackageName().substring("aeris.".length());
                boolean door = place.equals(to + ".api") || from.equals("config");
                if (!own.allows(to) || !door)
                    problems.add(one.getName() + " uses " + other.getName());
            }
        }
        return problems;
    }

    @Test
    void everyModuleUsesOnlyWhatTheTableAllowsAndOnlyThroughTheDoor() throws IOException {
        assertEquals(Set.of(), problems(program()));
    }

    @Test
    void aForbiddenUseIsFound() throws IOException {
        var fixture = new ClassFileImporter().importClasses(ForbiddenUse.class);
        assertEquals(
                Set.of("aeris.parts.fixture.ForbiddenUse uses aeris.assessment.api.Health"),
                problems(fixture));
    }

    @Test
    void thereAreNoCircles() {
        slices().matching("aeris.(*)..").should().beFreeOfCycles().check(program());
    }

    @Test
    void rulesWorkWithoutSpringAndAddressesNeverTouchTheDatabase() {
        Set<String> problems = new TreeSet<>();
        for (JavaClass one : program()) {
            String place = one.getPackageName();
            for (Dependency use : one.getDirectDependenciesFromSelf()) {
                String other = use.getTargetClass().getPackageName();
                boolean wrong =
                        place.contains(".domain") && other.startsWith("org.springframework")
                                || place.endsWith(".web")
                                        && (other.startsWith("org.springframework.jdbc")
                                                || other.contains(".internal"));
                if (wrong) problems.add(one.getName() + " uses " + use.getTargetClass().getName());
            }
        }
        assertEquals(Set.of(), problems);
    }
}
