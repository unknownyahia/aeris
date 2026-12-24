package aeris.evidence.web;

import aeris.evidence.api.ModelDocument;
import aeris.evidence.api.ModelDocument.Kind;
import aeris.evidence.api.StoredFile;
import aeris.evidence.application.FileService;
import aeris.evidence.application.FileService.Opened;
import aeris.evidence.application.ModelDocumentService;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import aeris.shared.web.ApiV3;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.io.IOException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;

/** The addresses under Files in openapi.yaml, and the documents of a battery model. */
@ApiV3
class FileController {
    enum Size {
        SMALL,
        FULL
    }

    /**
     * How many megabytes may be on their way in at the same time, because every file is in memory while it is checked.
     * Counted in megabytes and not in files, so a photo that comes slowly over a weak signal holds up nobody.
     */
    private static final int ROOM = 100;

    private static final int LARGEST = (FileService.LARGEST >> 20) + 1;

    private final Semaphore room = new Semaphore(ROOM);

    private final FileService files;
    private final ModelDocumentService documents;

    FileController(FileService files, ModelDocumentService documents) {
        this.files = files;
        this.documents = documents;
    }

    /** The bytes come as they are, without a form around them. So there is no name inside that anybody has to trust. */
    @PostMapping("/files")
    @ResponseStatus(HttpStatus.CREATED)
    StoredFile upload(@RequestHeader("X-File-Name") String name, HttpServletRequest request)
            throws IOException {
        String kind = request.getContentType();
        if (kind != null && kind.startsWith("multipart/"))
            throw Refusal.of(
                    ErrorCode.BAD_REQUEST,
                    "Send the bytes of the file themselves, without a form around them.");
        long size = request.getContentLengthLong();
        int needed = size < 0 || size > FileService.LARGEST ? LARGEST : (int) (size >> 20) + 1;
        if (!isRoom(needed))
            throw Refusal.of(
                    ErrorCode.TOO_MANY_REQUESTS,
                    "Many files arrive at this moment. Try again in a few seconds.");
        try {
            byte[] content = request.getInputStream().readNBytes(FileService.LARGEST + 1);
            return files.add(readable(name), content);
        } finally {
            room.release(needed);
        }
    }

    /** Waits a little. The file itself stays outside until then. */
    private boolean isRoom(int megabytes) {
        try {
            return room.tryAcquire(megabytes, 15, TimeUnit.SECONDS);
        } catch (InterruptedException stopped) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    private static String readable(String name) {
        try {
            return URLDecoder.decode(name.replace("+", "%2B"), StandardCharsets.UTF_8);
        } catch (IllegalArgumentException wrong) {
            throw Refusal.of(
                    ErrorCode.BAD_REQUEST, "X-File-Name", "Write the name like in a web address.");
        }
    }

    @GetMapping("/files/{id}")
    StoredFile file(@PathVariable UUID id) {
        return files.get(id);
    }

    /** Photos are shown, everything else is saved. The browser never guesses what a file is, and keeps nothing. */
    @GetMapping("/files/{id}/content")
    ResponseEntity<Resource> content(
            @PathVariable UUID id, @RequestParam(defaultValue = "FULL") Size size) {
        Opened opened = files.open(id, size == Size.SMALL);
        boolean photo = opened.mediaType().startsWith("image/");
        ContentDisposition how =
                (photo ? ContentDisposition.inline() : ContentDisposition.attachment())
                        .filename(opened.file().name(), StandardCharsets.UTF_8)
                        .build();
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(opened.mediaType()))
                .header(HttpHeaders.CONTENT_DISPOSITION, how.toString())
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(new FileSystemResource(opened.path()));
    }

    record Documents(List<ModelDocument> items) {}

    record NewDocument(@NotNull UUID fileId, @NotNull Kind kind) {}

    @GetMapping("/part-types/{id}/documents")
    Documents documents(@PathVariable UUID id) {
        return new Documents(documents.of(id));
    }

    @PostMapping("/part-types/{id}/documents")
    @ResponseStatus(HttpStatus.CREATED)
    ModelDocument addDocument(
            @PathVariable UUID id,
            @RequestHeader("Idempotency-Key") String key,
            @Valid @RequestBody NewDocument body) {
        return documents.add(id, key, body.fileId(), body.kind());
    }

    @DeleteMapping("/part-types/{id}/documents/{file}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void removeDocument(@PathVariable UUID id, @PathVariable UUID file) {
        documents.remove(id, file);
    }
}
