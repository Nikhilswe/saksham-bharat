# Saksham web

The citizen web dashboard shares the API contract with the mobile app. It is intentionally a
thin client: the Java API owns authentication, validation, complaint state transitions and data.

## Local development

Start the backend stack from the repository root, then start this app:

```sh
pnpm stack:start
pnpm --filter @saksham/web dev
```

Open `http://localhost:5188`. The Vite proxy forwards `/v1` to the API, avoiding a separate
development-only CORS policy. In the local backend, enter any valid Indian mobile number and OTP
`123456`.

Select **Report an issue**, grant the required consent, and choose a photo. Allow browser
location access when prompted. Once the worker prepares the draft, refresh the report to
review, edit, and submit it. The local stack uses mock AI and filing providers.

## Deployment

`pnpm --filter @saksham/web build` produces static files in `dist/`. The production CloudFront
distribution should route `/v1/*` to the API origin and all other paths to this static origin so
the browser remains same-origin and never receives cloud credentials or provider keys.
