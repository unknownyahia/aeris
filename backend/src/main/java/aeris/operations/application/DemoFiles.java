package aeris.operations.application;

import aeris.evidence.api.FileKeeper;
import aeris.operations.internal.NightDatabase;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

/**
 * The photos and reports of the demo come with the program. Their rows stand in the demo records, and this brings their
 * content into the store before the first person can ask for it.
 */
@Component
@ConditionalOnExpression("'${spring.flyway.locations}'.contains('db/demo')")
class DemoFiles implements ApplicationRunner {
    private final NightDatabase database;
    private final FileKeeper files;

    DemoFiles(NightDatabase database, FileKeeper files) {
        this.database = database;
        this.files = files;
    }

    @Override
    public void run(ApplicationArguments none) throws IOException {
        Map<UUID, String> known = new HashMap<>();
        database.in(jdbc ->
                jdbc.sql("SELECT storage_key, sha256 FROM files_slice(0, 1)")
                        .query((r, n) -> known.put(r.getObject(1, UUID.class), r.getString(2)))
                        .list());
        for (Resource sample :
                new PathMatchingResourcePatternResolver()
                        .getResources("classpath:db/demo/files/*")) {
            UUID key = UUID.fromString(StringUtils.stripFilenameExtension(sample.getFilename()));
            // An older demo has no such rows, and somebody may have taken a document away.
            if (known.containsKey(key) && !files.isWhole(key, known.get(key)))
                files.put(key, sample.getContentAsByteArray());
        }
    }
}
