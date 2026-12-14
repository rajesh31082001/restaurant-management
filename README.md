# RestroManagement — Multi-Tenant Restaurant Management & QR Ordering SaaS

Production-grade multi-tenant SaaS platform enabling independent restaurant businesses (tenants) and their branches to manage digital QR ordering, kitchen operations, billing/GST, payments, inventory, and analytics.

## Repository Structure

```text
restaurant-management/
|-- apps/
|   |-- api/            # NestJS ESM backend (@restro/api)
|   |-- admin-web/      # Staff & Owner React app (upcoming)
|   |-- customer-web/   # Customer QR ordering PWA (upcoming)
|-- packages/
|   |-- shared-types/
|   |-- shared-validation/
|-- infrastructure/
|-- docs/               # Architecture, database, API, security, and status docs
|-- docker-compose.yml  # Local PostgreSQL 16 and Redis 7 services
```

## Tech Stack (Finalized)

- **Backend**: NestJS 12, TypeScript, ESM (`nodenext`), Vitest
- **Database**: PostgreSQL 16 + Prisma 7 (`@prisma/adapter-pg`)
- **Cache / Queues**: Redis 7 (`ioredis`)
- **Validation & API Docs**: `class-validator`, `class-transformer`, Joi env validation, Swagger (`/api/docs`)
- **Logging & Security**: `nestjs-pino` / `pino-http`, `helmet`, centralized `HttpExceptionFilter`

## Prerequisites

- Node.js 22+ (tested on Node 24)
- npm 11+
- Docker Desktop (for local PostgreSQL and Redis)

## Quick Start

1. **Start PostgreSQL and Redis:**
   Ensure root `.env` contains `POSTGRES_PASSWORD=<your_password>`, then run:
   ```powershell
   docker compose up -d
   ```

2. **Configure API environment:**
   Copy `apps/api/.env.example` to `apps/api/.env` and set `DATABASE_URL`, `REDIS_URL`, and JWT secrets.

3. **Install dependencies and run migrations:**
   ```powershell
   npm install
   npx --workspace=@restro/api prisma migrate deploy
   ```

4. **Run the API:**
   ```powershell
   npm run dev:api
   ```
   - API base URL: `http://localhost:3000/api/v1`
   - Health check: `http://localhost:3000/api/v1/health`
   - Swagger UI: `http://localhost:3000/api/docs`

## Useful Commands

```powershell
npm run build:api       # Compile NestJS API
npm run test:api        # Run Vitest unit tests
npm run test:e2e:api    # Run Vitest e2e tests (requires PostgreSQL & Redis)
npm run lint:api        # Run oxlint type-aware checks
npm run format:api      # Format API TypeScript files with Prettier
```

## Documentation

See the `docs/` directory:
- [Development Status](docs/development-status.md)
- [Architecture](docs/architecture.md)
- [Database Design](docs/database-design.md)
- [API Documentation](docs/api-documentation.md)
- [Development Guide](docs/development-guide.md)
- [Deployment Guide](docs/deployment-guide.md)
- [Security](docs/security.md)
- [Changelog](docs/changelog.md)
