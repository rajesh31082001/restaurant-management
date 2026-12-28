# Multi-stage production Dockerfile for @restro/api (NestJS ESM + Prisma 7)
FROM node:24-alpine AS builder
WORKDIR /app

RUN apk add --no-cache python3 make g++

COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/
COPY apps/customer-web/package.json ./apps/customer-web/
COPY apps/admin-web/package.json ./apps/admin-web/

RUN npm ci --workspace=@restro/api --include-workspace-root

COPY apps/api ./apps/api

# Provide a syntactic placeholder only for offline prisma client generation; replaced at runtime
RUN DATABASE_URL="postgresql://user:pass@localhost:5432/restro_management" \
    npx --workspace=@restro/api prisma generate
RUN npm run build --workspace=@restro/api

FROM builder AS migrator
WORKDIR /app
CMD ["npx", "--workspace=@restro/api", "prisma", "migrate", "deploy"]

FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/
COPY apps/customer-web/package.json ./apps/customer-web/
COPY apps/admin-web/package.json ./apps/admin-web/

RUN apk add --no-cache python3 make g++ && \
    npm ci --omit=dev --workspace=@restro/api --include-workspace-root && \
    apk del python3 make g++ && \
    npm cache clean --force

COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/prisma ./apps/api/prisma
COPY --from=builder /app/apps/api/prisma.config.ts ./apps/api/prisma.config.ts

RUN chown -R node:node /app
USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/v1/health/live').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "apps/api/dist/main.js"]
