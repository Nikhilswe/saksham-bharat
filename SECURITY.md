# Security policy

Saksham Bharat handles citizen video, audio, images and location. We take
reports of vulnerabilities seriously.

## Reporting a vulnerability

**Do not open a public issue.** Email **[SECURITY CONTACT: to be set before this
repository is shared]** with:

- a description of the issue and its impact,
- steps to reproduce or a proof of concept,
- the app version / commit and platform.

We aim to acknowledge reports within 3 business days and to share a remediation
plan within 10 business days. Please give us reasonable time to fix the issue
before any disclosure.

## Scope

- The mobile app in this repository (Android and iOS), including its native
  configuration and build pipeline.
- Out of scope: third-party government portals, and denial-of-service testing.

## Our practices

- No secrets in the repository; only `.env.example` is committed. CI runs a
  secret scan on every push.
- Release signing keys live in CI secrets, never in the repo.
- Logs redact PII (phone numbers, emails, precise GPS).
- See [`docs/privacy-and-security.md`](docs/privacy-and-security.md) for data handling.
