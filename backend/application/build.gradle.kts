// Use cases, one per class. Depends only on the domain and the standard jakarta.inject
// annotations, so it stays independent of Guice and every adapter (ADR 0014, 0024).
plugins { id("saksham.coverage-gate") }

dependencies {
    api(project(":domain"))
    api(libs.jakarta.inject)
    implementation(libs.slf4j.api)

    testImplementation(platform(libs.junit.bom))
    testImplementation(libs.junit.jupiter)
    testRuntimeOnly(libs.junit.launcher)
    testImplementation(libs.assertj)
    testImplementation(libs.mockito)
}
