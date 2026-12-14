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
- **Multi-Tenant Isolation & Centralized RBAC**:
  - `TenantAccessGuard` validates active `Membership` and `BranchMembership` in PostgreSQL on every tenant/branch route.
  - Cross-tenant restaurant IDs, branch IDs, and mismatched restaurant+branch pairs are blocked (`403 Forbidden`).
  - Privilege escalation guards prevent non-`OWNER` admins from assigning/modifying `OWNER` memberships or removing the last active `OWNER`.
- **Email Delivery Note**: `AuthEmailService` currently acts as a Phase 2 non-sending stub until an email provider (e.g., Amazon SES) is integrated in a later phase; raw verification/reset tokens are never returned in HTTP responses.
