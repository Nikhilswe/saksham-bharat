# The Saksham web app, served by nginx on :3000. Build context: the repository root.
FROM node:24-alpine AS build
WORKDIR /src
RUN corepack enable
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/contracts packages/contracts
COPY apps/web apps/web
RUN pnpm install --filter "@saksham/web..." --no-frozen-lockfile --ignore-scripts
RUN pnpm --filter @saksham/web exec vite build

FROM nginx:1.27-alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /src/apps/web/dist /usr/share/nginx/html
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --retries=5 CMD wget -q --spider http://127.0.0.1:3000/ || exit 1
