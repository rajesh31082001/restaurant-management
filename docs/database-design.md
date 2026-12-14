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
