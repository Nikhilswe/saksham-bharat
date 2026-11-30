# Contributing

## Workflow

- **Trunk-based.** `main` is always releasable and protected by convention:
  changes land through PRs, never by direct push.
- Use short-lived branches: `feat/<scope>-<thing>`, `fix/<scope>-<thing>`,
  `chore/<thing>`. Keep each branch to a few days of work at most.
- PRs use the [template](.github/pull_request_template.md). Include screenshots
  in both themes for any UI change.

## Commits

[Conventional Commits](https://www.conventionalcommits.org/), checked by
commitlint in a git hook and again in CI.

```
feat(capture-voice): show detected-language badge

The citizen needs to see we understood which language they spoke before
the transcript fills in, so they can switch early if it's wrong.
```

- Make commits small and atomic. Each one should build and pass tests.
- The body explains **why**. The diff already shows what changed.
- Suggested scopes are listed in `commitlint.config.js` (`home`, `domain`,
  `ui`, `android`, …).
- `BREAKING CHANGE:` footers drive major version bumps
  (release-please → `CHANGELOG.md`).

## Before you push

`pnpm validate` runs typecheck, lint, format check and tests with coverage.
The git hooks run lint-staged on commit and typecheck on push.

## Rules

- Respect layer boundaries ([ADR 0004](docs/adr/0004-feature-sliced-architecture.md)).
  Lint enforces them.
- Never hard-code strings or colours. Use i18n keys and theme tokens.
- Never skip tests or types to go faster. A bug fix starts with a failing test.
- A `TODO` must reference an issue: `// TODO(#123): …`.
- New dependency categories, native modules, paid services or deviations from
  the brief need an ADR ([template](docs/adr/0000-template.md)).
- Never log PII, and never commit secrets.
