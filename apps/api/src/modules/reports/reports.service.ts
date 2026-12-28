import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import {
  ConsentPurpose,
  InvoiceStatus,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  RefundStatus,
  TableStatus,
} from '../../generated/prisma/client.js';
import type { TenantContext } from '../../common/security/auth-types.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import {
  ReportGranularity,
  type ReportsFilterQueryDto,
  type RunDailySummaryDto,
} from './dto/reports.dto.js';
import { buildReportsExcelBuffer } from './excel-exporter.js';
import {
  formatDateInTimeZone,
  getWeekBucketKey,
  getZonedDayRangeUtc,
  isAtDailyReportHour,
} from './reports-timezone.js';

@Injectable()
export class ReportsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReportsService.name);
  private schedulerTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    @Optional() private readonly notificationsService?: NotificationsService,
  ) {}

  onModuleInit(): void {
    if (process.env.VITEST || process.env.NODE_ENV === 'test') {
      return;
    }
    this.schedulerTimer = setInterval(
      () => {
        void this.runElevenPmSchedulerTick().catch((err: unknown) => {
          this.logger.error(`Daily 11 PM scheduler tick failed: ${String(err)}`);
        });
      },
      15 * 60 * 1000,
    );
    this.schedulerTimer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  // --------------------------------
  // DASHBOARD & ANALYTICS
  // --------------------------------

  async getDashboard(tenant: TenantContext, query: ReportsFilterQueryDto) {
    const scope = await this.resolveReportScope(tenant, query);
    const todayDateStr = formatDateInTimeZone(new Date(), scope.timeZone);
    const { startUtc: todayStart, endUtcExclusive: todayEnd } =
      getZonedDayRangeUtc(todayDateStr, todayDateStr, scope.timeZone);

    const branchFilter = scope.branchIds;
    const restaurantId = tenant.restaurantId;

    const [
      todayOrders,
      todayPayments,
      todayRefunds,
      liveTables,
      livePendingOrders,
      detailed,
      inventoryStocks,
      totalCustomers,
      rangeOrdersWithStaff,
      resolvedCallsByStaff,
    ] = await Promise.all([
      this.prisma.order.findMany({
        where: {
          restaurantId,
          branchId: { in: branchFilter },
          placedAt: { gte: todayStart, lt: todayEnd },
        },
        select: { status: true, totalAmount: true },
      }),
      this.prisma.payment.findMany({
        where: {
          restaurantId,
          branchId: { in: branchFilter },
          paidAt: { gte: todayStart, lt: todayEnd },
          status: {
            in: [
              PaymentStatus.CAPTURED,
              PaymentStatus.PARTIALLY_REFUNDED,
              PaymentStatus.REFUNDED,
            ],
          },
        },
        select: { amount: true },
      }),
      this.prisma.refund.findMany({
        where: {
          restaurantId,
          branchId: { in: branchFilter },
          processedAt: { gte: todayStart, lt: todayEnd },
          status: RefundStatus.PROCESSED,
        },
        select: { amount: true },
      }),
      this.prisma.restaurantTable.findMany({
        where: {
          restaurantId,
          branchId: { in: branchFilter },
          isActive: true,
        },
        select: { status: true },
      }),
      this.prisma.order.findMany({
        where: {
          restaurantId,
          branchId: { in: branchFilter },
          status: {
            in: [
              OrderStatus.PLACED,
              OrderStatus.ACCEPTED,
              OrderStatus.PREPARING,
              OrderStatus.READY,
            ],
          },
        },
        select: { status: true },
      }),
      this.getDetailedReports(tenant, query),
      this.prisma.branchInventoryStock.findMany({
        where: { restaurantId, branchId: { in: branchFilter } },
        include: {
          inventoryItem: { select: { name: true, unit: true, isActive: true } },
          branch: { select: { name: true } },
        },
      }),
      this.prisma.customer.count({ where: { restaurantId } }),
      this.prisma.order.findMany({
        where: {
          restaurantId,
          branchId: { in: branchFilter },
          placedAt: { gte: scope.startUtc, lt: scope.endUtcExclusive },
          status: { notIn: [OrderStatus.CANCELLED, OrderStatus.REJECTED] },
        },
        select: {
          status: true,
          totalAmount: true,
          tableSession: { select: { assignedWaiterId: true } },
        },
      }),
      this.prisma.waiterCall.findMany({
        where: {
          restaurantId,
          branchId: { in: branchFilter },
          createdAt: { gte: scope.startUtc, lt: scope.endUtcExclusive },
          resolvedByUserId: { not: null },
        },
        select: { resolvedByUserId: true },
      }),
    ]);

    let todaySales = new Prisma.Decimal(0);
    let todayCompleted = 0;
    let todayValidOrders = 0;
    for (const o of todayOrders) {
      if (o.status !== OrderStatus.CANCELLED && o.status !== OrderStatus.REJECTED) {
        todayValidOrders++;
        todaySales = todaySales.add(o.totalAmount);
      }
      if (o.status === OrderStatus.SERVED || o.status === OrderStatus.COMPLETED) {
        todayCompleted++;
      }
    }

    let todayCollected = new Prisma.Decimal(0);
    for (const p of todayPayments) todayCollected = todayCollected.add(p.amount);
    for (const r of todayRefunds) todayCollected = todayCollected.sub(r.amount);

    const activeTablesCount = liveTables.filter(
      (t) => t.status === TableStatus.OCCUPIED,
    ).length;

    const activeStocks = inventoryStocks.filter((s) => s.inventoryItem.isActive);
    const lowStockEntries = activeStocks
      .filter(
        (s) =>
          new Prisma.Decimal(s.reorderLevel).gt(0) &&
          new Prisma.Decimal(s.currentQuantity).lte(s.reorderLevel),
      )
      .slice(0, 10)
      .map((s) => ({
        branchName: s.branch.name,
        itemName: s.inventoryItem.name,
        unit: s.inventoryItem.unit,
        currentQuantity: new Prisma.Decimal(s.currentQuantity).toFixed(3),
        reorderLevel: new Prisma.Decimal(s.reorderLevel).toFixed(3),
      }));

    // Staff performance aggregation
    const staffUserIds = new Set<string>();
    for (const o of rangeOrdersWithStaff) {
      if (o.tableSession?.assignedWaiterId) {
        staffUserIds.add(o.tableSession.assignedWaiterId);
      }
    }
    for (const wc of resolvedCallsByStaff) {
      if (wc.resolvedByUserId) staffUserIds.add(wc.resolvedByUserId);
    }

    const users =
      staffUserIds.size > 0
        ? await this.prisma.user.findMany({
            where: { id: { in: Array.from(staffUserIds) } },
            select: { id: true, name: true },
          })
        : [];
    const userNameMap = new Map(users.map((u) => [u.id, u.name]));

    const staffMap = new Map<
      string,
      {
        userId: string;
        name: string;
        ordersHandled: number;
        salesHandled: Prisma.Decimal;
        waiterCallsResolved: number;
      }
    >();
    const ensureStaff = (userId: string) => {
      let entry = staffMap.get(userId);
      if (!entry) {
        entry = {
          userId,
          name: userNameMap.get(userId) ?? 'Staff Member',
          ordersHandled: 0,
          salesHandled: new Prisma.Decimal(0),
          waiterCallsResolved: 0,
        };
        staffMap.set(userId, entry);
      }
      return entry;
    };

    for (const o of rangeOrdersWithStaff) {
      const waiterId = o.tableSession?.assignedWaiterId;
      if (!waiterId) continue;
      const st = ensureStaff(waiterId);
      st.ordersHandled++;
      st.salesHandled = st.salesHandled.add(o.totalAmount);
    }
    for (const wc of resolvedCallsByStaff) {
      if (!wc.resolvedByUserId) continue;
      ensureStaff(wc.resolvedByUserId).waiterCallsResolved++;
    }

    return {
      currency: scope.currency,
      timezone: scope.timeZone,
      todayDate: todayDateStr,
      today: {
        salesAmount: todaySales.toFixed(2),
        netCollectedAmount: todayCollected.toFixed(2),
        totalOrders: todayValidOrders,
        completedOrders: todayCompleted,
        pendingOrders: livePendingOrders.length,
        activeTables: activeTablesCount,
        totalTables: liveTables.length,
      },
      summary: detailed.summary,
      revenueTrend: detailed.salesSeries,
      branchPerformance: detailed.branchSales,
      paymentBreakdown: detailed.paymentBreakdown,
      bestSellingItems: detailed.itemSales.slice(0, 10),
      categoryBreakdown: detailed.categorySales,
      inventoryOverview: {
        trackedBranchStocksCount: activeStocks.length,
        lowStockCount: lowStockEntries.length,
        lowStockItems: lowStockEntries,
      },
      staffPerformance: Array.from(staffMap.values())
        .map((s) => ({
          userId: s.userId,
          name: s.name,
          ordersHandled: s.ordersHandled,
          salesHandled: s.salesHandled.toFixed(2),
          waiterCallsResolved: s.waiterCallsResolved,
        }))
        .sort((a, b) => b.ordersHandled - a.ordersHandled),
      customerStats: {
        totalRestaurantCustomers: totalCustomers,
        activeCustomersInPeriod: detailed.customerStats.activeCustomersInPeriod,
        repeatCustomersInPeriod: detailed.customerStats.repeatCustomersInPeriod,
        marketingOptedInCount: detailed.customerStats.marketingOptedInCount,
      },
    };
  }

  async getDetailedReports(tenant: TenantContext, query: ReportsFilterQueryDto) {
    const scope = await this.resolveReportScope(tenant, query);
    const granularity = query.granularity ?? ReportGranularity.DAILY;
    const restaurantId = tenant.restaurantId;

    const orderWhere: Prisma.OrderWhereInput = {
      restaurantId,
      branchId: { in: scope.branchIds },
      placedAt: { gte: scope.startUtc, lt: scope.endUtcExclusive },
      ...(query.orderStatus ? { status: query.orderStatus } : {}),
    };

    const [
      orders,
      invoices,
      payments,
      refunds,
      branchStocks,
      marketingOptIns,
      menuItemsCatalog,
    ] = await Promise.all([
      this.prisma.order.findMany({
        where: orderWhere,
        select: {
          id: true,
          branchId: true,
          orderNumber: true,
          status: true,
          customerId: true,
          subtotalAmount: true,
          discountAmount: true,
          taxAmount: true,
          totalAmount: true,
          placedAt: true,
          items: {
            select: {
              menuItemId: true,
              itemName: true,
              variantName: true,
              quantity: true,
              unitPrice: true,
              totalPrice: true,
              status: true,
            },
          },
        },
        orderBy: { placedAt: 'desc' },
      }),
        this.prisma.invoice.findMany({
          where: {
            restaurantId,
            branchId: { in: scope.branchIds },
            issuedAt: { gte: scope.startUtc, lt: scope.endUtcExclusive },
            status: { not: InvoiceStatus.VOID },
          },
          select: {
            id: true,
            branchId: true,
            invoiceNumber: true,
            gstType: true,
            taxRatePercentSnapshot: true,
            subtotalAmount: true,
            discountAmount: true,
            taxableAmount: true,
            cgstAmount: true,
            sgstAmount: true,
            igstAmount: true,
            taxAmount: true,
            totalAmount: true,
            paidAmount: true,
            refundedAmount: true,
            issuedAt: true,
          },
        }),
        this.prisma.payment.findMany({
          where: {
            restaurantId,
            branchId: { in: scope.branchIds },
            paidAt: { gte: scope.startUtc, lt: scope.endUtcExclusive },
            status: {
              in: [
                PaymentStatus.CAPTURED,
                PaymentStatus.PARTIALLY_REFUNDED,
                PaymentStatus.REFUNDED,
              ],
            },
            ...(query.paymentMethod ? { method: query.paymentMethod } : {}),
          },
          select: {
            id: true,
            branchId: true,
            method: true,
            provider: true,
            amount: true,
            tipAmount: true,
            paidAt: true,
          },
        }),
        this.prisma.refund.findMany({
          where: {
            restaurantId,
            branchId: { in: scope.branchIds },
            processedAt: { gte: scope.startUtc, lt: scope.endUtcExclusive },
            status: RefundStatus.PROCESSED,
          },
          select: {
            id: true,
            branchId: true,
            amount: true,
            reason: true,
            processedAt: true,
            payment: { select: { method: true } },
          },
        }),
        this.prisma.branchInventoryStock.findMany({
          where: { restaurantId, branchId: { in: scope.branchIds } },
          include: {
            branch: { select: { id: true, name: true } },
            inventoryItem: {
              select: {
                id: true,
                name: true,
                unit: true,
                isActive: true,
                category: { select: { name: true } },
              },
            },
          },
          orderBy: { inventoryItem: { name: 'asc' } },
        }),
        this.prisma.customerConsent.count({
          where: {
            restaurantId,
            purpose: ConsentPurpose.MARKETING,
            isGranted: true,
            revokedAt: null,
          },
        }),
        this.prisma.menuItem.findMany({
          where: { restaurantId },
          select: {
            id: true,
            category: { select: { id: true, name: true } },
          },
        }),
      ]);

    const menuCategoryMap = new Map(
      menuItemsCatalog.map((m) => [m.id, m.category]),
    );

    const branchMap = new Map(scope.branches.map((b) => [b.id, b]));

    const seriesMap = new Map<
      string,
      {
        period: string;
        ordersCount: number;
        completedCount: number;
        cancelledCount: number;
        grossSales: Prisma.Decimal;
        discountTotal: Prisma.Decimal;
        taxTotal: Prisma.Decimal;
        refundTotal: Prisma.Decimal;
        collectedTotal: Prisma.Decimal;
      }
    >();
    const ensureSeries = (period: string) => {
      let bucket = seriesMap.get(period);
      if (!bucket) {
        bucket = {
          period,
          ordersCount: 0,
          completedCount: 0,
          cancelledCount: 0,
          grossSales: new Prisma.Decimal(0),
          discountTotal: new Prisma.Decimal(0),
          taxTotal: new Prisma.Decimal(0),
          refundTotal: new Prisma.Decimal(0),
          collectedTotal: new Prisma.Decimal(0),
        };
        seriesMap.set(period, bucket);
      }
      return bucket;
    };

    const bucketForDate = (dt: Date, branchTz: string): string => {
      const localDate = formatDateInTimeZone(dt, branchTz);
      if (granularity === ReportGranularity.MONTHLY) {
        return localDate.slice(0, 7);
      }
      if (granularity === ReportGranularity.WEEKLY) {
        return getWeekBucketKey(localDate);
      }
      return localDate;
    };

    const branchAggMap = new Map<
      string,
      {
        branchId: string;
        branchName: string;
        branchCode: string;
        ordersCount: number;
        completedCount: number;
        cancelledCount: number;
        grossSales: Prisma.Decimal;
        taxTotal: Prisma.Decimal;
        netCollected: Prisma.Decimal;
      }
    >();
    for (const br of scope.branches) {
      branchAggMap.set(br.id, {
        branchId: br.id,
        branchName: br.name,
        branchCode: br.code,
        ordersCount: 0,
        completedCount: 0,
        cancelledCount: 0,
        grossSales: new Prisma.Decimal(0),
        taxTotal: new Prisma.Decimal(0),
        netCollected: new Prisma.Decimal(0),
      });
    }

    const itemAggMap = new Map<
      string,
      {
        menuItemId: string;
        itemName: string;
        categoryId: string;
        categoryName: string;
        quantitySold: number;
        revenue: Prisma.Decimal;
      }
    >();
    const categoryAggMap = new Map<
      string,
      {
        categoryId: string;
        categoryName: string;
        quantitySold: number;
        revenue: Prisma.Decimal;
      }
    >();

    const customerOrderCounts = new Map<string, number>();

    let totalOrdersCount = 0;
    let completedOrdersCount = 0;
    let cancelledOrdersCount = 0;
    let grossOrderSales = new Prisma.Decimal(0);
    let totalOrderDiscounts = new Prisma.Decimal(0);

    for (const order of orders) {
      const br = branchMap.get(order.branchId);
      const tz = br?.timezone ?? scope.timeZone;
      const period = bucketForDate(order.placedAt, tz);
      const series = ensureSeries(period);
      const brAgg = branchAggMap.get(order.branchId);

      const isTerminated =
        order.status === OrderStatus.CANCELLED ||
        order.status === OrderStatus.REJECTED;

      if (isTerminated) {
        cancelledOrdersCount++;
        series.cancelledCount++;
        if (brAgg) brAgg.cancelledCount++;
        continue;
      }

      totalOrdersCount++;
      series.ordersCount++;
      if (brAgg) brAgg.ordersCount++;

      if (
        order.status === OrderStatus.SERVED ||
        order.status === OrderStatus.COMPLETED
      ) {
        completedOrdersCount++;
        series.completedCount++;
        if (brAgg) brAgg.completedCount++;
      }

      if (order.customerId) {
        customerOrderCounts.set(
          order.customerId,
          (customerOrderCounts.get(order.customerId) ?? 0) + 1,
        );
      }

      let orderEffectiveTotal = new Prisma.Decimal(order.totalAmount);
      if (query.categoryId) {
        orderEffectiveTotal = order.items
          .filter(
            (i) => menuCategoryMap.get(i.menuItemId)?.id === query.categoryId,
          )
          .reduce((sum, i) => sum.add(i.totalPrice), new Prisma.Decimal(0));
      }

      grossOrderSales = grossOrderSales.add(orderEffectiveTotal);
      totalOrderDiscounts = totalOrderDiscounts.add(order.discountAmount);
      series.grossSales = series.grossSales.add(orderEffectiveTotal);
      series.discountTotal = series.discountTotal.add(order.discountAmount);
      if (brAgg) {
        brAgg.grossSales = brAgg.grossSales.add(orderEffectiveTotal);
      }

      for (const item of order.items) {
        if (item.status === 'CANCELLED') continue;
        const cat = menuCategoryMap.get(item.menuItemId);
        const catId = cat?.id ?? 'UNCATEGORIZED';
        const catName = cat?.name ?? 'Uncategorized';
        if (query.categoryId && catId !== query.categoryId) {
          continue;
        }

        const existingItem = itemAggMap.get(item.menuItemId) ?? {
          menuItemId: item.menuItemId,
          itemName: item.itemName,
          categoryId: catId,
          categoryName: catName,
          quantitySold: 0,
          revenue: new Prisma.Decimal(0),
        };
        existingItem.quantitySold += item.quantity;
        existingItem.revenue = existingItem.revenue.add(item.totalPrice);
        itemAggMap.set(item.menuItemId, existingItem);

        const existingCat = categoryAggMap.get(catId) ?? {
          categoryId: catId,
          categoryName: catName,
          quantitySold: 0,
          revenue: new Prisma.Decimal(0),
        };
        existingCat.quantitySold += item.quantity;
        existingCat.revenue = existingCat.revenue.add(item.totalPrice);
        categoryAggMap.set(catId, existingCat);
      }
    }

    // GST invoice aggregations
    let totalTaxable = new Prisma.Decimal(0);
    let totalCgst = new Prisma.Decimal(0);
    let totalSgst = new Prisma.Decimal(0);
    let totalIgst = new Prisma.Decimal(0);
    let totalTax = new Prisma.Decimal(0);
    let totalInvoiceDiscounts = new Prisma.Decimal(0);

    const gstSlabMap = new Map<
      string,
      {
        gstType: string;
        ratePercent: string;
        invoiceCount: number;
        taxableAmount: Prisma.Decimal;
        cgstAmount: Prisma.Decimal;
        sgstAmount: Prisma.Decimal;
        igstAmount: Prisma.Decimal;
        taxAmount: Prisma.Decimal;
        totalAmount: Prisma.Decimal;
      }
    >();

    for (const inv of invoices) {
      const br = branchMap.get(inv.branchId);
      const tz = br?.timezone ?? scope.timeZone;
      const series = ensureSeries(bucketForDate(inv.issuedAt, tz));
      const brAgg = branchAggMap.get(inv.branchId);

      totalTaxable = totalTaxable.add(inv.taxableAmount);
      totalCgst = totalCgst.add(inv.cgstAmount);
      totalSgst = totalSgst.add(inv.sgstAmount);
      totalIgst = totalIgst.add(inv.igstAmount);
      totalTax = totalTax.add(inv.taxAmount);
      totalInvoiceDiscounts = totalInvoiceDiscounts.add(inv.discountAmount);

      series.taxTotal = series.taxTotal.add(inv.taxAmount);
      if (brAgg) brAgg.taxTotal = brAgg.taxTotal.add(inv.taxAmount);

      const rateStr = new Prisma.Decimal(inv.taxRatePercentSnapshot).toFixed(2);
      const slabKey = `${inv.gstType}_${rateStr}`;
      const slab = gstSlabMap.get(slabKey) ?? {
        gstType: inv.gstType,
        ratePercent: rateStr,
        invoiceCount: 0,
        taxableAmount: new Prisma.Decimal(0),
        cgstAmount: new Prisma.Decimal(0),
        sgstAmount: new Prisma.Decimal(0),
        igstAmount: new Prisma.Decimal(0),
        taxAmount: new Prisma.Decimal(0),
        totalAmount: new Prisma.Decimal(0),
      };
      slab.invoiceCount++;
      slab.taxableAmount = slab.taxableAmount.add(inv.taxableAmount);
      slab.cgstAmount = slab.cgstAmount.add(inv.cgstAmount);
      slab.sgstAmount = slab.sgstAmount.add(inv.sgstAmount);
      slab.igstAmount = slab.igstAmount.add(inv.igstAmount);
      slab.taxAmount = slab.taxAmount.add(inv.taxAmount);
      slab.totalAmount = slab.totalAmount.add(inv.totalAmount);
      gstSlabMap.set(slabKey, slab);
    }

    // Payments & Refunds breakdown
    const paymentMethodMap = new Map<
      PaymentMethod,
      {
        method: PaymentMethod;
        count: number;
        capturedAmount: Prisma.Decimal;
        tipAmount: Prisma.Decimal;
      }
    >();
    let totalCaptured = new Prisma.Decimal(0);
    let totalTips = new Prisma.Decimal(0);

    for (const p of payments) {
      const br = branchMap.get(p.branchId);
      const tz = br?.timezone ?? scope.timeZone;
      const paidDate = p.paidAt ?? new Date();
      const series = ensureSeries(bucketForDate(paidDate, tz));
      const brAgg = branchAggMap.get(p.branchId);

      totalCaptured = totalCaptured.add(p.amount);
      totalTips = totalTips.add(p.tipAmount);
      series.collectedTotal = series.collectedTotal.add(p.amount);
      if (brAgg) brAgg.netCollected = brAgg.netCollected.add(p.amount);

      const entry = paymentMethodMap.get(p.method) ?? {
        method: p.method,
        count: 0,
        capturedAmount: new Prisma.Decimal(0),
        tipAmount: new Prisma.Decimal(0),
      };
      entry.count++;
      entry.capturedAmount = entry.capturedAmount.add(p.amount);
      entry.tipAmount = entry.tipAmount.add(p.tipAmount);
      paymentMethodMap.set(p.method, entry);
    }

    let totalRefunded = new Prisma.Decimal(0);
    for (const r of refunds) {
      const br = branchMap.get(r.branchId);
      const tz = br?.timezone ?? scope.timeZone;
      const series = ensureSeries(bucketForDate(r.processedAt ?? new Date(), tz));
      const brAgg = branchAggMap.get(r.branchId);

      totalRefunded = totalRefunded.add(r.amount);
      series.refundTotal = series.refundTotal.add(r.amount);
      series.collectedTotal = series.collectedTotal.sub(r.amount);
      if (brAgg) brAgg.netCollected = brAgg.netCollected.sub(r.amount);
    }

    const netCollected = totalCaptured.sub(totalRefunded);
    const averageOrderValue =
      totalOrdersCount > 0
        ? grossOrderSales.div(totalOrdersCount).toDecimalPlaces(2)
        : new Prisma.Decimal(0);

    const repeatCustomersCount = Array.from(
      customerOrderCounts.values(),
    ).filter((c) => c > 1).length;

    return {
      filters: {
        startDate: scope.startDateStr,
        endDate: scope.endDateStr,
        granularity,
        branchIds: scope.branchIds,
        timezone: scope.timeZone,
      },
      summary: {
        currency: scope.currency,
        totalOrders: totalOrdersCount,
        completedOrders: completedOrdersCount,
        cancelledOrders: cancelledOrdersCount,
        grossSales: grossOrderSales.toFixed(2),
        averageOrderValue: averageOrderValue.toFixed(2),
        discountTotal: totalOrderDiscounts.gt(totalInvoiceDiscounts)
          ? totalOrderDiscounts.toFixed(2)
          : totalInvoiceDiscounts.toFixed(2),
        taxableTotal: totalTaxable.toFixed(2),
        cgstTotal: totalCgst.toFixed(2),
        sgstTotal: totalSgst.toFixed(2),
        igstTotal: totalIgst.toFixed(2),
        taxTotal: totalTax.toFixed(2),
        capturedPaymentsTotal: totalCaptured.toFixed(2),
        tipTotal: totalTips.toFixed(2),
        refundTotal: totalRefunded.toFixed(2),
        netCollected: netCollected.toFixed(2),
      },
      salesSeries: Array.from(seriesMap.values())
        .sort((a, b) => a.period.localeCompare(b.period))
        .map((s) => ({
          period: s.period,
          ordersCount: s.ordersCount,
          completedCount: s.completedCount,
          cancelledCount: s.cancelledCount,
          grossSales: s.grossSales.toFixed(2),
          discountTotal: s.discountTotal.toFixed(2),
          taxTotal: s.taxTotal.toFixed(2),
          refundTotal: s.refundTotal.toFixed(2),
          netCollected: s.collectedTotal.toFixed(2),
        })),
      branchSales: Array.from(branchAggMap.values()).map((b) => ({
        branchId: b.branchId,
        branchName: b.branchName,
        branchCode: b.branchCode,
        ordersCount: b.ordersCount,
        completedCount: b.completedCount,
        cancelledCount: b.cancelledCount,
        grossSales: b.grossSales.toFixed(2),
        taxTotal: b.taxTotal.toFixed(2),
        netCollected: b.netCollected.toFixed(2),
      })),
      itemSales: Array.from(itemAggMap.values())
        .sort((a, b) => b.revenue.comparedTo(a.revenue))
        .map((i) => ({
          menuItemId: i.menuItemId,
          itemName: i.itemName,
          categoryId: i.categoryId,
          categoryName: i.categoryName,
          quantitySold: i.quantitySold,
          revenue: i.revenue.toFixed(2),
        })),
      categorySales: Array.from(categoryAggMap.values())
        .sort((a, b) => b.revenue.comparedTo(a.revenue))
        .map((c) => ({
          categoryId: c.categoryId,
          categoryName: c.categoryName,
          quantitySold: c.quantitySold,
          revenue: c.revenue.toFixed(2),
        })),
      paymentBreakdown: Array.from(paymentMethodMap.values()).map((p) => ({
        method: p.method,
        count: p.count,
        capturedAmount: p.capturedAmount.toFixed(2),
        tipAmount: p.tipAmount.toFixed(2),
      })),
      gstReport: {
        invoiceCount: invoices.length,
        taxableTotal: totalTaxable.toFixed(2),
        cgstTotal: totalCgst.toFixed(2),
        sgstTotal: totalSgst.toFixed(2),
        igstTotal: totalIgst.toFixed(2),
        taxTotal: totalTax.toFixed(2),
        slabs: Array.from(gstSlabMap.values()).map((s) => ({
          gstType: s.gstType,
          ratePercent: s.ratePercent,
          invoiceCount: s.invoiceCount,
          taxableAmount: s.taxableAmount.toFixed(2),
          cgstAmount: s.cgstAmount.toFixed(2),
          sgstAmount: s.sgstAmount.toFixed(2),
          igstAmount: s.igstAmount.toFixed(2),
          taxAmount: s.taxAmount.toFixed(2),
          totalAmount: s.totalAmount.toFixed(2),
        })),
      },
      refundReport: {
        count: refunds.length,
        totalAmount: totalRefunded.toFixed(2),
        items: refunds.map((r) => ({
          id: r.id,
          amount: r.amount.toFixed(2),
          reason: r.reason,
          method: r.payment.method,
          processedAt: r.processedAt,
        })),
      },
      inventoryReport: branchStocks
        .filter((s) => s.inventoryItem.isActive)
        .map((s) => ({
          branchId: s.branch.id,
          branchName: s.branch.name,
          categoryName: s.inventoryItem.category?.name ?? 'Uncategorized',
          itemName: s.inventoryItem.name,
          unit: s.inventoryItem.unit,
          currentQuantity: new Prisma.Decimal(s.currentQuantity).toFixed(3),
          reorderLevel: new Prisma.Decimal(s.reorderLevel).toFixed(3),
          lastUnitCost: s.lastUnitCost ? s.lastUnitCost.toFixed(2) : null,
          isLowStock:
            new Prisma.Decimal(s.reorderLevel).gt(0) &&
            new Prisma.Decimal(s.currentQuantity).lte(s.reorderLevel),
        })),
      customerStats: {
        activeCustomersInPeriod: customerOrderCounts.size,
        repeatCustomersInPeriod: repeatCustomersCount,
        marketingOptedInCount: marketingOptIns,
      },
    };
  }

  // --------------------------------
  // DOWNLOADABLE EXCEL WORKBOOK (.XLSX)
  // --------------------------------

  async exportExcelWorkbook(
    tenant: TenantContext,
    actorUserId: string,
    query: ReportsFilterQueryDto,
    ipAddress?: string,
  ): Promise<{ fileName: string; buffer: Buffer; rowCount: number }> {
    const scope = await this.resolveReportScope(tenant, query);
    const detailed = await this.getDetailedReports(tenant, query);
    const restaurant = await this.prisma.restaurant.findUniqueOrThrow({
      where: { id: tenant.restaurantId },
      select: { name: true, slug: true },
    });

    const [orders, invoices, customers, menuItemsCatalog] = await Promise.all([
      this.prisma.order.findMany({
        where: {
          restaurantId: tenant.restaurantId,
          branchId: { in: scope.branchIds },
          placedAt: { gte: scope.startUtc, lt: scope.endUtcExclusive },
          ...(query.orderStatus ? { status: query.orderStatus } : {}),
        },
        include: {
          branch: { select: { name: true } },
          table: { select: { tableNumber: true } },
          items: true,
        },
        orderBy: { placedAt: 'desc' },
      }),
      this.prisma.invoice.findMany({
        where: {
          restaurantId: tenant.restaurantId,
          branchId: { in: scope.branchIds },
          issuedAt: { gte: scope.startUtc, lt: scope.endUtcExclusive },
          status: { not: InvoiceStatus.VOID },
        },
        include: {
          payments: {
            where: {
              status: {
                in: [
                  PaymentStatus.CAPTURED,
                  PaymentStatus.PARTIALLY_REFUNDED,
                  PaymentStatus.REFUNDED,
                ],
              },
            },
            select: { method: true },
          },
        },
        orderBy: { issuedAt: 'desc' },
      }),
      this.prisma.customer.findMany({
        where: { restaurantId: tenant.restaurantId },
        include: {
          consents: {
            select: { purpose: true, isGranted: true, revokedAt: true },
          },
          orders: {
            where: {
              branchId: { in: scope.branchIds },
              placedAt: { gte: scope.startUtc, lt: scope.endUtcExclusive },
              status: { notIn: [OrderStatus.CANCELLED, OrderStatus.REJECTED] },
            },
            select: { totalAmount: true },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.menuItem.findMany({
        where: { restaurantId: tenant.restaurantId },
        select: {
          id: true,
          category: { select: { id: true, name: true } },
        },
      }),
    ]);

    const menuCategoryMap = new Map(
      menuItemsCatalog.map((m) => [m.id, m.category]),
    );

    const orderRows = orders.map((o) => ({
      orderNumber: o.orderNumber,
      branchName: o.branch.name,
      tableNumber: o.table?.tableNumber ?? 'DELIVERY',
      status: o.status,
      customerPhone: o.customerWhatsapp ?? '',
      subtotalAmount: o.subtotalAmount.toFixed(2),
      discountAmount: o.discountAmount.toFixed(2),
      taxAmount: o.taxAmount.toFixed(2),
      totalAmount: o.totalAmount.toFixed(2),
      placedAt: o.placedAt.toISOString(),
    }));

    const orderItemRows = orders.flatMap((o) =>
      o.items
        .filter((i) => {
          if (!query.categoryId) return true;
          return menuCategoryMap.get(i.menuItemId)?.id === query.categoryId;
        })
        .map((i) => ({
          orderNumber: o.orderNumber,
          branchName: o.branch.name,
          categoryName:
            menuCategoryMap.get(i.menuItemId)?.name ?? 'Uncategorized',
          itemName: i.itemName,
          variantName: i.variantName ?? '',
          quantity: i.quantity,
          unitPrice: i.unitPrice.toFixed(2),
          totalPrice: i.totalPrice.toFixed(2),
          status: i.status,
        })),
    );

    const gstRows = invoices.map((inv) => ({
      invoiceNumber: inv.invoiceNumber,
      branchName: inv.branchName,
      gstin: inv.sellerGstin ?? '',
      tableNumber: inv.tableNumber ?? '',
      gstType: inv.gstType,
      taxableAmount: inv.taxableAmount.toFixed(2),
      cgstAmount: inv.cgstAmount.toFixed(2),
      sgstAmount: inv.sgstAmount.toFixed(2),
      igstAmount: inv.igstAmount.toFixed(2),
      taxAmount: inv.taxAmount.toFixed(2),
      totalAmount: inv.totalAmount.toFixed(2),
      paidAmount: inv.paidAmount.toFixed(2),
      refundedAmount: inv.refundedAmount.toFixed(2),
      paymentMethods: [...new Set(inv.payments.map((p) => p.method))].join(', '),
      status: inv.status,
      issuedAt: inv.issuedAt.toISOString(),
    }));

    const customerRows = customers.map((c) => {
      const spend = c.orders.reduce(
        (sum, o) => sum.add(o.totalAmount),
        new Prisma.Decimal(0),
      );
      const hasConsent = (purpose: ConsentPurpose) =>
        c.consents.some(
          (con) =>
            con.purpose === purpose && con.isGranted && con.revokedAt === null,
        );
      return {
        name: c.name ?? '',
        phone: c.phone,
        ordersCount: c.orders.length,
        totalSpend: spend.toFixed(2),
        whatsappOrderUpdates: hasConsent(ConsentPurpose.ORDER_UPDATES)
          ? 'YES'
          : 'NO',
        whatsappMarketing: hasConsent(ConsentPurpose.MARKETING) ? 'YES' : 'NO',
      };
    });

    const branchLabel =
      scope.branches.length === 1
        ? scope.branches[0].name
        : 'All Branches';

    const { buffer, totalRows } = await buildReportsExcelBuffer({
      restaurantName: restaurant.name,
      branchLabel,
      startDate: scope.startDateStr,
      endDate: scope.endDateStr,
      summaryRows: detailed.salesSeries,
      orders: orderRows,
      orderItems: orderItemRows,
      paymentsAndGst: gstRows,
      inventoryRows: detailed.inventoryReport.map((inv) => ({
        branchName: inv.branchName,
        categoryName: inv.categoryName,
        itemName: inv.itemName,
        unit: inv.unit,
        currentQuantity: inv.currentQuantity,
        reorderLevel: inv.reorderLevel,
        lastUnitCost: inv.lastUnitCost ?? '',
        isLowStock: inv.isLowStock ? 'LOW' : 'OK',
      })),
      customers: customerRows,
    });

    const safeSlug = restaurant.slug.replace(/[^a-z0-9-_]/gi, '-');
    const fileName = `${safeSlug}-report-${scope.startDateStr}-to-${scope.endDateStr}.xlsx`;

    await this.prisma.reportExportLog.create({
      data: {
        restaurantId: tenant.restaurantId,
        branchId: scope.branches.length === 1 ? scope.branches[0].id : null,
        actorUserId,
        format: 'XLSX',
        scope: branchLabel,
        startDate: scope.startDateStr,
        endDate: scope.endDateStr,
        rowCount: totalRows,
        fileName,
      },
    });

    await this.auditService.record({
      restaurantId: tenant.restaurantId,
      branchId: scope.branches.length === 1 ? scope.branches[0].id : undefined,
      actorUserId,
      action: 'EXCEL_REPORT_EXPORTED',
      entityType: 'ReportExportLog',
      metadata: {
        fileName,
        rowCount: totalRows,
        startDate: scope.startDateStr,
        endDate: scope.endDateStr,
      },
      ipAddress,
    });

    return { fileName, buffer, rowCount: totalRows };
  }

  async listExportLogs(tenant: TenantContext) {
    return this.prisma.reportExportLog.findMany({
      where: {
        restaurantId: tenant.restaurantId,
        ...(tenant.branchId ? { branchId: tenant.branchId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
  }

  // --------------------------------
  // 11 PM DAILY SALES SUMMARY SCHEDULER & EXECUTION
  // --------------------------------

  async listDailySummaries(tenant: TenantContext) {
    return this.prisma.dailySalesSummary.findMany({
      where: {
        restaurantId: tenant.restaurantId,
        ...(tenant.branchId ? { branchId: tenant.branchId } : {}),
      },
      include: {
        branch: { select: { id: true, name: true, code: true } },
      },
      orderBy: [{ summaryDate: 'desc' }, { createdAt: 'desc' }],
      take: 60,
    });
  }

  async runBranchDailySummary(
    tenant: TenantContext,
    actorUserId: string,
    dto: RunDailySummaryDto,
    ipAddress?: string,
  ) {
    if (!tenant.branchId) {
      throw new BadRequestException('Branch context is required');
    }
    return this.generateAndStoreDailySummary({
      restaurantId: tenant.restaurantId,
      branchId: tenant.branchId,
      dateStr: dto.date,
      forceNotify: Boolean(dto.forceNotify),
      actorUserId,
      ipAddress,
    });
  }

  async runElevenPmSchedulerTick(referenceNow = new Date()): Promise<number> {
    const activeBranches = await this.prisma.branch.findMany({
      where: { status: 'ACTIVE' },
      select: { id: true, restaurantId: true, timezone: true },
    });

    let generatedCount = 0;
    for (const br of activeBranches) {
      if (!isAtDailyReportHour(referenceNow, br.timezone, 23)) {
        continue;
      }
      const localDate = formatDateInTimeZone(referenceNow, br.timezone);
      const existing = await this.prisma.dailySalesSummary.findUnique({
        where: {
          branchId_summaryDate: {
            branchId: br.id,
            summaryDate: localDate,
          },
        },
        select: { summarySentAt: true },
      });
      if (existing?.summarySentAt) {
        continue;
      }
      await this.generateAndStoreDailySummary({
        restaurantId: br.restaurantId,
        branchId: br.id,
        dateStr: localDate,
        forceNotify: false,
      });
      generatedCount++;
    }
    return generatedCount;
  }

  async generateAndStoreDailySummary(params: {
    restaurantId: string;
    branchId: string;
    dateStr?: string;
    forceNotify?: boolean;
    actorUserId?: string;
    ipAddress?: string;
  }) {
    const branch = await this.prisma.branch.findFirst({
      where: { id: params.branchId, restaurantId: params.restaurantId },
      select: { id: true, name: true, timezone: true },
    });
    if (!branch) {
      throw new NotFoundException('Branch not found in this restaurant');
    }

    const summaryDate =
      params.dateStr ?? formatDateInTimeZone(new Date(), branch.timezone);

    const syntheticTenant: TenantContext = {
      restaurantId: params.restaurantId,
      branchId: branch.id,
      membershipId: 'SYSTEM_SCHEDULER',
      tenantRole: null,
      branchRole: null,
      permissions: new Set(),
    };

    const report = await this.getDetailedReports(syntheticTenant, {
      branchId: branch.id,
      startDate: summaryDate,
      endDate: summaryDate,
      granularity: ReportGranularity.DAILY,
    });

    const existing = await this.prisma.dailySalesSummary.findUnique({
      where: {
        branchId_summaryDate: {
          branchId: branch.id,
          summaryDate,
        },
      },
      select: { summarySentAt: true },
    });

    const shouldNotify =
      params.forceNotify === true || !existing?.summarySentAt;

    let notificationDispatched = false;
    if (shouldNotify && this.notificationsService) {
      notificationDispatched =
        await this.notificationsService.triggerDailySalesReport({
          restaurantId: params.restaurantId,
          branchId: branch.id,
          branchName: branch.name,
          summaryDate,
          totalOrders: report.summary.totalOrders,
          netCollected: report.summary.netCollected,
          grossSales: report.summary.grossSales,
        });
    }

    const saved = await this.prisma.dailySalesSummary.upsert({
      where: {
        branchId_summaryDate: {
          branchId: branch.id,
          summaryDate,
        },
      },
      create: {
        restaurantId: params.restaurantId,
        branchId: branch.id,
        summaryDate,
        timezone: branch.timezone,
        totalOrders: report.summary.totalOrders,
        completedOrders: report.summary.completedOrders,
        cancelledOrders: report.summary.cancelledOrders,
        grossSales: new Prisma.Decimal(report.summary.grossSales),
        discountTotal: new Prisma.Decimal(report.summary.discountTotal),
        taxableTotal: new Prisma.Decimal(report.summary.taxableTotal),
        cgstTotal: new Prisma.Decimal(report.summary.cgstTotal),
        sgstTotal: new Prisma.Decimal(report.summary.sgstTotal),
        igstTotal: new Prisma.Decimal(report.summary.igstTotal),
        taxTotal: new Prisma.Decimal(report.summary.taxTotal),
        refundTotal: new Prisma.Decimal(report.summary.refundTotal),
        netCollected: new Prisma.Decimal(report.summary.netCollected),
        paymentBreakdown: report.paymentBreakdown as Prisma.InputJsonValue,
        topItems: report.itemSales.slice(0, 10) as Prisma.InputJsonValue,
        summarySentAt: notificationDispatched ? new Date() : null,
      },
      update: {
        timezone: branch.timezone,
        totalOrders: report.summary.totalOrders,
        completedOrders: report.summary.completedOrders,
        cancelledOrders: report.summary.cancelledOrders,
        grossSales: new Prisma.Decimal(report.summary.grossSales),
        discountTotal: new Prisma.Decimal(report.summary.discountTotal),
        taxableTotal: new Prisma.Decimal(report.summary.taxableTotal),
        cgstTotal: new Prisma.Decimal(report.summary.cgstTotal),
        sgstTotal: new Prisma.Decimal(report.summary.sgstTotal),
        igstTotal: new Prisma.Decimal(report.summary.igstTotal),
        taxTotal: new Prisma.Decimal(report.summary.taxTotal),
        refundTotal: new Prisma.Decimal(report.summary.refundTotal),
        netCollected: new Prisma.Decimal(report.summary.netCollected),
        paymentBreakdown: report.paymentBreakdown as Prisma.InputJsonValue,
        topItems: report.itemSales.slice(0, 10) as Prisma.InputJsonValue,
        ...(notificationDispatched ? { summarySentAt: new Date() } : {}),
      },
    });

    await this.auditService.record({
      restaurantId: params.restaurantId,
      branchId: branch.id,
      actorUserId: params.actorUserId,
      action: 'DAILY_SALES_SUMMARY_GENERATED',
      entityType: 'DailySalesSummary',
      entityId: saved.id,
      metadata: {
        summaryDate,
        timezone: branch.timezone,
        grossSales: report.summary.grossSales,
        netCollected: report.summary.netCollected,
        notificationDispatched,
      },
      ipAddress: params.ipAddress,
    });

    return saved;
  }

  // --------------------------------
  // SCOPE RESOLUTION
  // --------------------------------

  private async resolveReportScope(
    tenant: TenantContext,
    query: ReportsFilterQueryDto,
  ) {
    const requestedBranchId = tenant.branchId ?? query.branchId;

    const [branches, settings] = await Promise.all([
      this.prisma.branch.findMany({
        where: {
          restaurantId: tenant.restaurantId,
          ...(requestedBranchId ? { id: requestedBranchId } : {}),
        },
        select: { id: true, name: true, code: true, timezone: true },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.restaurantSettings.findUnique({
        where: { restaurantId: tenant.restaurantId },
        select: { currency: true, timezone: true },
      }),
    ]);

    if (requestedBranchId && branches.length === 0) {
      throw new NotFoundException('Branch not found in this restaurant');
    }

    const timeZone =
      branches.length === 1
        ? branches[0].timezone
        : (settings?.timezone ?? branches[0]?.timezone ?? 'Asia/Kolkata');

    const now = new Date();
    const todayStr = formatDateInTimeZone(now, timeZone);
    const defaultStart = formatDateInTimeZone(
      new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000),
      timeZone,
    );

    const startDateStr = query.startDate ?? defaultStart;
    const endDateStr = query.endDate ?? todayStr;
    if (startDateStr > endDateStr) {
      throw new BadRequestException('startDate cannot be after endDate');
    }

    const { startUtc, endUtcExclusive } = getZonedDayRangeUtc(
      startDateStr,
      endDateStr,
      timeZone,
    );

    return {
      branches,
      branchIds: branches.map((b) => b.id),
      currency: settings?.currency ?? 'INR',
      timeZone,
      startDateStr,
      endDateStr,
      startUtc,
      endUtcExclusive,
    };
  }
}
