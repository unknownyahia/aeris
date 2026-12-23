package aeris.identity.internal;

import aeris.identity.api.Actor;
import aeris.identity.api.ActorScope;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.datasource.ConnectionHolder;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.transaction.CannotCreateTransactionException;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Tells PostgreSQL who is asking, at the start of every transaction. The row rules of the database do the rest:
 * without an organisation they show nothing, which is the safe default.
 */
public class RowRulesTransactionManager extends JdbcTransactionManager {
    // The last argument is true: these values end with the transaction, so a pooled connection
    // carries nothing over.
    private static final String WHO =
            "SELECT set_config('app.organisation_id', ?, true), set_config('app.person_id', ?, true), set_config('plan_cache_mode', ?, true)";

    /**
     * With the row rules, the database often thinks longer about how to answer than it needs for the answer. For a page it
     * thinks once for each question and connection, and keeps the way. Whatever writes can have thousands of rows, so there
     * it looks at the numbers first, and decides after five times. The tests keep the way there too. So they see on the
     * first day what a customer would see after the sixth file.
     */
    private static final String KEEP = "force_generic_plan";

    private final transient ActorScope scope;
    private final String runAs;
    private final String forWork;

    /** `runAs` is only for tests, whose pool belongs to the administrator of a throwaway database. */
    public RowRulesTransactionManager(
            DataSource database, ActorScope scope, String runAs, boolean keepAll) {
        super(database);
        this.scope = scope;
        this.runAs = runAs;
        this.forWork = keepAll ? KEEP : "auto";
        if (!runAs.matches("[a-z_]*")) throw new IllegalArgumentException("Not a database user");
    }

    @Override
    protected void doBegin(Object transaction, TransactionDefinition definition) {
        super.doBegin(transaction, definition);
        ConnectionHolder holder =
                (ConnectionHolder)
                        TransactionSynchronizationManager.getResource(obtainDataSource());
        Actor actor = scope.current();
        try {
            if (!runAs.isEmpty())
                try (Statement role = holder.getConnection().createStatement()) {
                    role.execute("SET LOCAL ROLE " + runAs);
                }
            try (PreparedStatement who = holder.getConnection().prepareStatement(WHO)) {
                who.setString(1, text(actor.organisation()));
                who.setString(2, text(actor.person()));
                who.setString(3, definition.isReadOnly() ? KEEP : forWork);
                who.execute();
            }
        } catch (SQLException problem) {
            // Without this answer nothing may run. The caller rolls back and gives the connection
            // back.
            doCleanupAfterCompletion(transaction);
            throw new CannotCreateTransactionException(
                    "The database was not told who is asking", problem);
        }
    }

    private static String text(UUID id) {
        return id == null ? "" : id.toString();
    }
}
