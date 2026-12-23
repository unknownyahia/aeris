package aeris.evidence.application;

import aeris.evidence.api.ModelDocument;
import aeris.evidence.api.ModelDocument.Kind;
import aeris.evidence.internal.ModelDocuments;
import aeris.identity.api.Access;
import aeris.identity.api.Once;
import aeris.identity.api.Permission;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Documents about a battery model. Only the organisation that entered the model adds them and takes them away. */
@Service
public class ModelDocumentService {
    private final Access access;
    private final Once once;
    private final ModelDocuments documents;

    ModelDocumentService(Access access, Once once, ModelDocuments documents) {
        this.access = access;
        this.once = once;
        this.documents = documents;
    }

    @Transactional(readOnly = true)
    public List<ModelDocument> of(UUID model) {
        access.require(Permission.READ);
        isOurs(model);
        return documents.of(model);
    }

    @Transactional
    public ModelDocument add(UUID model, String key, UUID file, Kind kind) {
        access.require(Permission.SETUP);
        return once.answer(
                "add document",
                key,
                List.of(model, file, kind),
                ModelDocument.class,
                () -> {
                    mayChange(model);
                    if (!documents.isUsable(file))
                        throw Refusal.of(
                                ErrorCode.NOT_FOUND,
                                "fileId",
                                "This file does not exist any more, or the virus check stopped it. Upload it again.");
                    if (!documents.add(model, file, kind))
                        throw Refusal.of(
                                ErrorCode.ALREADY_EXISTS,
                                "fileId",
                                "This document stands next to the model already.");
                    return documents.of(model).stream()
                            .filter(d -> d.file().id().equals(file))
                            .findFirst()
                            .orElseThrow();
                });
    }

    @Transactional
    public void remove(UUID model, UUID file) {
        access.require(Permission.SETUP);
        mayChange(model);
        if (!documents.remove(model, file)) throw Refusal.notFound("This document");
    }

    private boolean isOurs(UUID model) {
        return documents.isOurs(model).orElseThrow(() -> Refusal.notFound("This part type"));
    }

    private void mayChange(UUID model) {
        if (!isOurs(model))
            throw Refusal.of(
                    ErrorCode.PERMISSION_MISSING,
                    "Only the organisation that entered this model adds documents to it. Make your own copy of the model.");
    }
}
