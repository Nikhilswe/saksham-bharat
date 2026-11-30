// Pure domain: entities, value objects, policies and ports. No frameworks (ADR 0014, 0024).
plugins { id("saksham.coverage-gate") }

dependencies {
    implementation(libs.libphonenumber)

    testImplementation(platform(libs.junit.bom))
    testImplementation(libs.junit.jupiter)
    testRuntimeOnly(libs.junit.launcher)
    testImplementation(libs.assertj)
}
