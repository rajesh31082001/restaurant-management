# API Documentation

- **Base URL**: `/api/v1`
- **Interactive Swagger UI**: `/api/docs`

## Response & Error Standards

All unhandled and HTTP exceptions are normalized by `HttpExceptionFilter`:

```json
{
  "statusCode": 404,
  "error": "Not Found",
  "message": "Cannot GET /api/v1/example",
  "timestamp": "2026-12-14T17:45:00.000Z",
  "path": "/api/v1/example",
  "requestId": "..."
}
```

## Phase 1 Endpoints

| Method | Path | Access | Description |
|---|---|---|---|
| `GET` | `/api/v1` | Public | Root service check |
| `GET` | `/api/v1/health` | Public | Readiness check (PostgreSQL + Redis) |
| `GET` | `/api/v1/health/live` | Public | Process liveness check |
| `GET` | `/api/v1/health/ready` | Public | Dependency readiness alias |

## Phase 2 Endpoints

### Auth (`/api/v1/auth`)

| Method | Path | Access | Description |
|---|---|---|---|
| `POST` | `/api/v1/auth/register` | Public | Register a global user account |
| `POST` | `/api/v1/auth/register-restaurant` | Public | Register owner, restaurant, settings, and initial branch |
| `POST` | `/api/v1/auth/login` | Public | Authenticate with email/password |
| `POST` | `/api/v1/auth/refresh` | Public | Rotate refresh token (with reuse detection) |
| `POST` | `/api/v1/auth/logout` | Bearer JWT | Revoke current session |
| `POST` | `/api/v1/auth/logout-all` | Bearer JWT | Revoke all active sessions for user |
| `GET` | `/api/v1/auth/sessions` | Bearer JWT | List active sessions for user |
| `DELETE` | `/api/v1/auth/sessions/:sessionId` | Bearer JWT | Revoke a specific user session |
| `GET` | `/api/v1/auth/me` | Bearer JWT | Get current user profile and active memberships |
| `POST` | `/api/v1/auth/forgot-password` | Public | Request password reset token (anti-enumeration response) |
| `POST` | `/api/v1/auth/reset-password` | Public | Reset password and revoke all sessions |
| `POST` | `/api/v1/auth/verify-email` | Public | Verify email address with token |
| `POST` | `/api/v1/auth/resend-verification` | Bearer JWT | Queue a new email verification token |
| `POST` | `/api/v1/auth/accept-invitation` | Public | Create new staff account and accept invitation token |

### Users (`/api/v1/users`)

| Method | Path | Access | Description |
|---|---|---|---|
| `GET` | `/api/v1/users/me` | Bearer JWT | Get current user profile and memberships |
| `PATCH` | `/api/v1/users/me` | Bearer JWT | Update profile (`name`, `phone`) |

## Phase 3 Endpoints

### Restaurants (`/api/v1/restaurants`)

| Method | Path | Access / Permission | Description |
|---|---|---|---|
| `GET` | `/api/v1/restaurants` | Bearer JWT | List restaurants where user has active membership |
| `POST` | `/api/v1/restaurants` | Bearer JWT | Create a new restaurant owned by current user |
| `GET` | `/api/v1/restaurants/:restaurantId` | `restaurant:read` | Get restaurant profile, GSTIN, logo, and settings |
| `PATCH` | `/api/v1/restaurants/:restaurantId` | `restaurant:update` | Update restaurant profile, legal/GSTIN info, logo, and settings |

### Branches

| Method | Path | Permission | Description |
|---|---|---|---|
| `GET` | `/api/v1/restaurants/:restaurantId/branches` | `branch:read` | List branches (filtered to assigned branches for branch-level staff) |
| `POST` | `/api/v1/restaurants/:restaurantId/branches` | `branch:create` | Create branch with address, IANA timezone, and operating hours |
| `GET` | `/api/v1/restaurants/:restaurantId/branches/:branchId` | `branch:read` | Get branch details and operating hours |
| `PATCH` | `/api/v1/restaurants/:restaurantId/branches/:branchId` | `branch:update` | Update branch profile, address, timezone, and operating hours |
| `PATCH` | `/api/v1/restaurants/:restaurantId/branches/:branchId/status` | `branch:update` | Activate, deactivate, or close a branch |
| `GET` | `/api/v1/branches/:branchId` | `branch:read` | Get assigned branch details |
| `PATCH` | `/api/v1/branches/:branchId` | `branch:update` | Update assigned branch details |
| `PATCH` | `/api/v1/branches/:branchId/status` | `branch:update` | Update assigned branch status |

