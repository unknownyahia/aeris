package aeris.operations.internal;

import java.util.function.Function;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The nightly jobs work as the database user `aeris_retention`. It may take checkpoints, check histories and remove what
 * has expired, and it can read no customer data. It opens a connection only while a job runs.
 */
@Component
public class NightDatabase {
    private final TransactionTemplate transactions;
    private final JdbcClient jdbc;
    private final String runAs;

    /** Without a user of its own (only in tests) it borrows the connection of the tests and changes its role. */
    NightDatabase(
            @Value("${spring.datasource.url}") String address,
            @Value("${aeris.retention.username:}") String user,
            @Value("${aeris.retention.password:}") String password,
            @Value("${spring.datasource.username}") String testUser,
            @Value("${spring.datasource.password:}") String testPassword) {
        boolean own = !user.isEmpty();
        var source =
                new DriverManagerDataSource(
                        address, own ? user : testUser, own ? password : testPassword);
        this.transactions = new TransactionTemplate(new JdbcTransactionManager(source));
        this.jdbc = JdbcClient.create(source);
        this.runAs = own ? null : "aeris_retention";
    }

    /** One transaction. */
    public <T> T in(Function<JdbcClient, T> work) {
        return transactions.execute(status -> {
            if (runAs != null) jdbc.sql("SET LOCAL ROLE " + runAs).update();
            return work.apply(jdbc);
        });
    }
}
