# The Saksham web app: the mobile app's own screens built for the browser (React Native for Web),
# served by nginx on :3000. Build context: the repository root.
FROM node:24-alpine AS build
WORKDIR /src
RUN corepack enable
# Manifests first, so dependencies stay cached while only source changes.
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/contracts/package.json packages/contracts/
COPY apps/mobile/package.json apps/mobile/
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --filter "@saksham/mobile..." --no-frozen-lockfile --ignore-scripts
COPY packages/contracts packages/contracts
COPY apps/mobile apps/mobile
# Docker Compose is the test environment: the API is on the same origin, sign-in code 123456.
ENV SAKSHAM_DATA_SOURCE=http SAKSHAM_BETA_OTP_CODE=123456
RUN pnpm --filter @saksham/mobile web:build

FROM nginx:1.27-alpine
COPY apps/mobile/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /src/apps/mobile/web/dist /usr/share/nginx/html
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --retries=5 CMD wget -q --spider http://127.0.0.1:3000/ || exit 1
