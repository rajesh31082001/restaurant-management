# Changelog

## Post-Phase 14 Enhancements – AWS Amplify + EC2 Free Tier Deployment Stack

- Added root monorepo `amplify.yml` build specification for deploying `apps/customer-web` and `apps/admin-web` as separate AWS Amplify Hosting apps.
- Added `migrator` stage to `infrastructure/docker/api.Dockerfile` to execute `npx --workspace=@restro/api prisma migrate deploy` cleanly prior to API container startup.
- Added EC2 Free Tier backend deployment bundle in `infrastructure/aws/`: `docker-compose.ec2.yml` (PostgreSQL 16, Redis 7, `migrate`, `api`, `caddy:2-alpine` auto-HTTPS), `Caddyfile`, and `.env.ec2.example`.
- Added step-by-step [amplify-ec2-deployment-guide.md](./amplify-ec2-deployment-guide.md) and linked it from `docs/deployment-guide.md` and `infrastructure/aws/README.md`.

## Post-Phase 14 Enhancements – Standalone Google Maps Delivery Links & Polish

- Added Prisma migration `20261220165500_add_standalone_delivery_links` introducing unique `Branch.deliveryToken`, private `Order.trackingToken`, `Invoice.orderId`, and nullable `Order.tableId` / `Order.tableSessionId` / `Invoice.tableSessionId` so delivery orders never anchor to or occupy physical dining tables.
- Added public delivery storefront APIs (`GET /api/v1/delivery/resolve/:deliveryToken`, `POST .../orders`, `GET .../orders?trackingTokens=...`, `GET .../orders/:orderId/invoice`, `POST .../orders/:orderId/payments`), staff `POST /api/v1/branches/:branchId/invoices/from-order/:orderId`, and `POST /api/v1/branches/:branchId/delivery-link/regenerate`.
- Added `/d/:deliveryToken` (`DeliveryOrderingPage.tsx`) in `apps/customer-web` with private per-browser order tracking, delivery GST billing & UPI QR payment, and GST tax summary preview in `CartCheckoutSheet.tsx`.
- Added `BranchDeliveryLinkBox` (copyable Google Maps delivery URL) in `ManagementPage.tsx` and `TablesFloorPage.tsx`, standalone Delivery Orders Billing in `CashierDeskPage.tsx`, and route-level `React.lazy` code-splitting in `apps/admin-web/src/routes/AppRouter.tsx`.

## Post-Phase 14 Enhancements – Staff Removal & Location Geofencing

- Added `DELETE /api/v1/restaurants/:restaurantId/memberships/:membershipId` (`MembershipsService.removeMember`) to remove restaurant staff members (`MembershipStatus.REMOVED`, deactivate all `branchMemberships`, audit `MEMBERSHIP_REMOVED`) while preventing self-removal and last-active-OWNER removal; filtered removed members out of active directory listings.
- Added **Remove Staff** and **Remove from Branch** actions with confirmation in `apps/admin-web` (`ManagementPage.tsx`).
- Added Prisma migration `20261220031345_add_branch_geofence_and_delivery_orders` introducing `OrderType` (`DINE_IN` / `DELIVERY`), `Branch` coordinates & geofence settings (`latitude`, `longitude`, `dineInMaxDistanceMeters`, `deliveryMaxDistanceKm`, `allowDeliveryOrders`), and `Order` delivery/geofence tracking (`orderType`, `deliveryAddress`, `customerLatitude`, `customerLongitude`, `distanceMeters`).
- Added interactive Leaflet/OpenStreetMap `BranchLocationMap` picker with clickable pin, GPS button, dine-in fence circle, and delivery radius circle in `ManagementPage.tsx`, plus `DELIVERY` badges and delivery address display in `OrdersPage.tsx` and `KitchenDisplayPage.tsx`.
- Added customer geolocation verification (`useCustomerLocation.ts`, `lib/geo.ts`, backend `haversineDistanceMeters` enforcement in `OrdersService.placeCustomerOrder`) so out-of-restaurant customers cannot place fake `DINE_IN` orders and are automatically routed to `DELIVERY` within the branch's delivery radius (or menu view-only when out of range).

## Phase 14 – Testing, Security and Production Launch

