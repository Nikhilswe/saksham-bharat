rootProject.name = "saksham-backend"

include("domain", "application", "platform", "adapters", "api", "worker", "infra")

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories { mavenCentral() }
}
