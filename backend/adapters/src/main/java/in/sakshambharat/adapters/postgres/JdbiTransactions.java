package in.sakshambharat.adapters.postgres;

import com.google.inject.Inject;
import com.google.inject.Singleton;
import in.sakshambharat.domain.port.Transactions;
import java.util.function.Function;
import java.util.function.Supplier;
import org.jdbi.v3.core.Handle;
import org.jdbi.v3.core.Jdbi;

/**
 * Transactions for JDBI repositories. The open handle is kept per thread, so repository calls
 * inside {@link #inTransaction} join it, and nested calls join the outer transaction. Each
 * unit of work stays on one (virtual) thread, so a ThreadLocal is the right scope.
 */
@Singleton
public final class JdbiTransactions implements Transactions {
    private final Jdbi jdbi;
    private final ThreadLocal<Handle> current = new ThreadLocal<>();

    @Inject
    public JdbiTransactions(Jdbi jdbi) {
        this.jdbi = jdbi;
    }

    @Override
    public <T> T inTransaction(Supplier<T> work) {
        if (current.get() != null) return work.get();
        return jdbi.inTransaction(handle -> {
            current.set(handle);
            try {
                return work.get();
            } finally {
                current.remove();
            }
        });
    }

    /** Runs {@code call} on the current transaction's handle, or on a short-lived one outside a transaction. */
    public <T> T withHandle(Function<Handle, T> call) {
        var handle = current.get();
        return handle != null ? call.apply(handle) : jdbi.withHandle(call::apply);
    }
}
