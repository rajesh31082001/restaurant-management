# System Architecture

## Architectural Pattern

RestroManagement uses a **Modular Monolith** built on NestJS with TypeScript and ES Modules (`"type": "module"`, `"module": "nodenext"`). All business domains live as isolated NestJS modules inside `apps/api/src/modules/` with clean service boundaries so modules can be extracted if future scale requires it.

## Multi-Tenancy Model

- **Platform** hosts multiple independent **Restaurants** (tenants).
- Each **Restaurant** operates one or more **Branches**, each with independent address, IANA timezone, status, and operating hours.
- **Users** are stored globally and connected to tenants through `memberships` (`OWNER`, `RESTAURANT_ADMIN`) and to specific branches through `branch_memberships` (`BRANCH_MANAGER`, `CASHIER`, `WAITER`, `KITCHEN`, `INVENTORY_MANAGER`).
- Tenant and branch isolation are enforced at both the application layer (`TenantAccessGuard` + `@RequirePermissions`, plus branch-scoped query filtering in `BranchesService`) and PostgreSQL schema layer (composite foreign keys `(branchId, restaurantId)`, `(membershipId, restaurantId)`, and `(invitationId, restaurantId)`).

## Security & Guard Pipeline

Global guards execute in order via `SecurityModule`:
1. **`JwtAuthGuard`**: Default-closed authentication for all routes unless marked `@Public()`. Verifies JWT signature (`JWT_ACCESS_SECRET`), validates active non-revoked `auth_sessions` row, and confirms `user.status === ACTIVE`.
2. **`PlatformAdminGuard`**: Enforces `@RequirePlatformAdmin()` (`user.isPlatformAdmin === true`).
3. **`TenantAccessGuard`**: Resolves authoritative `restaurantId` / `branchId` (resolving branch ownership from PostgreSQL when `branchId` is passed), verifies active `Membership` and `BranchMembership` (for non-tenant-wide roles), checks required `Permission`s, and attaches `request.tenantContext`.

## Core & Domain Modules

- `ConfigModule` (Joi env validation in `src/config/env.validation.ts`)
- `LoggerModule` (`nestjs-pino` structured JSON logging + `X-Request-Id` + redaction)
- `PrismaModule` & `RedisModule`
- `SecurityModule` (`PasswordHasher` Argon2id + global guards)
- `AuditModule` (`AuditService` writing transactional `audit_logs`)
- `HealthModule`, `UsersModule`, `AuthModule`, `RestaurantsModule`, `BranchesModule`, `MembershipsModule`, `MenuModule`, `TablesModule`, `OrdersModule`, `KitchenModule`, `BillingModule`, `PaymentsModule`, `RealtimeModule`, `PlatformModule`

## Real-Time Layer (`src/gateways/kitchen.gateway.ts`)

- Socket.IO gateway authenticating staff JWT tokens (against live `auth_sessions`) and customer QR tokens (`table_qr_tokens`).
- Enforces branch membership & `KITCHEN_READ`/`ORDER_READ`/`TABLE_READ` permissions before joining `branch:<branchId>` rooms and immediately emits `kds_snapshot` (including active orders, kitchen tickets, and open waiter calls) on join/reconnect.
- Emits `order.created`, `order.updated`, `kitchen.ticket.created`, `kitchen.ticket.updated`, `waiter_call.created`, `waiter_call.updated`, `table_session.updated`, `invoice.updated`, and `payment.updated` with unique `eventId` envelopes strictly after database transactions commit.

## Billing & Payments Architecture (`src/modules/billing/`, `src/modules/payments/`)

- **GST Engine**: Pure `Decimal` tax calculator supporting configurable `TaxRate` slabs (`CGST_SGST`, `IGST`, `EXEMPT`), both tax-exclusive and tax-inclusive pricing, proportional discounts, and immutable CGST Rule 46 `Invoice` / `InvoiceItem` snapshots + `pdfkit` PDF rendering.
- **Payment Providers**:
  - `RazorpayPaymentProvider` (Razorpay Test Mode & live Orders/Refunds API + `x-razorpay-signature` HMAC-SHA256 raw-body verification)
  - `CashfreePaymentProvider` (Cashfree PG Sandbox/Prod + `x-webhook-signature` Base64 HMAC verification)
  - `DevSandboxPaymentProvider` (Free local dev/test gateway restricted to `NODE_ENV !== 'production'` with real HMAC-SHA256 webhook verification)
  - `UpiDeepLinkProvider` (Free NPCI `upi://pay?pa=...&pn=...&am=...&cu=INR` QR generator — remains `PENDING` until cashier verifies UTR receipt via `confirm-manual`, never auto-paid from client input)

## Customer PWA (`apps/customer-web`)

- Mobile-first React + TypeScript + Vite + Tailwind CSS + shadcn/ui-style components, React Router, TanStack Query, and Zustand.
- QR landing route (`/t/:token`) resolves restaurant/branch/table server-side and isolates cart state per QR token (`localStorage` persisted with idempotency key rotation).

## Staff & Admin Operations Console (`apps/admin-web`)

- Unified role-based React + TypeScript + Vite + Tailwind CSS + TanStack Query + Zustand + Socket.IO application (`port 5174`).
- Navigation, route guards, and interactive controls dynamically adapt to the backend-verified `permissions` array returned by `GET /api/v1/branches/:branchId/context` (supporting Owner, Restaurant Admin, Branch Manager, Waiter, Kitchen, Cashier, and Inventory Manager roles without splitting into separate apps).
