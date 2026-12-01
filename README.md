# Saksham Bharat

**Show the problem in any Indian language. Saksham writes the complaint, files it with the right
department and follows it up until it's fixed.**

A citizen records a short video, speaks, or adds photos. Saksham's AI identifies the issue,
drafts a clear complaint for the citizen to review and edit, routes it to the responsible
department, and tracks it to resolution, with automatic follow-ups and a short video to confirm
the fix.

## Run it with one command

You need Docker (Docker Desktop on macOS/Windows). Nothing else: no accounts, no API keys.

```sh
git clone https://github.com/Nikhilswe/saksham-bharat.git
cd saksham-bharat
docker compose up --build
```

The first build takes a few minutes. Then open **http://localhost:3000**.

Sign in with **any Indian mobile number** (10 digits starting 6–9) and the code **`123456`**.
Locally, AI, SMS and the government portal are simulated, so the whole flow works offline.

| Service        | URL                                                                  |
| -------------- | -------------------------------------------------------------------- |
| **Web app**    | **http://localhost:3000**                                            |
| API            | http://localhost:8088 (contract at `/openapi.json`, docs at `/docs`) |
| API metrics    | http://localhost:9098/metrics                                        |
| Worker metrics | http://localhost:9099/metrics                                        |
| Queue browser  | http://localhost:9325                                                |
| Postgres       | `localhost:5433`, user and password `saksham`                        |

Stop with `docker compose down` (add `-v` to delete the data too).

## What it does

| The citizen's problem                    | What Saksham does                                                               |
| ---------------------------------------- | ------------------------------------------------------------------------------- |
| Forms are English-only and form-first    | Speak or record in any Indian language; no typing                               |
| Nobody knows which office owns the issue | Routes by city rules to the right department; AI only breaks ties               |
| Text complaints get dismissed            | Video, photos and GPS attached as evidence                                      |
| Silence after filing                     | A timeline, scheduled follow-ups, escalation when the deadline slips            |
| Fear of data misuse                      | Consent per purpose, masked phone numbers, an audit trail, data stored in India |

## How it works

```
 app (iOS · Android · web)
   │  upload media straight to S3 (pre-signed, multipart)
   ▼
 API (Java, Javalin) ──► outbox ──► SQS ──► worker
                                           │
            ┌──────────────────────────────┴───────────────────────────────┐
            │ 1. moderate every photo and video frame   (Amazon Rekognition) │
            │ 2. speech → text, any Indian language      (Transcribe/Sarvam) │
            │ 3. identify the issue in the images        (Rekognition labels)│
            │ 4. draft from text only: transcript + sightings + place        │
            │                                            (Amazon Bedrock)    │
            │ 5. hallucination check, rules-first routing, file, follow up   │
            └────────────────────────────────────────────────────────────────┘
```

- **Specialised models per input.** Images go to vision models and speech to speech models, and
  the LLM only ever sees a short text document, so drafting costs about a paisa.
- **Provider factory.** Every AI provider is chosen by configuration; speech providers run as an
  ordered fallback chain.
- **Measured quality.** Hallucination flags, confidence, rejected AI output, and the draft fields
  citizens correct are tracked as metrics, alongside the API, pipeline and filing SLOs.
- **Reliable by design.** Transactional outbox, idempotency keys on every write, optimistic
  concurrency, `SKIP LOCKED` job claiming, an append-only audit log exported hash-chained to
  write-once storage.

## Tech

| Path                 | What                                                                                                                 |
| -------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `apps/mobile`        | React Native app (iOS + Android): TanStack Query, react-hook-form + zod, i18n (English, Hindi; 23 languages planned) |
| `apps/mobile/web`    | The same app on the web (React Native for Web), served by nginx on :3000 in Docker Compose                           |
| `packages/contracts` | The API contract shared by app, web and backend: zod schemas → generated OpenAPI                                     |
| `backend/`           | Java 21: Guice, Javalin on virtual threads, JDBI + Flyway on Postgres, Micrometer                                    |
| `backend/infra`      | AWS CDK (Java): ECS Fargate, RDS/Aurora, S3, SQS, CloudFront, Cognito, alarms, dashboard; checked with cdk-nag       |

Environments: **test** runs entirely in Docker Compose; **beta** and **prod** run in their own
AWS accounts in Mumbai (ap-south-1), with disaster-recovery backups in Hyderabad.

## Develop

**Backend** (JDK 21; Docker for the integration tests):

```sh
cd backend
./gradlew check              # unit tests and coverage gates
./gradlew integrationTest    # Postgres, S3/SQS emulators and the end-to-end journey (Testcontainers)
```

**Mobile app** (Node ≥ 24.3, pnpm 11, JDK 21, Android SDK, Xcode 26+, Ruby + Bundler):

```sh
pnpm install                 # from the repo root, installs every workspace
cd apps/mobile
pnpm env:setup               # creates .env.dev / .env.staging / .env.prod from .env.example
bundle install && pnpm pods  # iOS only
pnpm start                   # Metro
pnpm android                 # dev flavor on emulator/device
pnpm ios                     # dev flavor on simulator
```

**Web app:** `cd apps/mobile && pnpm web` (the mobile app in the browser; proxies the API at http://localhost:3000).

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

## More

- [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Code of conduct](CODE_OF_CONDUCT.md)
- [Mobile design system](apps/mobile/docs/design-system.md) · [Native layer](apps/mobile/docs/native.md)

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
