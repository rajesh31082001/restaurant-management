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

## WhatsApp Business Automation Architecture (`src/modules/integrations/whatsapp/`, `src/modules/notifications/`)

- **Provider Transport Abstraction**:
  - `MetaWhatsAppProvider` integrates with Meta WhatsApp Business Cloud API (`Graph API v21.0` approved `template` messages) and validates webhook authenticity via `X-Hub-Signature-256` HMAC-SHA256 verification.
  - `DevWhatsAppProvider` provides a non-production sandbox outbox (strictly rejected if `NODE_ENV === 'production'`).
- **Asynchronous Dispatch & Retries (`NotificationsQueueService`)**:
  - Uses BullMQ (`whatsapp-notifications` queue backed by Redis) with exponential backoff retries (`3` attempts, `250ms` initial exponential backoff) and sanitized tenant-scoped `jobId` deduplication so duplicate domain/webhook triggers cannot spam recipients.
- **Policy, Opt-In & Category Separation**:
  - Separates `UTILITY` (order updates, bill, receipt, feedback request), `MARKETING` (promotional campaigns), `STAFF_ALERT`, and `SERVICE_RECOVERY`.
  - Evaluates `CustomerConsent` opt-in/opt-out (`ORDER_UPDATES`, `RECEIPTS`, `MARKETING`) before enqueuing; logs skipped sends (`SKIPPED_OPTED_OUT`, `SKIPPED_NO_CONSENT`, `SKIPPED_DISABLED`), requires approved templates, and revokes consent automatically when inbound Meta webhooks contain opt-out keywords (`STOP`, `UNSUBSCRIBE`, `OPT OUT`).

## Inventory & Recipe Architecture (`src/modules/inventory/`)

- **Branch-Isolated Stock & Concurrency Safety**: Ingredient catalog, suppliers, and recipes (`Recipe` / `RecipeItem` supporting optional `MenuItemVariant` overrides and compatible metric unit conversions) are shared per tenant while `BranchInventoryStock` tracks exact branch quantities (`Decimal(12,3)`). All stock mutations lock target branch stock rows in ascending `inventoryItemId` order via `SELECT ... FOR UPDATE` inside PostgreSQL `$transaction` blocks to eliminate race conditions and deadlocks under concurrent orders.
- **Configured Policies & Reversals**: `RestaurantSettings` stores `StockShortagePolicy` (`BLOCK_ORDER_ACCEPTANCE`, `ALLOW_NEGATIVE_WITH_ALERT`, `DISABLED`), `StockReversalPolicy` (`ALWAYS_REVERSE`, `REVERSE_BEFORE_PREPARING_ONLY`, `NEVER_AUTO_REVERSE`), and `autoMarkSoldOutOnLowStock`. Reversal tracks net `ORDER_DEDUCTION` + `ORDER_REVERSAL` movements per `orderId` to guarantee idempotency.
- **Auto Sold-Out & Low-Stock Alerts**: Crossing `reorderLevel` triggers `LOW_STOCK_ALERT_TRIGGERED` audit logs and optional staff WhatsApp `LOW_STOCK_ALERT` dispatch; insufficient ingredients automatically flag `MenuItemBranchAvailability.isSoldOut = true` (`autoSoldOutByInventory: true`) and restore availability upon restocking without disturbing manual chef overrides.

## Owner Analytics, Excel Export & Scheduled Reporting Architecture (`src/modules/reports/`)

- **Real PostgreSQL Analytics & Branch-Timezone Boundaries**: Reports convert local calendar filter dates (`startDate`, `endDate`) to exact UTC windows using IANA timezone resolution (`reports-timezone.ts`), enforce `report:read` RBAC + restaurant/branch tenancy checks, and compute all monetary figures via `Prisma.Decimal` directly from PostgreSQL orders, invoices, payments, refunds, and inventory stocks.
- **Downloadable Excel Workbook (`.xlsx`)**: Per product decision, analytics exports generate multi-sheet `.xlsx` files via `exceljs` (replacing Google Sheets sync) with audit records in `report_export_logs`.
- **11 PM Daily Summary Scheduler**: A 15-minute scheduler tick inspects active branches whose local clock is `23:xx`, stores idempotent `DailySalesSummary` rows keyed by `(branchId, summaryDate)`, and dispatches `DAILY_SALES_REPORT` WhatsApp summaries to owners once per branch per day.

## Customer Feedback & Google Review Policy (`src/modules/feedback/`)

- **Equal Invitation Policy**: Both positive (`4–5`) and negative (`1–3`) reviewers receive identical public Google Review invitations whenever `Branch.googleReviewUrl` is configured (no selective gating), while negative ratings (`<= feedbackLowRatingThreshold`) additionally trigger private `SERVICE_RECOVERY_ALERT` owner notifications and `ServiceRecoveryStatus` workflow tracking.
- **Engagement Tracking**: Customer click events on the Google Review invitation are tracked via `POST /api/v1/qr/resolve/:token/feedback/:feedbackId/google-review-click` scoped strictly to the resolved branch/restaurant.
