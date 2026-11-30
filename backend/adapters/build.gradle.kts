// Implementations of the domain ports: Postgres, AWS, auth, AI providers, portals, billing,
// plus the Guice module that picks adapters per environment from config (ADR 0024).
plugins { id("saksham.java-conventions") }

dependencies {
    api(project(":application"))
    api(project(":platform"))

    implementation(libs.hikari)
    implementation(libs.postgresql)
    implementation(libs.flyway.core)
    runtimeOnly(libs.flyway.postgresql)
    implementation(libs.jdbi.core)
    implementation(libs.jdbi.postgres)
    compileOnly(libs.spotbugs.annotations)
    implementation(libs.nimbus.jose.jwt)
    implementation(libs.micrometer.prometheus)
    implementation(libs.micrometer.cloudwatch)

    implementation(platform(libs.awssdk.bom))
    implementation(libs.awssdk.s3)
    implementation(libs.awssdk.sqs)
    implementation(libs.awssdk.sns)
    implementation(libs.awssdk.cognito)
    implementation(libs.awssdk.bedrockruntime)
    implementation(libs.awssdk.rekognition)
    implementation(libs.awssdk.transcribe)
    implementation(libs.awssdk.translate)

    testImplementation(platform(libs.junit.bom))
    testImplementation(libs.junit.jupiter)
    testRuntimeOnly(libs.junit.launcher)
    testImplementation(libs.assertj)
    testImplementation(libs.mockito)
    testImplementation(platform(libs.testcontainers.bom))
    testImplementation(libs.testcontainers.postgresql)
    testImplementation(libs.testcontainers.junit)
    testRuntimeOnly(libs.logback.classic)
}
