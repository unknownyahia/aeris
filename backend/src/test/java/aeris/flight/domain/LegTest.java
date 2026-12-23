package aeris.flight.domain;

import static org.junit.jupiter.api.Assertions.*;

import aeris.flight.api.Leg;
import aeris.flight.api.Leg.Place;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/**
 * The backend and the browser work out the place of a drone, each for itself. Both have to agree with docs/api/legs.json,
 * which was worked out in a third way: by very many small steps. The other half: website/tests/twin.test.mjs.
 */
class LegTest {
    record Example(String says, Leg leg, List<Moment> moments) {}

    record Moment(Instant at, Place place, double charge) {}

    @Test
    void everyExampleOfTheContractComesOutTheSame() throws IOException {
        List<Example> examples =
                new ObjectMapper()
                        .readValue(
                                Files.readString(Path.of("../docs/api/legs.json")),
                                new TypeReference<>() {});
        assertTrue(examples.size() > 9);
        for (Example example : examples)
            for (Moment moment : example.moments()) {
                String what = example.says() + ", " + moment.at();
                Place place = example.leg().at(moment.at());
                assertEquals(moment.place().east(), place.east(), 1e-5, what);
                assertEquals(moment.place().north(), place.north(), 1e-5, what);
                assertEquals(moment.place().height(), place.height(), 1e-5, what);
                assertEquals(moment.place().heading(), place.heading(), 1e-5, what);
                assertEquals(moment.charge(), example.leg().charge(moment.at()), 1e-5, what);
            }
    }
}
