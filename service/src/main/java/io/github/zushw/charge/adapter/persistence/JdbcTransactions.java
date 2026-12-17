package io.github.zushw.charge.adapter.persistence;

import io.github.zushw.charge.application.Transactions;
import java.util.function.Supplier;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

@Component
class JdbcTransactions implements Transactions {

    private final TransactionTemplate template;

    JdbcTransactions(PlatformTransactionManager manager) {
        this.template = new TransactionTemplate(manager);
        // The second look for a key, taken after the lock, has to see what was just committed.
        template.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    }

    @Override
    public <T> T run(Supplier<T> work) {
        return template.execute(status -> work.get());
    }
}
