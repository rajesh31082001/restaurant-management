# Changelog

## Phase 6 – Customer Ordering Application

- Added `20261214182738_add_phase6_customer_orders_and_waiter_calls` migration (`customers`, `customer_consents`, `orders`, `order_items`, `order_item_addons`, `order_status_history`, `waiter_calls`).
- Implemented `OrdersModule` (`CustomerOrdersController`, `OrdersService`, `orders.mapper.ts`, `customer-orders.dto.ts`) for QR-anchored customer order placement (backend-verified prices, snapshot items/add-ons, idempotency deduplication, WhatsApp consent persistence), order tracking, 1-tap waiter calls, and bill requests.
- Scaffolded `apps/customer-web` PWA (`@restro/customer-web`) using React 19, TypeScript, Vite 8, Tailwind CSS v4, shadcn/ui-style UI components, React Router, TanStack Query, and Zustand.
- Built mobile-first QR landing, restaurant/branch/table identification, category/dietary/search menu browsing, dish detail modal (variants, add-ons, spice levels, allergens, cooking notes), cart & WhatsApp checkout, live order tracking, and 1-tap Waiter Call / Bill Request controls.
- Added backend e2e tests (`customer-ordering.e2e-spec.ts`) and frontend unit/component tests (`cart-store.spec.ts`, `MenuItemCard.spec.tsx`).

## Phase 5 – Table Management and QR System

- Added `20261214182125_add_phase5_tables_and_qr` migration and implemented `TablesModule` with `qrcode` PNG/SVG generation, token rotation/activation, and table session management.

## Phase 4 – Menu Management

- Added `20261214180743_add_phase4_menu_management` migration and implemented `MenuModule`.

## Phase 3 – Restaurant and Branch Management

- Added `20261214180109_add_phase3_restaurant_branch_and_invitations` migration and implemented `RestaurantsModule`, `BranchesModule`, staff invitations, and branch-manager scoping.

## Phase 2 – Authentication and Multi-Tenancy

- Added `20261214175059_add_phase2_auth_tokens_and_session_families` migration and implemented Argon2id auth, rotating refresh tokens, RBAC guards, `AuditModule`, `UsersModule`, `AuthModule`, `MembershipsModule`, and `PlatformModule`.

## Phase 1 – Project Foundation

- Initialized npm workspaces monorepo, Docker Compose, NestJS 12 ESM backend, Vitest, Prisma 7 (`@prisma/adapter-pg`), Redis (`ioredis`), Pino logging, `HttpExceptionFilter`, and `/api/v1/health`.
