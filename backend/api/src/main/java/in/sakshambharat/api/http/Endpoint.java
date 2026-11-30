package in.sakshambharat.api.http;

import in.sakshambharat.application.shared.Caller;
import io.javalin.http.Context;

/** A handler for an authenticated endpoint: receives the resolved caller. */
@FunctionalInterface
public interface Endpoint {
    Reply handle(Context ctx, Caller caller) throws Exception;
}
