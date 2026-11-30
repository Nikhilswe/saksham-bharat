package in.sakshambharat.application.pipeline;

import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ExecutorService;
import java.util.function.Function;
import java.util.function.Supplier;

/** Fan-out on the I/O executor (virtual threads), rethrowing a task's own exception. */
final class Async {
    private Async() {}

    static <T> CompletableFuture<T> supply(ExecutorService io, Supplier<T> work) {
        return CompletableFuture.supplyAsync(work, io);
    }

    /** Runs {@code work} for every item concurrently and returns the results in order. */
    static <I, T> List<T> all(ExecutorService io, List<I> items, Function<I, T> work) {
        return items.stream().map(item -> supply(io, () -> work.apply(item))).toList()
                .stream().map(Async::join).toList();
    }

    static <T> T join(CompletableFuture<T> future) {
        try {
            return future.join();
        } catch (CompletionException e) {
            if (e.getCause() instanceof RuntimeException runtime) throw runtime;
            throw e;
        }
    }
}
