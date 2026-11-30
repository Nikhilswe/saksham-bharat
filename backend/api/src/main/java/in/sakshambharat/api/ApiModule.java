package in.sakshambharat.api;

import com.google.inject.AbstractModule;
import com.google.inject.multibindings.Multibinder;
import in.sakshambharat.api.http.HttpServer;
import in.sakshambharat.api.http.RouteGroup;
import in.sakshambharat.api.routes.AccountRoutes;
import in.sakshambharat.api.routes.BillingRoutes;
import in.sakshambharat.api.routes.ComplaintRoutes;
import in.sakshambharat.api.routes.HealthRoutes;
import in.sakshambharat.api.routes.OpsRoutes;
import in.sakshambharat.platform.concurrent.ManagedService;

/** The API process: the HTTP server plus every route group. */
public final class ApiModule extends AbstractModule {
    @Override
    protected void configure() {
        var routes = Multibinder.newSetBinder(binder(), RouteGroup.class);
        routes.addBinding().to(HealthRoutes.class);
        routes.addBinding().to(AccountRoutes.class);
        routes.addBinding().to(ComplaintRoutes.class);
        routes.addBinding().to(OpsRoutes.class);
        routes.addBinding().to(BillingRoutes.class);

        Multibinder.newSetBinder(binder(), ManagedService.class).addBinding().to(HttpServer.class);
    }
}
