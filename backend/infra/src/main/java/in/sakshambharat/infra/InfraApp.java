package in.sakshambharat.infra;

import io.github.cdklabs.cdknag.AwsSolutionsChecks;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Validations;

/**
 * CDK entrypoint: {@code npx cdk synth -c env=beta} (or prod) from {@code backend/infra}. Every
 * stack is checked with cdk-nag's AWS Solutions rules; an unacknowledged finding fails synth.
 */
public final class InfraApp {
    private InfraApp() {}

    public static void main(String[] args) {
        var app = new App();
        var deployment = Deployment.load((String) app.getNode().tryGetContext("env"));
        build(app, deployment);
        app.synth();
    }

    static SakshamStack build(App app, Deployment deployment) {
        if (deployment.dr().enabled()) new DrStack(app, deployment);
        var stack = new SakshamStack(app, deployment);
        // cdk-nag 3 is a CDK policy-validation plugin: an unacknowledged finding fails app.synth().
        Validations.of(app).addPlugins(new AwsSolutionsChecks(app));
        return stack;
    }
}
