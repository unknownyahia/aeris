package aeris.shared.web;

import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;

/** An answer that the browser saves as a file, and that Excel opens. */
public final class TableFile {
    public static final String CSV = "text/csv";

    private TableFile() {}

    public static ResponseEntity<String> of(String name, String table) {
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_TYPE, CSV + ";charset=UTF-8")
                .header(
                        HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename(name).build().toString())
                .body(table);
    }
}