### Memberships, Staff Invitations & RBAC

| Method | Path | Permission / Access | Description |
|---|---|---|---|
| `GET` | `/api/v1/restaurants/:restaurantId/context` | `restaurant:read` | Validate tenant context and effective permissions |
| `GET` | `/api/v1/restaurants/:restaurantId/rbac/roles` | `membership:read` | View RBAC role-permission catalog and caller permissions |
| `GET` | `/api/v1/restaurants/:restaurantId/memberships` | `membership:read` | List restaurant memberships |
| `POST` | `/api/v1/restaurants/:restaurantId/memberships` | `membership:manage` | Add existing user to restaurant/branches |
| `PATCH` | `/api/v1/restaurants/:restaurantId/memberships/:membershipId` | `membership:manage` | Update tenant role or membership status |
| `PUT` | `/api/v1/restaurants/:restaurantId/memberships/:membershipId/branches/:branchId` | `membership:manage` | Assign or update branch role |
| `DELETE` | `/api/v1/restaurants/:restaurantId/memberships/:membershipId/branches/:branchId` | `membership:manage` | Deactivate branch assignment |
| `POST` | `/api/v1/restaurants/:restaurantId/invitations` | `membership:manage` | Invite staff by email with tenant/branch roles |
| `GET` | `/api/v1/restaurants/:restaurantId/invitations` | `membership:read` | List staff invitations for restaurant |
| `DELETE` | `/api/v1/restaurants/:restaurantId/invitations/:invitationId` | `membership:manage` | Revoke a pending staff invitation |
| `POST` | `/api/v1/invitations/accept` | Bearer JWT | Accept a staff invitation as the logged-in user |
| `GET` | `/api/v1/branches/:branchId/context` | `branch:read` | Validate branch context and permissions |
| `GET` | `/api/v1/branches/:branchId/memberships` | `membership:read` | List branch staff memberships |

### Platform Admin (`/api/v1/platform`)

| Method | Path | Access | Description |
|---|---|---|---|
| `GET` | `/api/v1/platform/restaurants` | Platform Admin | List restaurants (paginated, filterable by status) |
| `PATCH` | `/api/v1/platform/restaurants/:restaurantId/status` | Platform Admin | Transition restaurant lifecycle status |
| `GET` | `/api/v1/platform/users` | Platform Admin | List global user accounts (paginated, safe projection) |

## Phase 4 Endpoints – Menu Management

| Method | Path | Access / Permission | Description |
|---|---|---|---|
| `GET` | `/api/v1/branches/:branchId/menu/public` | Public | Published, available customer menu for an active branch |
| `GET` | `/api/v1/branches/:branchId/menu` | `menu:read` | Full branch menu with branch price overrides & sold-out flags |
| `PATCH` | `/api/v1/branches/:branchId/menu/items/:itemId/availability` | `menu:manage` | Update branch availability, sold-out toggle, and price override |
| `GET` / `POST` | `/api/v1/restaurants/:restaurantId/menus` | `menu:read` / `menu:manage` | List or create restaurant menus |
| `PATCH` | `/api/v1/restaurants/:restaurantId/menus/:menuId` | `menu:manage` | Update menu metadata |
| `PATCH` | `/api/v1/restaurants/:restaurantId/menus/:menuId/publish` | `menu:manage` | Publish or unpublish a menu |
| `GET` / `POST` | `/api/v1/restaurants/:restaurantId/menu/categories` | `menu:read` / `menu:manage` | List or create food categories |
| `PATCH` | `/api/v1/restaurants/:restaurantId/menu/categories/:categoryId` | `menu:manage` | Update food category |
| `GET` / `POST` | `/api/v1/restaurants/:restaurantId/menu/items` | `menu:read` / `menu:manage` | List or create dishes (with variants, add-ons, images, allergens) |
| `GET` / `PATCH` | `/api/v1/restaurants/:restaurantId/menu/items/:itemId` | `menu:read` / `menu:manage` | Inspect or update a menu item |
| `PATCH` | `/api/v1/restaurants/:restaurantId/menu/items/:itemId/publish` | `menu:manage` | Publish or unpublish a menu item |
| `POST` / `PATCH` / `DELETE` | `/api/v1/restaurants/:restaurantId/menu/items/:itemId/variants` | `menu:manage` | Manage dish variants/sizes |
| `POST` / `PATCH` / `DELETE` | `/api/v1/restaurants/:restaurantId/menu/items/:itemId/addons` | `menu:manage` | Manage dish add-ons |
| `POST` / `DELETE` | `/api/v1/restaurants/:restaurantId/menu/items/:itemId/images` | `menu:manage` | Manage dish images |
| `PUT` | `/api/v1/restaurants/:restaurantId/menu/items/:itemId/allergens` | `menu:manage` | Replace dish allergen declarations |

