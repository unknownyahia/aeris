package aeris.identity.application;

import aeris.identity.api.Access;
import aeris.identity.api.OrganisationShort;
import aeris.identity.api.Permission;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Organisations do not see each other in AERIS. Whoever wants to receive something gives the other side a code, and
 * that is the consent: nobody can push a battery to an organisation that did not ask for it.
 */
@Service
public class PartnerService {
    public record Partners(String yourCode, List<OrganisationShort> items) {}

    private final JdbcClient jdbc;
    private final Access access;

    PartnerService(JdbcClient jdbc, Access access) {
        this.jdbc = jdbc;
        this.access = access;
    }

    @Transactional(readOnly = true)
    public Partners partners() {
        access.require(Permission.READ);
        String code =
                jdbc.sql("SELECT partner_code FROM organisation WHERE id = app_organisation()")
                        .query(String.class)
                        .single();
        return new Partners(
                code.substring(0, 5) + "-" + code.substring(5),
                jdbc.sql("SELECT id, name FROM known_partners()")
                        .query(PartnerService::read)
                        .list());
    }

    @Transactional(readOnly = true)
    public OrganisationShort find(String code) {
        access.require(Permission.SHARE);
        return jdbc.sql("SELECT id, name FROM find_partner(?)")
                .param(code)
                .query(PartnerService::read)
                .optional()
                .orElseThrow(() ->
                        Refusal.of(
                                ErrorCode.NOT_FOUND,
                                "code",
                                "Nobody has this code. Ask your partner for it: it stands under Settings, Shared with others."));
    }

    /** For a code that has come into the wrong hands. */
    @Transactional
    public Partners newCode() {
        access.require(Permission.PEOPLE);
        jdbc.sql(
                        "UPDATE organisation SET partner_code = new_partner_code() WHERE id = app_organisation()")
                .update();
        return partners();
    }

    private static OrganisationShort read(ResultSet row, int n) throws SQLException {
        return new OrganisationShort(row.getObject(1, UUID.class), row.getString(2));
    }
}
