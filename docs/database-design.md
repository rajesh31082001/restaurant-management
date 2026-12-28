# Database Design

## Engine & ORM

- **Database**: PostgreSQL 16
- **ORM**: Prisma 7 (`prisma-client` generator outputting to `apps/api/src/generated/prisma`)
- **Driver Adapter**: `@prisma/adapter-pg` with `pg`
- **Migrations**: Version-controlled in `apps/api/prisma/migrations/` via `prisma migrate`

## Migrations

1. `20261214170458_init_core_schema` — Core multi-tenant tables (`restaurants`, `branches`, `users`, `memberships`, `branch_memberships`, `auth_sessions`, `restaurant_settings`, `audit_logs`).
2. `20261214175059_add_phase2_auth_tokens_and_session_families` — Added `familyId` and `replacedBySessionId` to `auth_sessions`, plus `auth_tokens` (`EMAIL_VERIFICATION`, `PASSWORD_RESET`).
3. `20261214180109_add_phase3_restaurant_branch_and_invitations` — Added `logoUrl` on `restaurants`, `branch_operating_hours`, `staff_invitations`, and `staff_invitation_branches`.
4. `20261214180743_add_phase4_menu_management` — Added `menus`, `menu_categories`, `menu_items`, `menu_item_variants`, `menu_item_addons`, `menu_item_images`, `menu_item_allergens`, and `menu_item_availability` with composite `(id, restaurantId)` / `(branchId, restaurantId)` foreign keys and `Decimal(10,2)` monetary columns.
5. `20261214182125_add_phase5_tables_and_qr` — Added `restaurant_tables`, `table_qr_tokens`, and `table_sessions` with composite FKs `(tableId, branchId, restaurantId)` and a PostgreSQL partial unique index enforcing at most one `OPEN` / `BILL_REQUESTED` session per table.
6. `20261214182738_add_phase6_customer_orders_and_waiter_calls` — Added `customers`, `customer_consents`, `orders`, `order_items`, `order_item_addons`, `order_status_history`, and `waiter_calls` with composite FKs, unique `(branchId, idempotencyKey)` and `(branchId, orderNumber)` constraints, and `Decimal(10,2)` snapshot pricing.
7. `20261214184806_add_phase7_kitchen_kds` — Added `kitchen_stations`, `kitchen_tickets`, `kitchen_ticket_items`, `order_cancellations`, and `Order.rejectedAt` with composite `(id, branchId, restaurantId)` foreign keys.
8. `20261217180523_add_phase9_billing_gst_payments` — Added `tax_rates`, `invoices`, `invoice_items`, `payments`, `payment_transactions`, `refunds`, `payment_webhook_events`, `Order.invoiceId`, `Branch.gstin/upiVpa/upiPayeeName`, and `RestaurantSettings.upiVpa/upiPayeeName/invoicePrefix/defaultGstType` with composite tenant/branch FKs, idempotency unique keys, and immutable `Decimal(10,2)` invoice snapshots.
9. `20261220031345_add_branch_geofence_and_delivery_orders` — Added `OrderType` enum (`DINE_IN`, `DELIVERY`), branch location & geofence settings (`latitude`, `longitude`, `dineInMaxDistanceMeters`, `deliveryMaxDistanceKm`, `allowDeliveryOrders`), and delivery order metadata (`orderType`, `deliveryAddress`, `customerLatitude`, `customerLongitude`, `distanceMeters` on `orders`).
10. `20261220165500_add_standalone_delivery_links` — Added `Branch.deliveryToken` (unique per-branch Google Maps / public delivery storefront token, backfilled for existing branches), made `Order.tableId`, `Order.tableSessionId`, and `Invoice.tableSessionId` nullable for decoupled delivery orders, and added `Order.trackingToken` and `Invoice.orderId` for private delivery tracking and standalone billing.

## Core Schema Summary

