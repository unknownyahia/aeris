package aeris.views.web;

import aeris.shared.web.ApiV3;
import aeris.views.application.LiveDrone;
import java.io.IOException;
import java.security.Principal;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/** A line on which AERIS tells what happens (server-sent events). */
@ApiV3
class LiveController {
    private final LiveDrone live;

    LiveController(LiveDrone live) {
        this.live = live;
    }

    @GetMapping(path = "/drones/{id}/live", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    ResponseEntity<SseEmitter> drone(@PathVariable UUID id, Principal who) throws IOException {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(live.listen(id, who.getName()));
    }
}
