# Development Guide

## ESM Conventions (`@restro/api`)

- `"type": "module"` is enabled in `apps/api/package.json`.
- `tsconfig.json` uses `"module": "nodenext"` and `"moduleResolution": "nodenext"`.
- All relative TypeScript imports must end with `.js` (e.g., `import { AppModule } from './app.module.js';`).
- Tests use **Vitest** (`vi.fn()`, `describe`, `it`, `expect`).

## Local Setup

1. Start Docker services from repository root:
   ```powershell
   docker compose up -d
   ```
   - PostgreSQL is exposed on `127.0.0.1:5433`.
   - Redis is exposed on `127.0.0.1:6379`.

2. Configure `apps/api/.env` based on `apps/api/.env.example`.

3. Run Prisma migrations and generate client when schema changes:
   ```powershell
   npx --workspace=@restro/api prisma migrate dev
   npx --workspace=@restro/api prisma generate
   ```

4. Run verification checks:
   ```powershell
   npm run build:api
   npm run test:api
   npm run test:e2e:api
   npm run lint:api
   npm run build:customer
   npm run test:customer
   npm run lint:customer
   npm run build:admin
   npm run test:admin
   npm run lint:admin
   ```

## Coding & Safety Standards

- Inspect existing files before modifying them.
- Never trust `restaurantId` or `branchId` from client payloads once tenant/auth modules are introduced.
- Keep `ValidationPipe` strict (`whitelist: true`, `forbidNonWhitelisted: true`).
- Never commit `.env` files or credentials.
