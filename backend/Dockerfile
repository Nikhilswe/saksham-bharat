# Saksham backend images (ADR 0024). Build context: the repository root, because the API
# bundles packages/contracts/openapi/openapi.json.
#
#   docker build -f backend/Dockerfile --target api    -t saksham-api .
#   docker build -f backend/Dockerfile --target worker -t saksham-worker .
#
# The same images run in every environment; SAKSHAM_ENV (test | beta | prod) selects the config.

# ---- build: compile and package both services once -------------------------------------------
# The official Gradle image already contains the version gradle-wrapper.properties pins, so the
# build never downloads Gradle itself (that download is slow and flaky on many networks).
FROM gradle:9.4.1-jdk21-noble AS build
WORKDIR /src/backend

# Build scripts first, so dependencies stay cached until a build file changes.
COPY backend/settings.gradle.kts ./
COPY backend/gradle gradle
COPY backend/buildSrc buildSrc
COPY backend/domain/build.gradle.kts domain/
COPY backend/platform/build.gradle.kts platform/
COPY backend/application/build.gradle.kts application/
COPY backend/adapters/build.gradle.kts adapters/
COPY backend/api/build.gradle.kts api/
COPY backend/worker/build.gradle.kts worker/
COPY backend/infra/build.gradle.kts infra/
RUN --mount=type=cache,target=/home/gradle/.gradle/caches gradle --no-daemon --quiet help

COPY backend .
COPY packages/contracts/openapi/openapi.json /src/packages/contracts/openapi/openapi.json
# Tests run in CI (`./gradlew check integrationTest`), not in the image build.
RUN --mount=type=cache,target=/home/gradle/.gradle/caches gradle --no-daemon --quiet :api:installDist :worker:installDist

# ---- shared runtime ---------------------------------------------------------------------------
FROM eclipse-temurin:21-jre-noble AS runtime
RUN apt-get update \
    && apt-get install --yes --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --uid 10001 --no-create-home --home-dir /app --shell /usr/sbin/nologin saksham
WORKDIR /app
# Size the heap from the container's memory limit, not the host's.
ENV JAVA_OPTS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError" \
    SAKSHAM_ENV=test
USER saksham

# ---- api --------------------------------------------------------------------------------------
FROM runtime AS api
COPY --from=build --chown=saksham /src/backend/api/build/install/api /app
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=40s --retries=5 \
    CMD curl --fail --silent http://localhost:8080/health/live || exit 1
ENTRYPOINT ["/app/bin/api"]

# ---- worker: also needs ffmpeg to decode video (audio track and keyframes) ----------------------
FROM runtime AS worker
USER root
RUN apt-get update \
    && apt-get install --yes --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*
USER saksham
COPY --from=build --chown=saksham /src/backend/worker/build/install/worker /app
ENTRYPOINT ["/app/bin/worker"]
