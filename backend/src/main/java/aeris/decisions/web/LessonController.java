package aeris.decisions.web;

import aeris.decisions.api.Lesson;
import aeris.decisions.application.LessonService;
import aeris.shared.web.ApiV3;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import org.springframework.web.bind.annotation.*;

/** The addresses under Lessons in openapi.yaml: slips that came again, and what people changed because of them. */
@ApiV3
class LessonController {
    record Items(List<Lesson> items) {}

    record Answer(
            @NotBlank @Size(min = 3, max = 2000) String cause,
            @NotBlank @Size(min = 3, max = 2000) String change) {}

    private final LessonService lessons;

    LessonController(LessonService lessons) {
        this.lessons = lessons;
    }

    @GetMapping("/lessons")
    Items all() {
        return new Items(lessons.all());
    }

    @GetMapping("/lessons/{id}")
    Lesson get(@PathVariable UUID id) {
        return lessons.get(id);
    }

    @PostMapping("/lessons/{id}/answer")
    Lesson answer(
            @PathVariable UUID id,
            @RequestHeader("Idempotency-Key") String key,
            @Valid @RequestBody Answer body) {
        return lessons.answer(id, key, body.cause(), body.change());
    }
}
