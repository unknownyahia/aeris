package aeris.passport.web;

import aeris.passport.application.BatteryPassports;
import aeris.passport.application.BatteryPassports.File;
import aeris.passport.application.BatteryPassports.Language;
import aeris.passport.application.BatteryPassports.Passport;
import aeris.shared.web.ApiV3;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import tools.jackson.databind.JsonNode;

/** The addresses of the EU battery passport, for people who are signed in. */
@ApiV3
class BatteryPassportController {
    private final BatteryPassports passports;

    BatteryPassportController(BatteryPassports passports) {
        this.passports = passports;
    }

    @GetMapping("/parts/{id}/passport")
    Passport passport(@PathVariable UUID id) {
        return passports.of(id);
    }

    @GetMapping("/parts/{id}/passport/file")
    ResponseEntity<JsonNode> file(@PathVariable UUID id, @RequestParam Language form) {
        File file = passports.file(id, form);
        return ResponseEntity.ok()
                .contentType(
                        switch (file.language()) {
                            case AAS -> MediaType.APPLICATION_JSON;
                            case JSON_LD -> MediaType.parseMediaType("application/ld+json");
                        })
                .header(
                        HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment()
                                .filename(file.name(), StandardCharsets.UTF_8)
                                .build()
                                .toString())
                .body(file.content());
    }
}
