# Native layer

`android/` and `ios/` are checked in ([ADR 0002](adr/0002-react-native-bare-new-arch.md)).
The native layer owns **platform settings only**. All product logic lives in
TypeScript. Adding a custom native module requires an ADR.

| Concern                         | Android                                                | iOS                                                                   | Milestone                                    |
| ------------------------------- | ------------------------------------------------------ | --------------------------------------------------------------------- | -------------------------------------------- |
| New Architecture + Hermes       | `gradle.properties`: `newArchEnabled`, `hermesEnabled` | default in RN 0.88                                                    | M1 ✅                                        |
| Flavors dev / staging / prod    | `productFlavors` in `app/build.gradle`                 | build configurations + shared schemes                                 | M1 ✅                                        |
| Env config                      | `react-native-config` via `dotenv.gradle`              | `react-native-config` via `Podfile` `ENVFILES`                        | M1 ✅                                        |
| Release signing                 | env-injected `signingConfigs.release`                  | Xcode automatic signing / CI match (M11)                              | M1 (Android)                                 |
| Permissions + rationale strings | `AndroidManifest.xml`                                  | `Info.plist` `NS*UsageDescription` + `setup_permissions` in `Podfile` | M5–M6 ✅                                     |
| Deep links (`saksham://`)       | intent filter on `MainActivity`                        | `CFBundleURLTypes`                                                    | M8 ✅ (custom scheme; universal links later) |
| Push notifications              | FCM                                                    | APNs                                                                  | Phase 2                                      |
| Bundled fonts                   | `assets/` source set (`app/build.gradle`)              | `scripts/ios/link-fonts.rb` → Resources + `UIAppFonts`                | M2 ✅                                        |
| Background upload               | WorkManager (via library)                              | background URLSession (via library)                                   | Deferred (ADR 0030)                          |
| Secure storage                  | Keystore                                               | Keychain                                                              | Phase 2 (mock tokens in MMKV, ADR 0030)      |
| Splash, icons                   | `res/`                                                 | `Images.xcassets`, `LaunchScreen`                                     | M11                                          |

## Identifiers

| Flavor  | Android applicationId          | iOS bundle ID                  | Display name    |
| ------- | ------------------------------ | ------------------------------ | --------------- |
| dev     | `in.sakshambharat.app.dev`     | `in.sakshambharat.app.dev`     | Saksham Dev     |
| staging | `in.sakshambharat.app.staging` | `in.sakshambharat.app.staging` | Saksham Staging |
| prod    | `in.sakshambharat.app`         | `in.sakshambharat.app`         | Saksham         |

The flavors install side by side on one device.

### Why `` `in` `` is backticked in Kotlin

`in` is a hard keyword in Kotlin, so the generated `package in.sakshambharat.app`
does not compile. The Kotlin sources declare ``package `in`.sakshambharat.app``.
The Android `namespace`, the applicationId and the JVM package name are all
unchanged (`in` is legal in Java and in package names). Keep the backticks
whenever you add a Kotlin file under `android/app/src/main/java/in/…`.

## Flavors and env files

Env files are generated locally and in CI from the committed `.env.example`:

```sh
pnpm env:setup          # creates .env.dev, .env.staging, .env.prod if missing
pnpm env:setup --e2e    # same, with MOCK_PROFILE=e2e (deterministic mocks)
```

Only `.env.example` is committed, and it must never contain secrets.
react-native-config compiles these values into the app binary, so **they are
not secret on a device**. Real secrets belong on the backend.

### Android

- `app/build.gradle` maps each flavor to its file with `project.ext.envConfigFiles`.
- `BuildConfig` is generated in the `namespace` (`in.sakshambharat.app`). The
  flavors suffix the applicationId, so `build_config_package` points
  react-native-config at the right class. ProGuard keeps `BuildConfig`.
- `debuggableVariants` lists every `*Debug` / `*DebugOptimized` variant, so
  debug builds load JS from Metro.
- **Guard:** if the selected env file is missing, the build fails. (By default
  the library silently falls back to `.env`.)

```sh
pnpm android                 # devDebug
pnpm android:staging
pnpm android:prod
cd android && ./gradlew assembleProdRelease
```

### iOS

- Configurations: `Debug` / `Release` (prod), `Debug-Dev` / `Release-Dev`,
  `Debug-Staging` / `Release-Staging`.
- Shared schemes: `Saksham-Dev`, `Saksham-Staging` and `Saksham` (prod).
- Per-configuration build settings: `PRODUCT_BUNDLE_IDENTIFIER`,
  `APP_DISPLAY_NAME` (read by `Info.plist` `CFBundleDisplayName`) and
  `SAKSHAM_ENVFILE`.
- `Podfile` maps every configuration to `:debug`/`:release`, and sets the
  `react-native-config` pod's `ENVFILE` per configuration.
- **Guard:** the `[Saksham] Check env file` build phase runs first and fails
  the build if `SAKSHAM_ENVFILE` is missing.
- **Swift `DEBUG` flag:** React Native's `pod install` adds
  `SWIFT_ACTIVE_COMPILATION_CONDITIONS = DEBUG` only to a configuration named
  exactly `Debug`. The script sets it on `Debug-Dev` and `Debug-Staging` too.
  Without it, `#if DEBUG` in `SceneDelegate.swift` is false and the app looks
  for an embedded bundle instead of Metro ("No script URL provided").
- All of this is produced by an idempotent script. Re-run it after an RN
  upgrade regenerates the Xcode project:

```sh
bundle exec ruby scripts/ios/configure-flavors.rb
pnpm pods
pnpm ios                    # Saksham-Dev / Debug-Dev
pnpm ios:staging
pnpm ios:prod
```

## Signing

- **Android:** release builds use `signingConfigs.release` when the CI
  provides `SAKSHAM_UPLOAD_STORE_FILE`, `SAKSHAM_UPLOAD_STORE_PASSWORD`,
  `SAKSHAM_UPLOAD_KEY_ALIAS` and `SAKSHAM_UPLOAD_KEY_PASSWORD`. Without them,
  release builds fall back to the debug key, for local smoke tests only. Use
  Play App Signing. Keystores are git-ignored.
- **iOS:** set up with the Apple Developer account in M11 (see
  `docs/runbook.md`). CI simulator builds use `CODE_SIGNING_ALLOWED=NO`.

## Toolchain

- Node ≥ 24.3 (`.nvmrc`), pnpm 11 (pinned via `packageManager`). Dependencies
  are hoisted (`pnpm-workspace.yaml`), as Metro and autolinking require.
- JDK 21. Android Studio's bundled JBR works:
  `export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"`.
- Android SDK at `$ANDROID_HOME`, usually `~/Library/Android/sdk`.
- Xcode 26+. CocoaPods comes from the `Gemfile`: `bundle install`, then
  `pnpm pods`.

## Upgrading React Native

Use the [RN Upgrade Helper](https://react-native-community.github.io/upgrade-helper/)
diff. Then re-apply the backticked Kotlin package, re-run
`configure-flavors.rb`, and confirm the guards still fire. Dependabot ignores
`react-native` on purpose (see `docs/runbook.md`).
