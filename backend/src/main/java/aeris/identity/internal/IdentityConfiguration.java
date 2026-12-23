package aeris.identity.internal;

import aeris.identity.api.ActorScope;
import javax.sql.DataSource;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;
import org.springframework.transaction.PlatformTransactionManager;

@Configuration
class IdentityConfiguration {
    /** The only transaction manager of AERIS. Another one would forget to say who is asking. */
    @Bean
    @Primary
    PlatformTransactionManager transactionManager(
            DataSource database,
            ActorScope scope,
            @Value("${aeris.database.run-as:}") String runAs,
            @Value("${aeris.database.keep-every-way:false}") boolean keepAll) {
        return new RowRulesTransactionManager(database, scope, runAs, keepAll);
    }
}
