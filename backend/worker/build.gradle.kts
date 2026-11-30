// Background workers: outbox dispatcher, queue consumers and scheduled jobs (ADR 0024).
plugins {
    id("saksham.java-conventions")
    application
}

application { mainClass = "in.sakshambharat.worker.WorkerMain" }

dependencies {
    implementation(project(":adapters"))
    runtimeOnly(libs.logback.classic)
    runtimeOnly(libs.logstash.encoder)

    testImplementation(platform(libs.junit.bom))
    testImplementation(libs.junit.jupiter)
    testRuntimeOnly(libs.junit.launcher)
    testImplementation(libs.assertj)
}
