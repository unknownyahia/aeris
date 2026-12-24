package aeris.views.application;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import aeris.flight.api.FlightNow;
import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

class LiveDroneTest {
    @RestController
    static class Door {
        private final LiveDrone live =
                new LiveDrone(
                        drone ->
                                new FlightNow(
                                        drone, "AX-07", true, null, null, null, null, List.of(),
                                        List.of(), 0, null),
                        null,
                        null,
                        Clock.systemUTC(),
                        Duration.ofMillis(1));

        @GetMapping("/live")
        SseEmitter live() throws IOException {
            return live.listen(UUID.randomUUID(), UUID.randomUUID().toString());
        }
    }

    /**
     * Two threads work on such an answer: the one of the request, and one that tells what happens. The head of the
     * answer belongs to the first of them. Otherwise both write it at once, which goes wrong once in some hundred times.
     */
    @Test
    void theFirstWordIsSaidBeforeTheRequestIsThrough() throws Exception {
        var website = MockMvcBuilders.standaloneSetup(new Door()).build();
        for (int i = 0; i < 100; i++) {
            var answer = website.perform(get("/live")).andReturn().getResponse();
            assertTrue(answer.isCommitted(), "the head is on its way");
            assertTrue(answer.getContentAsString().startsWith("event:flight"));
        }
    }
}
