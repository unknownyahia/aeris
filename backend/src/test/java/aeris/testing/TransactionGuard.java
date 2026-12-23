package aeris.testing;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.List;
import java.util.Set;
import javax.sql.DataSource;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.jdbc.datasource.DelegatingDataSource;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Outside a transaction nobody tells the database who is asking, so a query would silently find nothing in the real
 * system. In tests it fails loudly. Only the few questions that come before a transaction are allowed.
 */
@Component
class TransactionGuard implements BeanPostProcessor {
    private static final Set<String> ALLOWED =
            Set.of(
                    "aeris.identity.internal.RowRulesTransactionManager",
                    "aeris.identity.internal.WhoIsAskingFilter",
                    "aeris.identity.api.ActorScope",
                    // asks only whether the database answers
                    "aeris.operations.application.Rules");

    @Override
    public Object postProcessAfterInitialization(Object bean, String name) {
        return bean instanceof DataSource source && !(bean instanceof Guarded)
                ? new Guarded(source)
                : bean;
    }

    static final class Guarded extends DelegatingDataSource {
        Guarded(DataSource source) {
            super(source);
        }

        @Override
        public Connection getConnection() throws SQLException {
            if (!TransactionSynchronizationManager.isActualTransactionActive()) {
                List<Class<?>> ours =
                        StackWalker.getInstance(StackWalker.Option.RETAIN_CLASS_REFERENCE)
                                .walk(frames ->
                                        frames.<Class<?>>map(
                                                        StackWalker.StackFrame::getDeclaringClass)
                                                .filter(c ->
                                                        c.getName().startsWith("aeris.")
                                                                && c != Guarded.class)
                                                .limit(1)
                                                .toList());
                if (!ours.isEmpty() && isProduct(ours.getFirst()))
                    throw new IllegalStateException(
                            ours.getFirst().getName() + " asks the database outside a transaction");
            }
            return Questions.counted(super.getConnection());
        }

        private static boolean isProduct(Class<?> type) {
            String name = type.getName().replaceFirst("\\$.*", "");
            return !ALLOWED.contains(name)
                    && type.getProtectionDomain()
                            .getCodeSource()
                            .getLocation()
                            .getPath()
                            .endsWith("/target/classes/");
        }
    }
}
