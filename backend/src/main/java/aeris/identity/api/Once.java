package aeris.identity.api;

import aeris.shared.ErrorCode;
import aeris.shared.EvidenceHash;
import aeris.shared.Refusal;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

/**
 * Lets a request that creates something arrive twice without creating it twice. The browser sends the same key again
 * after a lost connection and gets the first answer. Claim, work and answer are one transaction: either all or nothing.
 */
@Component
public class Once {
    private final JdbcClient jdbc;
    private final Access access;
    private final ObjectMapper json;

    public Once(JdbcClient jdbc, Access access, ObjectMapper json) {
        this.jdbc = jdbc;
        this.access = access;
        this.json = json;
    }

    /** For things inside the current organisation. */
    @Transactional(propagation = Propagation.MANDATORY)
    public <T> T answer(
            String operation, String key, Object request, Class<T> type, Supplier<T> work) {
        return answer(operation, access.organisation(), key, request, type, work);
    }

    /** For the one thing that happens before somebody belongs to an organisation: creating it. */
    @Transactional(propagation = Propagation.MANDATORY)
    public <T> T answerOutside(
            String operation, String key, Object request, Class<T> type, Supplier<T> work) {
        return answer(operation, null, key, request, type, work);
    }

    public static void checkKey(String key) {
        if (key == null || key.length() < 8 || key.length() > 128)
            throw Refusal.of(
                    ErrorCode.BAD_REQUEST, "Idempotency-Key", "Use 8 to 128 random characters.");
    }

    public static Refusal usedForSomethingElse() {
        return Refusal.of(
                ErrorCode.IDEMPOTENCY_CONFLICT,
                "This Idempotency-Key was already used for something else. Use a new one.");
    }

    private <T> T answer(
            String operation,
            UUID organisation,
            String key,
            Object request,
            Class<T> type,
            Supplier<T> work) {
        checkKey(key);
        String asked = EvidenceHash.of(operation, organisation, json.writeValueAsString(request));
        boolean first =
                jdbc.sql(
                                        """
                                        INSERT INTO answered_request (person_id, key, operation, request_sha256)
                                        VALUES (?, ?, ?, ?) ON CONFLICT (person_id, key) DO NOTHING
                                        """)
                                .params(access.person(), key, operation, asked)
                                .update()
                        == 1;
        if (first) {
            T answer = work.get();
            jdbc.sql(
                            "UPDATE answered_request SET answer = ?::jsonb WHERE person_id = ? AND key = ?")
                    .params(json.writeValueAsString(answer), access.person(), key)
                    .update();
            return answer;
        }
        // The insert waited until the first request was finished, so its answer is there now.
        record Earlier(String request, String answer) {}
        Earlier earlier =
                jdbc.sql(
                                "SELECT request_sha256, answer::text FROM answered_request WHERE person_id = ? AND key = ?")
                        .params(access.person(), key)
                        .query((row, n) -> new Earlier(row.getString(1), row.getString(2)))
                        .single();
        if (!earlier.request().equals(asked)) throw usedForSomethingElse();
        return json.readValue(earlier.answer(), type);
    }
}