## Phase 5 Endpoints – Tables & QR System

| Method | Path | Access / Permission | Description |
|---|---|---|---|
| `GET` | `/api/v1/qr/resolve/:token` | Public | Validate QR token and identify restaurant, branch, table, and open session |
| `POST` | `/api/v1/qr/resolve/:token/session` | Public | Open or join an active table session via valid QR token |
| `GET` / `POST` | `/api/v1/branches/:branchId/tables` | `table:read` / `table:manage` | List tables or create a table with an unguessable QR token |
| `GET` / `PATCH` | `/api/v1/branches/:branchId/tables/:tableId` | `table:read` / `table:manage` | Inspect or update table details/status |
| `GET` | `/api/v1/branches/:branchId/tables/:tableId/qr` | `table:read` | Get active QR URL and PNG Data URL |
| `GET` | `/api/v1/branches/:branchId/tables/:tableId/qr/download` | `table:read` | Download printable QR code (`format=png\|svg`) |
| `POST` | `/api/v1/branches/:branchId/tables/:tableId/qr/regenerate` | `table:manage` | Revoke previous active tokens and generate a new QR token |
| `PATCH` | `/api/v1/branches/:branchId/tables/:tableId/qr/:tokenId/status` | `table:manage` | Activate or deactivate a table QR token |
| `GET` | `/api/v1/branches/:branchId/sessions` | `table:read` | List table sessions for a branch |
| `POST` | `/api/v1/branches/:branchId/tables/:tableId/sessions` | `table:manage` | Open a table session manually |
| `POST` | `/api/v1/branches/:branchId/sessions/:sessionId/close` | `table:manage` | Close a table session and reset table status |

## Phase 6 Endpoints – Customer QR Ordering

| Method | Path | Access | Description |
|---|---|---|---|
| `POST` | `/api/v1/qr/resolve/:token/orders` | Public (QR token) | Place customer order with server-side price calculation, WhatsApp consent, and idempotency key |
| `GET` | `/api/v1/qr/resolve/:token/orders` | Public (QR token) | Track active table session orders |
| `POST` | `/api/v1/qr/resolve/:token/waiter-call` | Public (QR token) | Create a waiter assistance request for the table |
| `POST` | `/api/v1/qr/resolve/:token/bill-request` | Public (QR token) | Request the bill (`BILL_REQUESTED` on active `TableSession`) |

## Phase 7 Endpoints – Branch Orders & Kitchen Display System (KDS)

