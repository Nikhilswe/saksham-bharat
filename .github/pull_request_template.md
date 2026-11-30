## What

<!-- One or two sentences. Link the issue: Closes #123 -->

## Why

<!-- The problem this solves. Link an ADR if this introduces or changes a decision. -->

## Screenshots / recordings

<!-- UI changes: light AND dark theme, iOS AND Android where it differs. -->

| Light | Dark |
| ----- | ---- |
|       |      |

## Test evidence

<!-- Commands run, new/changed tests, manual steps on device. -->

## Checklist

- [ ] Conventional Commit messages; each commit is atomic and explains why
- [ ] `pnpm validate` passes locally (typecheck, lint, format, tests + coverage)
- [ ] Tests added/updated; no skipped tests
- [ ] No hard-coded strings (i18n keys for en + hi) and no hard-coded colours/sizes (tokens)
- [ ] Accessibility: labels, 44pt targets, dynamic type, contrast in both themes, Reduce Motion
- [ ] No PII in logs; audit events emitted for complaint actions
- [ ] Docs/ADR updated if behaviour or a decision changed
- [ ] No secrets, no new paid service, no new native module without an ADR
