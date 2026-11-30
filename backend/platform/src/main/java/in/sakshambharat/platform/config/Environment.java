package in.sakshambharat.platform.config;

import java.util.Locale;

/** Where the backend runs (ADR 0024). Picks {@code <env>.conf}. */
public enum Environment {
    TEST, BETA, PROD;

    public static Environment fromEnv(String value) {
        if (value == null || value.isBlank()) return TEST;
        return Environment.valueOf(value.trim().toUpperCase(Locale.ROOT));
    }

    public String resourceName() {
        return name().toLowerCase(Locale.ROOT) + ".conf";
    }
}