- Added `@nestjs/throttler` (`6.8.0`) global API rate limiting (`THROTTLE_TTL_MS`, `THROTTLE_LIMIT`) behind `trust proxy = 1`, tighter throttling on public auth/QR ordering/feedback submission endpoints, and `@SkipThrottle()` exemptions for `/health` probes and HMAC-verified payment/WhatsApp webhook endpoints.
- Hardened `env.validation.ts`, `configure-app.ts`, and `main.ts`: disabled `X-Powered-By`, strengthened Helmet headers (`X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`), disabled Swagger `/api/docs` automatically in `NODE_ENV=production` unless `ENABLE_SWAGGER=true`, and rejected placeholder/duplicate JWT secrets in production.
- Added `apps/api/test/security-hardening.e2e-spec.ts` and expanded `env.validation.spec.ts` verifying `429 Too Many Requests`, health probe exemptions, and production secret checks.
- Added production container infrastructure (`infrastructure/docker/api.Dockerfile`, `web.Dockerfile`, `nginx.spa.conf`, `docker-compose.prod.yml`), AWS checklist (`infrastructure/aws/README.md`), and `.github/workflows/ci.yml`.
- Added PostgreSQL backup & isolated temporary restore verification scripts (`infrastructure/scripts/backup-postgres.ps1`, `verify-backup-restore.ps1`, `backup-postgres.sh`).
- Added Playwright browser end-to-end tests (`playwright.config.ts`, `tests/e2e-browser/restaurant-journey.spec.ts`, `npm run test:browser`) verifying customer mobile QR ordering and admin desktop/mobile journeys.

## Phase 13 – Customer Feedback and Google Reviews

- Added `20261218135552_add_phase13_customer_feedback` migration (`customer_feedback`, `ServiceRecoveryStatus`, `Branch.googleReviewUrl`, `RestaurantSettings.feedbackLowRatingThreshold`).
- Implemented `FeedbackModule` (`feedback-policy.ts`, `FeedbackService`, `FeedbackController`, `feedback.dto.ts`) enforcing an equal Google Review invitation policy across all ratings (`1..5` without selective review gating), URL protocol sanitization (`http`/`https`), private owner WhatsApp alerts (`triggerAutoServiceRecoveryAlert`), Google Review click-through engagement tracking, and `PENDING -> IN_PROGRESS -> RESOLVED` service recovery tracking.
- Added `CustomerFeedbackSheet.tsx` to `apps/customer-web` allowing QR guests to rate their meal (`1..5` + optional comment) and receive equal-access Google Review invitations with engagement tracking.
- Added `/app/feedback` (`FeedbackPage.tsx`) to `apps/admin-web` for managing branch Google Review URLs, rating & CTR summaries, and resolving service recovery alerts.
- Added unit tests (`feedback-policy.spec.ts`) and e2e tests (`feedback.e2e-spec.ts`).

## Phase 12 – Owner Dashboard and Reporting

- Added `20261217191929_add_phase12_reporting_daily_summaries` migration (`daily_sales_summaries`, `report_export_logs`, and `DAILY_SALES_REPORT` notification event).
- Replaced Google Sheets synchronization with **downloadable multi-sheet Excel `.xlsx` workbooks** powered by `exceljs` (`excel-exporter.ts`), exporting `Sales Summary`, `Orders`, `Order Items`, `Payments & GST`, `Inventory Summary`, and `Customers` sheets with export audit logging.
- Implemented `ReportsModule` (`ReportsService`, `ReportsController`, `reports-timezone.ts`, `reports.dto.ts`) computing live PostgreSQL aggregations for today's sales, daily/weekly/monthly trends, branch comparisons, item & category sales, payment & refund breakdowns, CGST/SGST/IGST GST slab reports, inventory low-stock overview, staff performance, and customer repeat/consent stats with date-range/branch/category/payment/status filters.
- Implemented 11 PM local-timezone daily sales summary generation & owner WhatsApp notification (`runElevenPmSchedulerTick` + `POST /branches/:branchId/reports/daily-summary/run`) with unique `(branchId, summaryDate)` deduplication.
- Added `/app/reports` (`ReportsPage.tsx`) in `apps/admin-web` gated by `report:read` with scope/date/granularity/method/status filters and one-click `.xlsx` download.
- Added unit tests (`reports-timezone.spec.ts`, `excel-exporter.spec.ts`) and full Phase 12 integration/RBAC/XLSX/11-PM tests (`reports.e2e-spec.ts`).

## Phase 11 – Inventory Management

