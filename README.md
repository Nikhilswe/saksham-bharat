# Saksham Bharat

A voice- and video-first civic app for India. A citizen records a short video,
or speaks (optionally adding photos), in any Indian language. Saksham then:

1. understands the issue,
2. drafts a structured complaint for the citizen to review and edit,
3. files it with the right department,
4. tracks it and follows up automatically.

The repo holds the React Native app and the Java backend (API, workers and AWS
infrastructure). The app runs against realistic mock adapters, so every loading,
empty, error and offline state can be exercised without a backend. See
[`PLAN.md`](PLAN.md) for milestones.

## Repository layout

This is a pnpm monorepo ([ADR 0010](docs/adr/0010-monorepo-with-shared-contracts.md)):

| Path                 | What                                                                                                    |
| -------------------- | ------------------------------------------------------------------------------------------------------- |
| `apps/mobile`        | React Native app (iOS + Android)                                                                        |
| `packages/contracts` | Wire contracts shared by app and backend (zod schemas, types, OpenAPI)                                  |
| `backend/`           | Java 21 backend: API, workers, adapters and the AWS CDK app ([ADR 0024](docs/adr/0024-java-backend.md)) |
| `docs/`              | ADRs, architecture, plans ([mobile](docs/plans/mobile.md))                                              |

## Quick start (mobile app)

Prerequisites: Node ≥ 24.3, pnpm 11, JDK 21, Android SDK, Xcode 26+, Ruby +
Bundler. Details are in [`apps/mobile/docs/native.md`](apps/mobile/docs/native.md#toolchain).

```sh
pnpm install                 # from the repo root, installs every workspace
cd apps/mobile
pnpm env:setup               # creates .env.dev / .env.staging / .env.prod from .env.example
bundle install && pnpm pods  # iOS only

pnpm start                   # Metro
pnpm android                 # dev flavor on emulator/device
pnpm ios                     # dev flavor on simulator
```

## Quick start (backend)

The whole backend runs locally in Docker, with no AWS account and no paid
services: Postgres, an S3 emulator, an SQS emulator, the API and the worker.
AI, the government portal and SMS are mocked; the OTP is always `123456`.

```sh
pnpm stack:up        # build and start; rebuilds on code changes (Ctrl-C to stop)
pnpm stack:start     # the same, in the background, waiting until healthy
pnpm stack:logs      # follow logs
pnpm stack:down      # stop (pnpm stack:reset also deletes the data)
```

| Service        | URL                                                                      |
| -------------- | ------------------------------------------------------------------------ |
| API            | http://localhost:8088 (contract at `/openapi.json`, explorer at `/docs`) |
| API metrics    | http://localhost:9098/metrics                                            |
| Worker metrics | http://localhost:9099/metrics                                            |
| Queue browser  | http://localhost:9325                                                    |
| Postgres       | `localhost:5433`, user and password `saksham`                            |

Developing the backend itself needs only JDK 21 (and Docker for the integration
tests):

```sh
cd backend
./gradlew check              # unit tests and coverage gates
./gradlew integrationTest    # Postgres and the end-to-end journey in Testcontainers
```

Deploying to the beta and prod AWS accounts is in the [runbook](docs/runbook.md).

## Scripts (run in `apps/mobile`)

| Script                                              | What it does                                                |
| --------------------------------------------------- | ----------------------------------------------------------- |
| `pnpm android` / `android:staging` / `android:prod` | Run a flavor on Android                                     |
| `pnpm ios` / `ios:staging` / `ios:prod`             | Run a flavor on iOS                                         |
| `pnpm typecheck`                                    | `tsc --noEmit` (strict, `noUncheckedIndexedAccess`)         |
| `pnpm lint`                                         | ESLint, including architecture boundaries and i18n literals |
| `pnpm format` / `format:check`                      | Prettier                                                    |
| `pnpm test` / `test:coverage`                       | Jest + React Native Testing Library, with a coverage gate   |
| `pnpm validate`                                     | Everything CI runs before the native builds                 |

## Flavors & environment

There are three flavors: `dev`, `staging` and `prod`. They install side by side
(`in.sakshambharat.app[.dev|.staging]`). Each reads `.env.<flavor>` through
react-native-config. The build **fails** if that file is missing. Keys are
documented in [`apps/mobile/.env.example`](apps/mobile/.env.example).

## Docs

- [Plans](PLAN.md) · [Architecture](docs/architecture.md) and the [ADRs](docs/adr/)
- [Runbook](docs/runbook.md): deploying, migrations, alarms
- [Native layer](apps/mobile/docs/native.md)
- [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Code of conduct](CODE_OF_CONDUCT.md)

- [Design system](apps/mobile/docs/design-system.md)

## Troubleshooting

| Symptom                                        | Fix                                                                              |
| ---------------------------------------------- | -------------------------------------------------------------------------------- |
| `Missing .env.<flavor>` build error            | `pnpm env:setup`                                                                 |
| `Unable to locate a Java Runtime`              | Set `JAVA_HOME` to JDK 21 (see apps/mobile/docs/native.md)                       |
| `SDK location not found`                       | `export ANDROID_HOME=~/Library/Android/sdk` or create `android/local.properties` |
| Pods out of date after pulling                 | `pnpm pods`                                                                      |
| iOS scheme or bundle ID wrong after RN upgrade | `bundle exec ruby scripts/ios/configure-flavors.rb`                              |
| Metro can't resolve a package                  | Check `pnpm-workspace.yaml` still has `nodeLinker: hoisted`                      |
| Port 8081 in use by another project            | `pnpm start --port 8082` (see apps/mobile/docs/native.md)                        |

## License

Proprietary. All rights reserved. See [LICENSE](LICENSE).
