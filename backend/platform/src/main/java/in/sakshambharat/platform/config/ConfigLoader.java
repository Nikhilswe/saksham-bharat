package in.sakshambharat.platform.config;

import com.typesafe.config.Config;
import com.typesafe.config.ConfigException;
import com.typesafe.config.ConfigFactory;
import com.typesafe.config.ConfigParseOptions;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Loads {@code <env>.conf} (which includes {@code application.conf}), resolves environment
 * variables, and binds the result into {@link AppConfig}. Any missing or invalid value fails here,
 * at startup, with the exact key, never later at first use.
 */
public final class ConfigLoader {
    private ConfigLoader() {}

    public static AppConfig load() {
        return load(Environment.fromEnv(System.getenv("SAKSHAM_ENV")));
    }

    public static AppConfig load(Environment environment) {
        return load(environment, ConfigFactory.empty());
    }

    /** {@code overrides} take precedence; tests use them instead of environment variables. */
    public static AppConfig load(Environment environment, Config overrides) {
        try {
            Config unresolved = overrides
                    .withFallback(ConfigFactory.parseResources(environment.resourceName(),
                            ConfigParseOptions.defaults().setAllowMissing(false)))
                    .withFallback(ConfigFactory.systemEnvironment());
            return AppConfig.bind(resolveReportingAllMissing(unresolved, environment).getConfig("saksham"));
        } catch (ConfigException e) {
            throw new IllegalStateException("Invalid configuration for " + environment + ": " + e.getMessage(), e);
        }
    }

    private static final Pattern SUBSTITUTION = Pattern.compile("\\$\\{\\??([^}]+)}");
    private static final int MAX_MISSING = 100;

    /**
     * HOCON stops at the first unresolved {@code ${VAR}}. Operators should see every missing
     * variable at once, so this records each one, stubs it, and resolves again until done.
     */
    private static Config resolveReportingAllMissing(Config config, Environment environment) {
        List<String> missing = new ArrayList<>();
        Config working = config;
        while (true) {
            try {
                Config resolved = working.resolve();
                if (missing.isEmpty()) return resolved;
                throw new IllegalStateException(
                        "Invalid configuration for " + environment + ": missing environment variables " + missing);
            } catch (ConfigException.UnresolvedSubstitution e) {
                Matcher m = SUBSTITUTION.matcher(e.getMessage());
                if (!m.find() || missing.size() >= MAX_MISSING) throw e;
                missing.add(m.group(1));
                working = working.withFallback(ConfigFactory.parseMap(Map.of(m.group(1), "unresolved")));
            }
        }
    }
}