| Method | Path | Permission | Description |
|---|---|---|---|
| `GET` | `/api/v1/branches/:branchId/orders` | `order:read` | List active and historical orders with filters & pagination |
| `GET` | `/api/v1/branches/:branchId/orders/:orderId` | `order:read` | Get full order details, items, cancellation, and status history |
| `POST` | `/api/v1/branches/:branchId/orders/:orderId/accept` | `kitchen:update` | Accept placed order and generate a kitchen ticket |
| `POST` | `/api/v1/branches/:branchId/orders/:orderId/reject` | `kitchen:update` | Reject placed order with reason (`OrderCancellation`) |
| `POST` | `/api/v1/branches/:branchId/orders/:orderId/cancel` | `order:manage` | Cancel order and sync open kitchen tickets |
| `PATCH` | `/api/v1/branches/:branchId/orders/:orderId/status` | `order:read` + transition role check | Transition order status (`PREPARING`, `READY`, `SERVED`, `COMPLETED`) |
| `GET` / `POST` | `/api/v1/branches/:branchId/kitchen/stations` | `kitchen:read` / `branch:update` | List or create branch kitchen stations |
| `PATCH` | `/api/v1/branches/:branchId/kitchen/stations/:stationId` | `branch:update` | Update kitchen station |
| `GET` | `/api/v1/branches/:branchId/kitchen/tickets` | `kitchen:read` | List kitchen tickets for KDS |
| `PATCH` | `/api/v1/branches/:branchId/kitchen/tickets/:ticketId/assign-station` | `kitchen:update` | Assign ticket to a branch kitchen station |
| `PATCH` | `/api/v1/branches/:branchId/kitchen/tickets/:ticketId/status` | `kitchen:update` | Transition kitchen ticket status (syncs parent order) |
| `PATCH` | `/api/v1/branches/:branchId/kitchen/tickets/:ticketId/items/:ticketItemId/status` | `kitchen:update` | Update individual item status (rolls up ticket & order status) |

### Socket.IO Events (`/`)

- **Client -> Server**: `join_branch` (`{ branchId }`, requires staff JWT + branch access), `join_table_session` (requires QR token).
- **Server -> Client**: `kds_snapshot`, `order.created`, `order.updated`, `kitchen.ticket.created`, `kitchen.ticket.updated`, `waiter_call.created`, `waiter_call.updated`, `table_session.updated` (each carrying `{ eventId, occurredAt, payload }`).

## Phase 8 Endpoints – Staff & Table Operations

| Method | Path | Permission | Description |
|---|---|---|---|
| `GET` | `/api/v1/branches/:branchId/staff/waiters` | `table:read` | List active branch staff eligible for waiter assignment |
| `GET` | `/api/v1/branches/:branchId/sessions` | `table:read` | List branch table sessions with order counts, unresolved count, waiter calls, and bill totals |
| `GET` | `/api/v1/branches/:branchId/sessions/:sessionId` | `table:read` | Get full table session check breakdown (orders, waiter calls, summary) |
| `PATCH` | `/api/v1/branches/:branchId/sessions/:sessionId/assign-waiter` | `table:manage` | Assign or unassign a verified active branch waiter/manager |
| `POST` | `/api/v1/branches/:branchId/sessions/:sessionId/request-bill` | `table:read` (`table:manage` or `billing:manage`) | Mark an active session `BILL_REQUESTED` and broadcast update |
| `POST` | `/api/v1/branches/:branchId/sessions/:sessionId/close` | `table:read` (`table:manage` or `billing:manage`; `force` requires `billing:manage`) | Close table session safely; blocks unresolved orders unless authorized `force` with `forceReason` |
| `GET` | `/api/v1/branches/:branchId/waiter-calls` | `table:read` | List branch waiter assistance calls (`status`, `activeOnly` filters) |
| `POST` | `/api/v1/branches/:branchId/waiter-calls/:callId/acknowledge` | `table:manage` | Acknowledge an open waiter call |
| `POST` | `/api/v1/branches/:branchId/waiter-calls/:callId/resolve` | `table:manage` | Resolve an open/acknowledged waiter call |
| `POST` | `/api/v1/branches/:branchId/orders` | `order:create` | Create a staff/waiter order for a table (opens or reuses active `TableSession`) |
| `POST` | `/api/v1/branches/:branchId/orders/:orderId/items` | `order:create` | Add items to a non-terminal order, recalculate totals, and sync/create kitchen tickets |

## Phase 9 Endpoints – Billing, GST & Payments

