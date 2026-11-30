package in.sakshambharat.api.http;

/** A cohesive set of endpoints (auth, complaints, ops, …); bound into a Guice set. */
public interface RouteGroup {
    void register(Router router);
}
