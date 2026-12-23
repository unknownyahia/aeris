package aeris.shared;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.Statement;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Prepares the throwaway test database. The product itself never deletes or edits history, so tests
 * must come here for it. Works only for the superuser of a throwaway database.
 */
public final class TestDatabase {
    private TestDatabase() {}

    /**
     * An empty database of its own on the same throwaway server, for tests that need the sample records untouched.
     * Returns its address.
     */
    public static String fresh(String name) {
        String shared = System.getenv("SPRING_DATASOURCE_URL");
        if (shared == null || !shared.startsWith("jdbc:postgresql://aeris-test-pg-"))
            throw new IllegalStateException("Only on the throwaway server of the tests");
        try (Connection connection =
                        java.sql.DriverManager.getConnection(
                                shared,
                                System.getenv("SPRING_DATASOURCE_USERNAME"),
                                System.getenv("SPRING_DATASOURCE_PASSWORD"));
                Statement statement = connection.createStatement()) {
            statement.execute("DROP DATABASE IF EXISTS " + name + " WITH (FORCE)");
            statement.execute("CREATE DATABASE " + name);
        } catch (java.sql.SQLException problem) {
            throw new IllegalStateException(problem);
        }
        return shared.substring(0, shared.lastIndexOf('/') + 1) + name;
    }

    /** Runs one statement that the database would refuse, for example to fake a record from the future. */
    public static void withoutHistoryRules(JdbcTemplate jdbc, String sql, Object... arguments) {
        jdbc.execute(
                (ConnectionCallback<Void>)
                        connection -> {
                            setRole(connection, "replica");
                            try (PreparedStatement statement = connection.prepareStatement(sql)) {
                                for (int i = 0; i < arguments.length; i++)
                                    statement.setObject(i + 1, arguments[i]);
                                statement.executeUpdate();
                            } finally {
                                setRole(connection, "origin");
                            }
                            return null;
                        });
    }

    private static void setRole(Connection connection, String role) throws java.sql.SQLException {
        try (Statement statement = connection.createStatement()) {
            statement.execute("SET session_replication_role = " + role);
        }
    }
}
