package aeris.passport.application;

import aeris.evidence.api.ModelDocument;
import aeris.shared.Refusal;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

/**
 * What anyone sees after scanning a label. The database decides what that is (`public_passport`), so a mistake in the program
 * cannot show the health, the owner or a number of this one battery.
 */
@Service
public class PublicPassports {
    /** What is empty stays out. */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Passport(
            String partCode,
            String type,
            String maker,
            String partNumber,
            String category,
            String chemistry,
            BigDecimal nominalVoltageV,
            BigDecimal minimumVoltageV,
            BigDecimal maximumVoltageV,
            BigDecimal ratedCapacityAh,
            BigDecimal ratedEnergyWh,
            BigDecimal massKg,
            Integer expectedCycles,
            Map<String, Object> modelFields,
            boolean retired,
            List<Document> documents) {}

    public record Document(ModelDocument.Kind kind, UUID fileId, String name) {}

    private final JdbcClient jdbc;
    private final ObjectMapper json;

    PublicPassports(JdbcClient jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    /** Unknown, cancelled or no label at all: the answer is always the same, so nobody learns which it was. */
    @Transactional(readOnly = true)
    public Passport of(String label) {
        return jdbc.sql("SELECT public_passport(CAST(? AS bpchar))::text")
                .param(label.length() == 26 ? label : "")
                .query(String.class)
                .optional()
                .map(found -> json.readValue(found, Passport.class))
                .orElseThrow(() -> Refusal.notFound("This label"));
    }
}