- Added `20261217190220_add_phase11_inventory_management` migration (`inventory_categories`, `inventory_items`, `branch_inventory_stocks`, `suppliers`, `purchase_orders`, `purchase_order_items`, `recipes`, `recipe_items`, `stock_movements`, policy settings on `restaurant_settings`, `autoSoldOutByInventory` on `menu_item_availability`, and `LOW_STOCK_ALERT` notification event).
- Implemented `InventoryModule` (`inventory-units.ts`, `InventoryService`, `InventoryController`, `inventory.dto.ts`) with ingredient/supplier/recipe management, metric-family unit conversion (`g <-> kg`, `ml <-> l`), purchase order receiving, manual adjustments & wastage tracking, and auditable movement ledger.
- Integrated deterministic `SELECT ... FOR UPDATE` row-locked ingredient deduction into `OrdersService.acceptOrder`, `addItemsToOrder`, and `transitionOrderStatus`, plus policy-governed cancellation reversal (`ALWAYS_REVERSE`, `REVERSE_BEFORE_PREPARING_ONLY`, `NEVER_AUTO_REVERSE`, plus manual authorized reversal) into `OrdersService.terminateOrder`.
- Added automatic low-stock threshold alerts (connected to WhatsApp `LOW_STOCK_ALERT` staff/owner notifications) and automatic branch `MenuItemBranchAvailability.isSoldOut` toggling & restock recovery without overwriting manual chef sold-out flags.
- Added `/app/inventory` (`InventoryPage.tsx`) in `apps/admin-web` with role-aware `INVENTORY_MANAGER` landing routing, branch stock levels, purchase entries, stock/wastage adjustments, ingredient & recipe forms, and movement ledger.
- Added unit tests (`inventory-units.spec.ts`) and concurrency/RBAC/tenant-isolation/reversal end-to-end tests (`inventory.e2e-spec.ts`).

## Phase 10 – WhatsApp Business Automation

- Added `20261217183055_add_phase10_whatsapp_notifications` migration (`notification_templates`, `notification_preferences`, `notification_logs` and supporting enums).
- Implemented `WhatsappIntegrationModule` (`MetaWhatsAppProvider` using official Graph API v21.0 + `X-Hub-Signature-256` HMAC verification, plus non-production `DevWhatsAppProvider` sandbox strictly disabled in `NODE_ENV=production`).
- Implemented `NotificationsModule` with BullMQ `whatsapp-notifications` queue & retry worker (`NotificationsQueueService`), pure policy/template renderer (`notification-policy.ts`, `default-templates.ts`), `NotificationsService`, `NotificationsController`, and `WhatsAppWebhooksController` (Meta Cloud API verification challenge, status updates `SENT`/`DELIVERED`/`READ`/`FAILED`, and inbound `STOP`/`UNSUBSCRIBE`/`OPT OUT` revocation).
- Wired non-blocking WhatsApp notification triggers into `OrdersService`, `KitchenService`, `BillingService`, and `PaymentsService` for order confirmation/accepted/preparing/ready, staff waiter alerts, bill notification, payment receipt delivery, and post-payment feedback requests, plus owner service recovery alert & opted-in campaign dispatch endpoints.
- Added `/app/notifications` (`NotificationsPage.tsx`) in `apps/admin-web` for branch WhatsApp preferences, opted-in promotional campaigns, and delivery audit logs.
- Added unit tests (`notification-policy.spec.ts`) and real Redis/BullMQ/PostgreSQL end-to-end tests (`whatsapp-notifications.e2e-spec.ts`).

## Phase 9 – Billing, GST, and Payments

- Added `20261217180523_add_phase9_billing_gst_payments` migration (`tax_rates`, `invoices`, `invoice_items`, `payments`, `payment_transactions`, `refunds`, `payment_webhook_events`, `Order.invoiceId`, `Branch.gstin/upiVpa/upiPayeeName`, `RestaurantSettings.upiVpa/upiPayeeName/invoicePrefix/defaultGstType`).
- Implemented `BillingModule` (`gst-calculator.ts`, `invoice-pdf.ts` via `pdfkit`, `BillingService`, `BillingController`) for configurable CGST/SGST/IGST calculations (tax-exclusive & tax-inclusive), immutable Rule 46 GST invoice snapshots, PDF downloads, and safe invoice voiding.
- Implemented `PaymentsModule` (`RazorpayPaymentProvider`, `CashfreePaymentProvider`, free `UpiDeepLinkProvider` generating `upi://pay?pa=...` QR codes with staff UTR verification, and non-production `DevSandboxPaymentProvider`), plus idempotent payment creation, HMAC-SHA256 raw-body webhook reconciliation, automatic `SERVED -> COMPLETED` order transition on full payment, auditable refunds, and customer QR bill/payment endpoints.
- Integrated open-invoice settlement checks into `TablesService.closeTableSession` and real-time `invoice.updated` / `payment.updated` events into `KitchenGateway`.
- Connected Cashier GST billing, PDF download, split payments, free UPI QR + UTR confirmation, refunds, and Tax Rate management in `apps/admin-web`, plus `CustomerBillSheet` (`upi://pay` QR & invoice breakdown) in `apps/customer-web`.
- Added unit tests (`gst-calculator.spec.ts`, `upi-and-webhook.spec.ts`) and full Phase 9 e2e integration tests (`billing-payments.e2e-spec.ts`).

