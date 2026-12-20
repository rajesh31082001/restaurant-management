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

   For testing customer GPS geolocation on a phone over your local Wi-Fi LAN (`https://<YOUR_PC_IP>:5173`), start the frontends in HTTPS mode (because mobile browsers block `navigator.geolocation` on plain `http://` LAN IPs):
   ```powershell
   npm run dev:customer:https
   npm run dev:admin:https
   ```
   Also set `CUSTOMER_WEB_URL="https://<YOUR_PC_IP>:5173"` in `apps/api/.env` if scanning newly generated table QR codes directly from a phone on the LAN.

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
   npm run test:browser
   ```

5. Verify PostgreSQL backup and isolated restore cleanly:
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .\infrastructure\scripts\verify-backup-restore.ps1
   ```

6. Provision a Top Admin account (reading credentials from env):
   ```powershell
   $env:PLATFORM_ADMIN_EMAIL="admin@example.com"
   $env:PLATFORM_ADMIN_PASSWORD="StrongPassword#123"
   node --env-file=apps/api/.env ./apps/api/dist/scripts/create-platform-admin.js
   ```

## Coding & Safety Standards

- Inspect existing files before modifying them.
- Never trust `restaurantId` or `branchId` from client payloads once tenant/auth modules are introduced.
- Keep `ValidationPipe` strict (`whitelist: true`, `forbidNonWhitelisted: true`).
- Never commit `.env` files or credentials.