| Method | Path | Access / Permission | Description |
|---|---|---|---|
| `GET` / `POST` / `PATCH` | `/api/v1/restaurants/:restaurantId/billing/tax-rates` | `billing:read` / `billing:manage` | Configure restaurant or branch GST tax slabs (CGST+SGST, IGST, Exempt) |
| `GET` | `/api/v1/branches/:branchId/billing/tax-rates` | `billing:read` | List active GST tax slabs applicable to a branch |
| `POST` | `/api/v1/branches/:branchId/invoices/from-session/:sessionId` | `billing:manage` | Issue an immutable Rule 46 GST invoice from unbilled session orders |
| `GET` | `/api/v1/branches/:branchId/invoices` | `billing:read` | List branch invoices with status/session filters |
| `GET` | `/api/v1/branches/:branchId/invoices/:invoiceId` | `billing:read` | Get full invoice snapshot, items, payments, refunds, and balance due |
| `GET` | `/api/v1/branches/:branchId/invoices/:invoiceId/pdf` | `billing:read` | Download CGST Rule 46 GST invoice PDF |
| `POST` | `/api/v1/branches/:branchId/invoices/:invoiceId/void` | `billing:manage` | Void an unpaid invoice and release linked orders |
| `POST` | `/api/v1/branches/:branchId/invoices/:invoiceId/payments` | `billing:manage` | Initiate split or full payment (Cash, UPI QR `upi://pay`, Razorpay, Cashfree, or Dev Sandbox) |
| `POST` | `/api/v1/branches/:branchId/payments/:paymentId/confirm-manual` | `billing:manage` | Verify UTR / POS slip reference and settle pending UPI deep-link or manual payments |
| `POST` | `/api/v1/branches/:branchId/payments/:paymentId/refunds` | `billing:manage` | Create an idempotent, auditable full or partial refund |
| `GET` / `POST` | `/api/v1/qr/resolve/:token/invoice` & `/payments` | Public (QR token) | Customer GST invoice summary and UPI QR / online gateway payment initiation |
| `POST` | `/api/v1/webhooks/payments/:provider` | Public (HMAC signature verified) | Idempotent webhook receiver (`razorpay`, `cashfree`, `dev_sandbox`) |

## Phase 10 Endpoints – WhatsApp Business Automation

| Method | Path | Access / Permission | Description |
|---|---|---|---|
| `PATCH` | `/api/v1/qr/resolve/:token/consents` | Public (QR token) | Customer self-service opt-in / opt-out (`ORDER_UPDATES`, `RECEIPTS`, `MARKETING`) |
| `GET` / `PUT` | `/api/v1/branches/:branchId/notifications/preferences` | `branch:read` / `branch:update` | Read or update branch WhatsApp triggers, marketing toggle, and staff/owner alert numbers |
| `GET` / `POST` / `PATCH` | `/api/v1/restaurants/:restaurantId/notifications/templates` | `restaurant:read` / `restaurant:update` | List default + custom WhatsApp templates and upsert/update approved template definitions |
| `GET` | `/api/v1/branches/:branchId/notifications/logs` | `branch:read` | Paginated WhatsApp delivery, retry, failure, and consent-skip audit logs |
| `POST` | `/api/v1/branches/:branchId/notifications/campaigns` | `branch:update` | Dispatch idempotent promotional WhatsApp campaign strictly to opted-in customers |
| `POST` | `/api/v1/branches/:branchId/notifications/service-recovery-alert` | `branch:read` | Queue a private owner/manager service recovery alert for negative dining feedback |
| `GET` / `PATCH` | `/api/v1/restaurants/:restaurantId/customers/consents` | `restaurant:read` / `restaurant:update` | List customer opt-in/opt-out records or update consent manually |
| `GET` / `POST` | `/api/v1/webhooks/whatsapp` | Public (`hub.verify_token` / `x-hub-signature-256`) | Meta Cloud API verification challenge, delivery status updates (`SENT`/`DELIVERED`/`READ`/`FAILED`), and `STOP` opt-out handler |

## Phase 11 Endpoints – Inventory Management

