package aeris.passport.web;

import aeris.evidence.api.PublicDocuments;
import aeris.evidence.api.PublicDocuments.Document;
import aeris.passport.application.PublicPassports;
import aeris.passport.application.PublicPassports.Passport;
import aeris.shared.web.ApiV3;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;

/** The only answers of AERIS that need no signing in. */
@ApiV3
class PublicPassportController {
    private final PublicPassports passports;
    private final PublicDocuments documents;

    PublicPassportController(PublicPassports passports, PublicDocuments documents) {
        this.passports = passports;
        this.documents = documents;
    }

    @GetMapping("/public/passports/{label}")
    Passport passport(@PathVariable String label) {
        return passports.of(label);
    }

    @GetMapping("/public/passports/{label}/documents/{id}")
    ResponseEntity<Resource> document(@PathVariable String label, @PathVariable UUID id) {
        Document document = documents.open(label, id);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(document.mediaType()))
                .header(
                        HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment()
                                .filename(document.name(), StandardCharsets.UTF_8)
                                .build()
                                .toString())
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(new FileSystemResource(document.content()));
    }
}
