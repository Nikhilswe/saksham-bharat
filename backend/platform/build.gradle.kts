// Cross-cutting infrastructure shared by api and worker: typed config, JSON, logging,
// executors, resilience and the Guice platform module (ADR 0024).
plugins { id("saksham.java-conventions") }

dependencies {
    api(project(":domain"))
    api(libs.guice)
    api(libs.typesafe.config)
    api(libs.jackson.databind)
    api(libs.jackson.jsr310)
    api(libs.jackson.jdk8)
    api(libs.slf4j.api)
    api(libs.resilience4j.retry)
    api(libs.resilience4j.circuitbreaker)
    api(libs.micrometer.core)
    runtimeOnly(libs.logback.classic)
    runtimeOnly(libs.logstash.encoder)

    testImplementation(platform(libs.junit.bom))
    testImplementation(libs.junit.jupiter)
    testRuntimeOnly(libs.junit.launcher)
    testImplementation(libs.assertj)
}
