package in.sakshambharat.api.http;

import io.javalin.http.Context;

/** A handler for a public endpoint (sign-in, webhooks, health). */
@FunctionalInterface
public interface PublicEndpoint {
    Reply handle(Context ctx) throws Exception;
}
