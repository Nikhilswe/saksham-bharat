// HTTP API (Javalin on virtual threads) and ApiMain (ADR 0024).
plugins {
    id("saksham.java-conventions")
    application
}

application { mainClass = "in.sakshambharat.api.ApiMain" }

dependencies {
    implementation(project(":adapters"))
    implementation(libs.javalin)
    runtimeOnly(libs.logback.classic)
    runtimeOnly(libs.logstash.encoder)

    testImplementation(platform(libs.junit.bom))
    testImplementation(libs.junit.jupiter)
    testRuntimeOnly(libs.junit.launcher)
    testImplementation(libs.assertj)
    testImplementation(platform(libs.testcontainers.bom))
    testImplementation(libs.testcontainers.postgresql)
    testImplementation(libs.testcontainers.core)
    testImplementation(libs.openapi.request.validator)
    testImplementation(libs.awaitility)
    // The end-to-end test runs the worker in-process next to the API.
    testImplementation(project(":worker"))
}

// The API serves the contract generated from packages/contracts (ADR 0013, 0024).
tasks.named<ProcessResources>("processResources") {
    from(rootProject.file("../packages/contracts/openapi")) { include("openapi.json") }
}