## Phase 8 – Staff and Table Operations

- Extended `TablesModule` (`TablesController`, `TablesService`, `tables.dto.ts`) with assignable branch waiter lookup, detailed table session check summaries, waiter assignment validation, staff bill requests, waiter call queue/acknowledge/resolve workflows, and safe table closing (blocking unresolved order obligations unless `force: true` with `billing:manage` authorization and `forceReason` audit trail).
- Extended `OrdersModule` (`OrdersController`, `OrdersService`, `staff-orders.dto.ts`) with `activeOnly` order filtering, staff order creation (`POST /branches/:branchId/orders`), and adding items to active orders (`POST /branches/:branchId/orders/:orderId/items`) with server-side Decimal recalculation and open/supplemental `KitchenTicket` synchronization.
- Extended `KitchenGateway` (`RealtimeModule`) to emit `waiter_call.created`, `waiter_call.updated`, and `table_session.updated` events and include `openWaiterCalls` in `kds_snapshot`.
- Added unit tests in `tables.service.spec.ts` and WebSocket + HTTP end-to-end tests in `apps/api/test/staff-table-ops.e2e-spec.ts`.
- Scaffolded the unified role-based `@restro/admin-web` console (`apps/admin-web`) supporting Owner, Restaurant Admin, Branch Manager, Waiter, Kitchen, Cashier, and Inventory views driven by backend RBAC permissions and Socket.IO updates, along with Vitest component/unit tests.

## Phase 7 – Order Management and Kitchen Display System (KDS)

- Installed `@nestjs/websockets`, `@nestjs/platform-socket.io`, `socket.io`, and `socket.io-client` in `@restro/api`.
- Added `20261214184806_add_phase7_kitchen_kds` migration (`kitchen_stations`, `kitchen_tickets`, `kitchen_ticket_items`, `order_cancellations`, and `Order.rejectedAt`).
- Implemented validated order state machine (`order-state-machine.ts`) and staff order lifecycle endpoints (`OrdersController`: list/history, accept + ticket generation, reject, cancel, transition status).
- Implemented `KitchenModule` (`KitchenController`, `KitchenService`, `kitchen.mapper.ts`) for kitchen stations, ticket listing, station assignment, ticket status transitions, and item-level status roll-ups.
- Implemented `RealtimeModule` / `KitchenGateway` with authenticated Socket.IO connections, branch-scoped room authorization, reconnect `kds_snapshot` hydration, and post-commit `order.*` / `kitchen.ticket.*` broadcasts.
- Added unit tests (`order-state-machine.spec.ts`) and e2e WebSocket + KDS workflow tests (`kds-orders.e2e-spec.ts`).

## Phase 6 – Customer Ordering Application

- Added `20261214182738_add_phase6_customer_orders_and_waiter_calls` migration, `OrdersModule` customer QR endpoints, and `apps/customer-web` PWA.

## Phase 5 – Table Management and QR System

- Added `20261214182125_add_phase5_tables_and_qr` migration and implemented `TablesModule`.

## Phase 4 – Menu Management

- Added `20261214180743_add_phase4_menu_management` migration and implemented `MenuModule`.

## Phase 3 – Restaurant and Branch Management

- Added `20261214180109_add_phase3_restaurant_branch_and_invitations` migration and implemented `RestaurantsModule` and `BranchesModule`.

## Phase 2 – Authentication and Multi-Tenancy

- Added `20261214175059_add_phase2_auth_tokens_and_session_families` migration and implemented auth, RBAC guards, `AuditModule`, `UsersModule`, `AuthModule`, `MembershipsModule`, and `PlatformModule`.

## Phase 1 – Project Foundation

- Initialized monorepo, Docker Compose, NestJS 12 ESM backend, Vitest, Prisma 7, Redis, Pino logging, and `/api/v1/health`.