| Table | Purpose | Key Multi-Tenant & Integrity Rules |
|---|---|---|
| `restaurants` | Tenant root entity | UUID PK, unique `slug`, `gstin`, `logoUrl`, `RestaurantStatus` |
| `branches` | Physical restaurant locations | `restaurantId` FK (`ON DELETE RESTRICT`), unique `(restaurantId, code)`, unique `(id, restaurantId)`, default `Asia/Kolkata` timezone |
| `branch_operating_hours` | Per-day branch schedule | Composite FK to `branches(id, restaurantId)`, unique `(branchId, dayOfWeek)` |
| `users` | Global user accounts | Unique `email`, `isPlatformAdmin`, `UserStatus`, Argon2id `passwordHash` |
| `memberships` | User-to-restaurant association | Unique `(restaurantId, userId)`, unique `(id, restaurantId)`, `TenantRole`, `MembershipStatus` |
| `branch_memberships` | Branch-scoped staff role assignment | Composite FKs to `branches(id, restaurantId)` and `memberships(id, restaurantId)` |
| `staff_invitations` / `staff_invitation_branches` | Staff email invitations | Composite FKs enforcing same-restaurant branches, SHA-256 `tokenHash` |
| `auth_sessions` / `auth_tokens` | Session families & hashed verification/reset tokens | `userId` FK (`ON DELETE CASCADE`), SHA-256 hashes |
| `menus`, `menu_categories`, `menu_items` | Restaurant menu catalog | Composite FKs `(menuId, restaurantId)` and `(categoryId, restaurantId)`, `Decimal(10,2)` prices, `isPublished` |
| `menu_item_variants`, `menu_item_addons`, `menu_item_images`, `menu_item_allergens` | Item options, photos, and allergens | Composite FK `(menuItemId, restaurantId)` |
| `menu_item_availability` | Branch-specific pricing, availability & sold-out | Composite FKs to `branches(id, restaurantId)` and `menu_items(id, restaurantId)`, `Decimal(10,2)` `priceOverride` |
| `restaurant_settings` | Tenant-level operational settings | Unique `restaurantId` FK (`ON DELETE CASCADE`) |
| `audit_logs` | Sensitive operation audit trail | Indexed by `(restaurantId, createdAt)`, `(branchId, createdAt)`, `(actorUserId, createdAt)` |
| `tax_rates` | Configurable GST slabs (`CGST_SGST`, `IGST`, `EXEMPT`) | Optional branch override (`branchId`), `Decimal(5,2)` `ratePercent`, default flag |
| `invoices` / `invoice_items` | CGST Rule 46 GST invoices & snapshots | Composite FKs, unique `(branchId, invoiceNumber)`, legal/GSTIN/tax snapshots, `Decimal(10,2)` amounts |
| `payments` / `payment_transactions` | Split/partial payments & transaction ledger | Unique `(branchId, idempotencyKey)`, provider refs, NPCI `upiUri`, never marked paid client-side |
| `refunds` / `payment_webhook_events` | Auditable refunds & webhook deduplication | Unique `(branchId, idempotencyKey)` on refunds; unique `(provider, externalEventId)` on webhook events |
| `notification_templates` | Tenant WhatsApp template catalog & approval status | Unique `(restaurantId, eventType, language)`, `NotificationTemplateStatus` (`DRAFT`/`PENDING_APPROVAL`/`APPROVED`/`REJECTED`) |
| `notification_preferences` | Restaurant/branch WhatsApp toggles & alert numbers | Unique `(restaurantId, scopeKey)`, separate `UTILITY`, `STAFF_ALERT`, `SERVICE_RECOVERY`, and `MARKETING` flags |
| `notification_logs` | Delivery, retry, failure & consent-skip ledger | Unique `(restaurantId, idempotencyKey)`, `providerMessageId` index for Meta status webhooks, explicit skip/failure reason |
| `inventory_categories` / `inventory_items` | Tenant ingredient catalog & base units (`GRAM`, `KILOGRAM`, `MILLILITER`, `LITER`, `PIECE`, `PACKET`) | Unique `(restaurantId, name)`, `Decimal(12,3)` `defaultReorderLevel`, composite FKs |
| `branch_inventory_stocks` | Branch-specific stock balances & alert state | Unique `(branchId, inventoryItemId)`, `Decimal(12,3)` quantities, row-locked via `FOR UPDATE`, `lowStockAlertActive` |
| `suppliers` / `purchase_orders` / `purchase_order_items` | Suppliers & branch purchase receipts | Unique `(branchId, idempotencyKey)` on `purchase_orders`, `Decimal(10,2)` costs, atomically increments stock on receipt |
| `recipes` / `recipe_items` | Dish & variant ingredient ratios | Unique `(menuItemId, scopeKey)`, supports optional `variantId` override & compatible metric conversions |
| `stock_movements` | Immutable branch stock audit ledger | `Decimal(12,3)` `quantityDelta`/`balanceBefore`/`balanceAfter`, `isNegativeOverride`, `orderId` & `purchaseOrderId` traceability |
| `daily_sales_summaries` | Persisted 11 PM branch closing rollups | Unique `(branchId, summaryDate)`, `Decimal(12,2)` sales/tax/refund/net totals, `summarySentAt` deduplication |
| `report_export_logs` | Multi-sheet `.xlsx` export audit history | Restaurant/branch scope, date range, row count, file name (`XLSX`) |
| `customer_feedback` | Post-meal ratings, Google Review engagement & recovery workflow | Unique `(branchId, idempotencyKey)`, composite FKs, `googleReviewInvitedAt` / `googleReviewClickedAt`, `ServiceRecoveryStatus` |
