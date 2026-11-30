// AWS CDK app (Java): beta and prod stacks in their own accounts, ap-south-1 with DR in
// ap-south-2 (ADR 0011, 0012, 0024). `cdk synth -c env=beta` runs InfraApp via cdk.json.
plugins {
    id("saksham.java-conventions")
    application
}

application { mainClass = "in.sakshambharat.infra.InfraApp" }

dependencies {
    implementation(libs.aws.cdk.lib)
    implementation(libs.constructs)
    implementation(libs.cdk.nag)
    implementation(libs.typesafe.config)

    testImplementation(platform(libs.junit.bom))
    testImplementation(libs.junit.jupiter)
    testRuntimeOnly(libs.junit.launcher)
    testImplementation(libs.assertj)
}
