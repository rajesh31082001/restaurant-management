# Parameterized multi-stage Dockerfile for Vite React SPAs (customer-web / admin-web)
FROM node:24-alpine AS builder
WORKDIR /app

ARG WORKSPACE=@restro/customer-web
ARG APP_DIR=apps/customer-web

COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/
COPY apps/customer-web/package.json ./apps/customer-web/
COPY apps/admin-web/package.json ./apps/admin-web/

RUN npm ci --workspace=${WORKSPACE} --include-workspace-root

COPY ${APP_DIR} ./${APP_DIR}
RUN npm run build --workspace=${WORKSPACE}

FROM nginx:1.27-alpine AS runner
ARG APP_DIR=apps/customer-web

COPY infrastructure/docker/nginx.spa.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/${APP_DIR}/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1/healthz || exit 1
