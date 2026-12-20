# Security Architecture & Baseline

## Phase 1 Controls

- **HTTP Security Headers**: `helmet` middleware applied globally.
- **CORS**: Restricted to explicit origins configured in `FRONTEND_URL`.
- **Input Validation**: Global `ValidationPipe` strips unknown properties (`whitelist: true`) and rejects unexpected fields (`forbidNonWhitelisted: true`).
- **Safe Error Handling**: `HttpExceptionFilter` prevents stack traces and internal database errors from leaking in `500` responses.
- **Log Redaction**: `nestjs-pino` redacts `authorization`, `cookie`, `set-cookie`, `password`, `newPassword`, `passwordHash`, `refreshToken`, and `token`.
- **Environment Validation**: Startup fails fast via Joi schema if `DATABASE_URL` or 32+ character `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` are missing.

## Phase 2 Authentication & Multi-Tenancy Controls

- **Argon2id Password Hashing**: `PasswordHasher` hashes all passwords with Argon2id (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 1`) and performs dummy-hash verification on unknown emails to mitigate timing-based account enumeration.
- **Session-Backed JWT Access & Rotating Refresh Tokens**:
  - Access tokens contain only `{ sub, sid, type: 'access' }` (no roles/permissions baked into claims).
  - `JwtAuthGuard` verifies both JWT signature and live `auth_sessions` revocation/expiry state on each request, so logout, logout-all, and password resets take effect immediately.
  - Refresh tokens are stored only as SHA-256 hashes in `auth_sessions` with `familyId` tracking. Replaying a rotated refresh token immediately revokes the entire session family and logs `AUTH_REFRESH_TOKEN_REUSED`.
- **Verification & Password Reset Tokens**: Stored only as SHA-256 hashes in `auth_tokens`, single-use via atomic conditional `updateMany`, and password reset revokes all active sessions.
- **Multitenant + Top Admin Isolation**:
  - `TenantAccessGuard` validates active `Membership` and `BranchMembership` in PostgreSQL on every tenant/branch route.
  - Cross-tenant restaurant IDs, branch IDs, and mismatched restaurant+branch pairs are blocked (`403 Forbidden`).
  - Privilege escalation guards prevent non-`OWNER` admins from assigning/modifying `OWNER` memberships or removing the last active `OWNER`.
  - Users with `isPlatformAdmin: true` (Top Admin) can access platform routes (`PlatformAdminGuard`) and inspect/manage across restaurants/branches, while non-platform-admin users remain strictly tenant-isolated.

## Phase 14 Production Hardening Controls

- **Global & Endpoint Rate Limiting (`@nestjs/throttler`)**:
  - Global rate limit configured via `THROTTLE_TTL_MS` (default `60000`) and `THROTTLE_LIMIT` (default `300`) behind `trust proxy = 1`.
  - Tighter brute-force limits applied to `POST /auth/login`, `register`, `register-restaurant`, `forgot-password`, `reset-password` (`25/min`), customer QR order/waiter-call submissions (`30/min`), and feedback submissions (`20/min`).
  - Signed webhook receivers (`PaymentWebhooksController`, `WhatsAppWebhooksController`) and ALB health probes (`HealthController`) use `@SkipThrottle()` and rely on cryptographic HMAC verification or probe fast-paths.
- **Strict Production Environment Guardrails (`env.validation.ts`)**:
  - When `NODE_ENV=production`, startup fails fast if `JWT_ACCESS_SECRET === JWT_REFRESH_SECRET`, if placeholder credentials are present in `DATABASE_URL` or JWT secrets, or if `FRONTEND_URL` is empty.
- **Swagger Exposure Control**:
  - OpenAPI docs at `/api/docs` are automatically disabled when `NODE_ENV=production` unless `ENABLE_SWAGGER=true` is explicitly provided.
- **Transport & Frame Hardening**:
  - `X-Powered-By` disabled (`app.disable('x-powered-by')`), Helmet sets `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, and HSTS headers; production nginx SPAs mirror strict security headers.
- **Secret Hygiene**:
  - `.gitignore` excludes `.env`, `.env.*`, backup `.dump` artifacts, and Playwright reports. Production deployments source secrets from AWS Secrets Manager.
