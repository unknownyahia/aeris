package aeris.evidence.api;

import java.nio.file.Path;
import java.util.UUID;

/** Documents of battery models that everybody may read who scans a label, such as the declaration of conformity. */
public interface PublicDocuments {
    record Document(Path content, String mediaType, String name) {}

    /** Only with a label that works, and only a document of the battery that it stands on. */
    Document open(String label, UUID file);
}
