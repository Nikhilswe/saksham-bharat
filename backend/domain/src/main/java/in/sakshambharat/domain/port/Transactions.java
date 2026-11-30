package in.sakshambharat.domain.port;

import java.util.function.Supplier;

/**
 * Runs work in one database transaction. Repository calls made inside {@code work} join it,
 * so a state change and its outbox event commit or roll back together.
 */
public interface Transactions {
    <T> T inTransaction(Supplier<T> work);

    default void run(Runnable work) {
        inTransaction(() -> {
            work.run();
            return null;
        });
    }
}
