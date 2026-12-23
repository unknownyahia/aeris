package aeris.views.application;

import aeris.identity.api.Access;
import aeris.identity.api.Once;
import aeris.identity.api.Permission;
import aeris.parts.api.PartRegistry;
import aeris.parts.api.PartRegistry.NewPart;
import aeris.parts.api.PartRegistry.PartChange;
import aeris.views.application.PartViews.Part;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Changes of a part that are answered with the whole part. The module parts makes the change, this only reads it. */
@Service
public class PartAnswers {
    private final Access access;
    private final Once once;
    private final PartRegistry registry;
    private final PartViews views;

    PartAnswers(Access access, Once once, PartRegistry registry, PartViews views) {
        this.access = access;
        this.once = once;
        this.registry = registry;
        this.views = views;
    }

    @Transactional
    public Part add(String key, NewPart part) {
        access.require(Permission.ASSET_ADD);
        return once.answer(
                "add part", key, part, Part.class, () -> views.part(registry.register(part)));
    }

    @Transactional
    public Part change(UUID id, long seen, PartChange change) {
        access.require(Permission.ASSET_ADD);
        registry.change(id, seen, change);
        return views.part(id);
    }
}