| Method | Path | Permission | Description |
|---|---|---|---|
| `GET` / `POST` / `PATCH` | `/api/v1/restaurants/:restaurantId/inventory/categories` | `inventory:read` / `inventory:manage` | List, create, and update tenant inventory categories |
| `GET` / `POST` / `PATCH` | `/api/v1/restaurants/:restaurantId/inventory/items` | `inventory:read` / `inventory:manage` | List, create, and update ingredients with base units and default reorder thresholds |
| `GET` / `POST` / `PATCH` | `/api/v1/restaurants/:restaurantId/inventory/suppliers` | `inventory:read` / `inventory:manage` | List, create, and update suppliers |
| `GET` / `PUT` / `DELETE` | `/api/v1/restaurants/:restaurantId/inventory/recipes` | `inventory:read` / `inventory:manage` | Map dish/variant ingredients and required recipe quantities |
| `GET` / `PUT` | `/api/v1/restaurants/:restaurantId/inventory/policy` | `inventory:read` / `restaurant:update` | Configure shortage, cancellation stock reversal, and auto sold-out policies |
| `GET` | `/api/v1/branches/:branchId/inventory/catalog` | `inventory:read` | Branch-scoped read view of categories, ingredients, suppliers, recipes, and policy |
| `GET` / `GET` | `/api/v1/branches/:branchId/inventory/stock` & `/low-stock` | `inventory:read` | Branch-specific stock balances and low-stock alert items |
| `PATCH` | `/api/v1/branches/:branchId/inventory/stock/:inventoryItemId/reorder-level` | `inventory:manage` | Set branch-specific ingredient reorder threshold |
| `POST` | `/api/v1/branches/:branchId/inventory/adjustments` | `inventory:manage` | Record opening stock, wastage, or authorized manual adjustment (blocks silent negative) |
| `GET` | `/api/v1/branches/:branchId/inventory/movements` | `inventory:read` | Paginated branch stock movement audit ledger |
| `GET` / `POST` | `/api/v1/branches/:branchId/inventory/purchases` & `/:purchaseOrderId/receive` | `inventory:read` / `inventory:manage` | Create/receive branch purchase orders and increment stock atomically |
| `POST` | `/api/v1/branches/:branchId/inventory/orders/:orderId/reverse-stock` | `inventory:manage` | Authorized manual stock reversal for cancelled/rejected orders |

## Phase 12 Endpoints – Owner Dashboard & Reporting

| Method | Path | Permission | Description |
|---|---|---|---|
| `GET` | `/api/v1/restaurants/:restaurantId/reports/dashboard` & `/branches/:branchId/reports/dashboard` | `report:read` | Centralized or branch-scoped live KPIs, revenue trend, branch/payment/item/category/inventory/staff/customer stats |
| `GET` | `/api/v1/restaurants/:restaurantId/reports/sales` & `/branches/:branchId/reports/sales` | `report:read` | Detailed filtered reports (Daily/Weekly/Monthly, category, payment method, order status, GST slabs, refunds, inventory) |
| `GET` | `/api/v1/restaurants/:restaurantId/reports/export/xlsx` & `/branches/:branchId/reports/export/xlsx` | `report:read` | Download multi-sheet Excel (`.xlsx`) workbook |
| `GET` | `/api/v1/restaurants/:restaurantId/reports/exports` | `report:read` | List Excel export audit history |
| `GET` | `/api/v1/restaurants/:restaurantId/reports/daily-summaries` & `/branches/:branchId/reports/daily-summaries` | `report:read` | List persisted 11 PM daily closing summaries |
| `POST` | `/api/v1/branches/:branchId/reports/daily-summary/run` | `report:read` | Generate/persist daily summary in branch timezone and send owner WhatsApp alert if enabled |

## Phase 13 Endpoints – Customer Feedback & Google Reviews

| Method | Path | Access / Permission | Description |
|---|---|---|---|
| `POST` | `/api/v1/qr/resolve/:token/feedback` | Public (QR token) | Submit 1–5 rating & comments; invites all guests equally to Google Reviews and alerts owner on negative feedback |
| `POST` | `/api/v1/qr/resolve/:token/feedback/:feedbackId/google-review-click` | Public (QR token) | Track customer click engagement on Google Review invitation link |
| `GET` | `/api/v1/restaurants/:restaurantId/feedback` & `/summary` | `report:read` | List restaurant feedback and get ratings, recovery counts & Google Review CTR metrics |
| `GET` | `/api/v1/branches/:branchId/feedback` & `/summary` | `report:read` | List branch feedback and engagement summary |
| `PATCH` | `/api/v1/branches/:branchId/feedback/:feedbackId/recovery` | `branch:update` | Update service recovery status (`IN_PROGRESS` / `RESOLVED`), assignee, and resolution notes |
