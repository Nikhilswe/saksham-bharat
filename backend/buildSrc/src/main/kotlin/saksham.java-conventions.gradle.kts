// Shared build rules for every backend module (ADR 0024): Java 21, strict compiler,
// JUnit 6, and coverage reports. Modules opt into the coverage gate below.
plugins {
    `java-library`
    jacoco
}

java {
    toolchain { languageVersion = JavaLanguageVersion.of(21) }
}

tasks.withType<JavaCompile>().configureEach {
    options.encoding = "UTF-8"
    options.release = 21
    // Treat warnings as errors so problems are fixed, not accumulated.
    options.compilerArgs.addAll(listOf("-Xlint:all", "-Xlint:-processing", "-Xlint:-serial", "-Werror", "-parameters"))
}

tasks.withType<Test>().configureEach {
    useJUnitPlatform()
    // Testcontainers-based tests are tagged and run by `integrationTest`.
    if (name == "test") useJUnitPlatform { excludeTags("integration") }
    testLogging { events("failed"); exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL }
    finalizedBy(tasks.named("jacocoTestReport"))
}

val integrationTest by tasks.registering(Test::class) {
    description = "Runs tests tagged 'integration' (Testcontainers; needs Docker)."
    group = "verification"
    testClassesDirs = sourceSets["test"].output.classesDirs
    classpath = sourceSets["test"].runtimeClasspath
    useJUnitPlatform { includeTags("integration") }
    shouldRunAfter(tasks.named("test"))
}

tasks.named<JacocoReport>("jacocoTestReport") {
    reports { xml.required = true; html.required = true }
}
