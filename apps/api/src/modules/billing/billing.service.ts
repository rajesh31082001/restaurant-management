import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  GstType,
  InvoiceStatus,
  OrderStatus,
  Prisma,
  TableSessionStatus,
} from '../../generated/prisma/client.js';
import type { TenantContext } from '../../common/security/auth-types.js';
import { PrismaService } from '../../database/prisma.service.js';
import { KitchenGateway } from '../../gateways/kitchen.gateway.js';
import { AuditService } from '../audit/audit.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { INVOICE_FULL_SELECT, serializeInvoice } from './billing.mapper.js';
import type {
  CreateSessionInvoiceDto,
  CreateTaxRateDto,
  ListInvoicesQueryDto,
  UpdateTaxRateDto,
  VoidInvoiceDto,
} from './dto/billing.dto.js';
import { calculateGstInvoice, type GstLineInput } from './gst-calculator.js';
import { renderInvoicePdfBuffer } from './invoice-pdf.js';

@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    @Optional() private readonly kitchenGateway?: KitchenGateway,
    @Optional() private readonly notificationsService?: NotificationsService,
  ) {}

  // --------------------------------
  // TAX RATES CONFIGURATION
  // --------------------------------

  async listRestaurantTaxRates(restaurantId: string) {
    return this.prisma.taxRate.findMany({
      where: { restaurantId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
  }

  async listBranchTaxRates(tenant: TenantContext) {
    const branchId = this.requireBranchId(tenant);
    return this.prisma.taxRate.findMany({
      where: {
        restaurantId: tenant.restaurantId,
        isActive: true,
        OR: [{ branchId }, { branchId: null }],
      },
      orderBy: [{ branchId: 'asc' }, { isDefault: 'desc' }, { createdAt: 'asc' }],
    });
  }

  async createTaxRate(
    restaurantId: string,
    actorUserId: string,
    dto: CreateTaxRateDto,
    ipAddress?: string,
  ) {
    if (dto.branchId) {
      const branch = await this.prisma.branch.findFirst({
        where: { id: dto.branchId, restaurantId },
        select: { id: true },
      });
      if (!branch) {
        throw new NotFoundException('Branch not found in this restaurant');
      }
    }

    return this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) {
        await tx.taxRate.updateMany({
          where: {
            restaurantId,
            branchId: dto.branchId ?? null,
            isDefault: true,
          },
          data: { isDefault: false },
        });
      }

      const created = await tx.taxRate.create({
        data: {
          restaurantId,
          branchId: dto.branchId ?? null,
          name: dto.name.trim(),
          ratePercent: new Prisma.Decimal(dto.ratePercent),
          gstType: dto.gstType ?? GstType.CGST_SGST,
          hsnSacCode: dto.hsnSacCode?.trim() || null,
          isDefault: dto.isDefault ?? false,
          isActive: true,
        },
      });

      await this.auditService.record(
        {
          restaurantId,
          branchId: dto.branchId ?? undefined,
          actorUserId,
          action: 'TAX_RATE_CREATED',
          entityType: 'TaxRate',
          entityId: created.id,
          metadata: {
            name: created.name,
            ratePercent: created.ratePercent.toFixed(2),
            gstType: created.gstType,
          },
          ipAddress,
        },
        tx,
      );

      return created;
    });
  }

  async updateTaxRate(
    restaurantId: string,
    taxRateId: string,
    actorUserId: string,
    dto: UpdateTaxRateDto,
    ipAddress?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.taxRate.findFirst({
        where: { id: taxRateId, restaurantId },
      });
      if (!existing) {
        throw new NotFoundException('Tax rate not found in this restaurant');
      }

      if (dto.isDefault === true) {
        await tx.taxRate.updateMany({
          where: {
            restaurantId,
            branchId: existing.branchId,
            isDefault: true,
            id: { not: existing.id },
          },
          data: { isDefault: false },
        });
      }

      const updated = await tx.taxRate.update({
        where: { id: existing.id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.ratePercent !== undefined
            ? { ratePercent: new Prisma.Decimal(dto.ratePercent) }
            : {}),
          ...(dto.gstType !== undefined ? { gstType: dto.gstType } : {}),
          ...(dto.hsnSacCode !== undefined
            ? { hsnSacCode: dto.hsnSacCode.trim() || null }
            : {}),
          ...(dto.isDefault !== undefined ? { isDefault: dto.isDefault } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });

      await this.auditService.record(
        {
          restaurantId,
          branchId: existing.branchId ?? undefined,
          actorUserId,
          action: 'TAX_RATE_UPDATED',
          entityType: 'TaxRate',
          entityId: updated.id,
          metadata: {
            name: updated.name,
            ratePercent: updated.ratePercent.toFixed(2),
            isDefault: updated.isDefault,
            isActive: updated.isActive,
          },
          ipAddress,
        },
        tx,
      );

      return updated;
    });
  }

  // --------------------------------
  // INVOICES
  // --------------------------------

  async createInvoiceFromSession(
    tenant: TenantContext,
    sessionId: string,
    actorUserId: string,
    dto: CreateSessionInvoiceDto,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);
    return this.issueOrGetSessionInvoice({
      restaurantId: tenant.restaurantId,
      branchId,
      tableSessionId: sessionId,
      actorUserId,
      dto,
      ipAddress,
    });
  }

  async createInvoiceFromOrder(
    tenant: TenantContext,
    orderId: string,
    actorUserId: string,
    dto: CreateSessionInvoiceDto,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);
    return this.issueOrGetOrderInvoice({
      restaurantId: tenant.restaurantId,
      branchId,
      orderId,
      actorUserId,
      dto,
      ipAddress,
    });
  }

  async issueOrGetOrderInvoice(params: {
    restaurantId: string;
    branchId: string;
    orderId: string;
    actorUserId?: string | null;
    dto?: CreateSessionInvoiceDto;
    ipAddress?: string;
  }) {
    const {
      restaurantId,
      branchId,
      orderId,
      actorUserId = null,
      dto = {},
      ipAddress,
    } = params;

    const result = await this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findFirst({
        where: { id: orderId, branchId, restaurantId },
        select: {
          id: true,
          invoiceId: true,
          tableSessionId: true,
          status: true,
          customerId: true,
          customerWhatsapp: true,
          currency: true,
          table: { select: { tableNumber: true } },
          branch: {
            select: {
              id: true,
              name: true,
              phone: true,
              addressLine1: true,
              addressLine2: true,
              city: true,
              state: true,
              postalCode: true,
              gstin: true,
              restaurant: {
                select: {
                  id: true,
                  name: true,
                  legalName: true,
                  gstin: true,
                  settings: {
                    select: {
                      currency: true,
                      taxInclusivePrices: true,
                      invoicePrefix: true,
                      defaultGstType: true,
                    },
                  },
                },
              },
            },
          },
          items: {
            orderBy: { createdAt: 'asc' },
            select: {
              id: true,
              itemName: true,
              variantName: true,
              quantity: true,
              unitPrice: true,
              totalPrice: true,
              addons: {
                select: { addonName: true, quantity: true },
              },
            },
          },
          customer: { select: { id: true, name: true, phone: true } },
        },
      });

      if (!order) {
        throw new NotFoundException('Order not found in this branch');
      }
      if (
        order.status === OrderStatus.CANCELLED ||
        order.status === OrderStatus.REJECTED
      ) {
        throw new BadRequestException(
          'Cancelled or rejected orders cannot be invoiced',
        );
      }

      if (order.invoiceId) {
        const existingInvoice = await tx.invoice.findFirst({
          where: {
            id: order.invoiceId,
            branchId,
            restaurantId,
            status: { not: InvoiceStatus.VOID },
          },
          select: INVOICE_FULL_SELECT,
        });
        if (existingInvoice) {
          return {
            invoice: existingInvoice,
            newlyCreated: false,
            sessionUpdated: null,
          };
        }
      }

      return this.issueInvoiceForOrdersTx({
        tx,
        restaurantId,
        branchId,
        branch: order.branch,
        tableSessionId: order.tableSessionId,
        orderId: order.id,
        tableNumber: order.table?.tableNumber ?? 'DELIVERY',
        unbilledOrders: [order],
        actorUserId,
        dto,
        ipAddress,
      });
    });

    const serialized = serializeInvoice(result.invoice);
    if (result.newlyCreated) {
      this.kitchenGateway?.emitInvoiceUpdated({
        id: serialized.id,
        branchId: serialized.branchId,
        tableSessionId: serialized.tableSessionId,
      });
      void this.notificationsService?.triggerBillReady({
        restaurantId: serialized.restaurantId,
        branchId: serialized.branchId,
        invoiceId: serialized.id,
        invoiceNumber: serialized.invoiceNumber,
        tableNumber: serialized.tableNumber ?? 'DELIVERY',
        amount: serialized.totalAmount,
        customerId: serialized.customerId,
        customerPhone: serialized.customerPhone,
      });
    }

    return serialized;
  }

  async issueOrGetSessionInvoice(params: {
    restaurantId: string;
    branchId: string;
    tableSessionId: string;
    actorUserId?: string | null;
    dto?: CreateSessionInvoiceDto;
    ipAddress?: string;
  }) {
    const {
      restaurantId,
      branchId,
      tableSessionId,
      actorUserId = null,
      dto = {},
      ipAddress,
    } = params;

    const result = await this.prisma.$transaction(async (tx) => {
      const session = await tx.tableSession.findFirst({
        where: { id: tableSessionId, branchId, restaurantId },
        select: {
          id: true,
          status: true,
          table: {
            select: {
              id: true,
              tableNumber: true,
              branch: {
                select: {
                  id: true,
                  name: true,
                  phone: true,
                  addressLine1: true,
                  addressLine2: true,
                  city: true,
                  state: true,
                  postalCode: true,
                  gstin: true,
                  restaurant: {
                    select: {
                      id: true,
                      name: true,
                      legalName: true,
                      gstin: true,
                      settings: {
                        select: {
                          currency: true,
                          taxInclusivePrices: true,
                          invoicePrefix: true,
                          defaultGstType: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          orders: {
            where: {
              status: { notIn: [OrderStatus.CANCELLED, OrderStatus.REJECTED] },
            },
            orderBy: { placedAt: 'asc' },
            select: {
              id: true,
              invoiceId: true,
              customerId: true,
              customerWhatsapp: true,
              currency: true,
              items: {
                orderBy: { createdAt: 'asc' },
                select: {
                  id: true,
                  itemName: true,
                  variantName: true,
                  quantity: true,
                  unitPrice: true,
                  totalPrice: true,
                  addons: {
                    select: { addonName: true, quantity: true },
                  },
                },
              },
              customer: { select: { id: true, name: true, phone: true } },
            },
          },
        },
      });

      if (!session) {
        throw new NotFoundException('Table session not found in this branch');
      }

      const unbilledOrders = session.orders.filter((o) => o.invoiceId === null);
      if (unbilledOrders.length === 0) {
        const latestInvoice = await tx.invoice.findFirst({
          where: {
            tableSessionId,
            branchId,
            restaurantId,
            status: { not: InvoiceStatus.VOID },
          },
          orderBy: { issuedAt: 'desc' },
          select: INVOICE_FULL_SELECT,
        });

        if (latestInvoice) {
          return {
            invoice: latestInvoice,
            newlyCreated: false,
            sessionUpdated: null,
          };
        }

        throw new BadRequestException(
          'No billable orders found in this table session',
        );
      }

      const issued = await this.issueInvoiceForOrdersTx({
        tx,
        restaurantId,
        branchId,
        branch: session.table.branch,
        tableSessionId: session.id,
        orderId: null,
        tableNumber: session.table.tableNumber,
        unbilledOrders,
        actorUserId,
        dto,
        ipAddress,
      });

      let sessionUpdated: { id: string; branchId: string } | null = null;
      if (session.status === TableSessionStatus.OPEN) {
        await tx.tableSession.update({
          where: { id: session.id },
          data: { status: TableSessionStatus.BILL_REQUESTED },
        });
        sessionUpdated = { id: session.id, branchId };
      }

      return { ...issued, sessionUpdated };
    });

    const serialized = serializeInvoice(result.invoice);
    if (result.newlyCreated) {
      this.kitchenGateway?.emitInvoiceUpdated({
        id: serialized.id,
        branchId: serialized.branchId,
        tableSessionId: serialized.tableSessionId,
      });
      void this.notificationsService?.triggerBillReady({
        restaurantId: serialized.restaurantId,
        branchId: serialized.branchId,
        invoiceId: serialized.id,
        invoiceNumber: serialized.invoiceNumber,
        tableNumber: serialized.tableNumber ?? '-',
        amount: serialized.totalAmount,
        customerId: serialized.customerId,
        customerPhone: serialized.customerPhone,
      });
    }
    if (result.sessionUpdated) {
      this.kitchenGateway?.emitTableSessionUpdated(result.sessionUpdated);
    }

    return serialized;
  }

  private async issueInvoiceForOrdersTx(params: {
    tx: Prisma.TransactionClient;
    restaurantId: string;
    branchId: string;
    branch: {
      id: string;
      name: string;
      phone: string | null;
      addressLine1: string | null;
      addressLine2: string | null;
      city: string | null;
      state: string | null;
      postalCode: string | null;
      gstin: string | null;
      restaurant: {
        id: string;
        name: string;
        legalName: string | null;
        gstin: string | null;
        settings: {
          currency: string;
          taxInclusivePrices: boolean;
          invoicePrefix: string;
          defaultGstType: GstType;
        } | null;
      };
    };
    tableSessionId: string | null;
    orderId: string | null;
    tableNumber: string | null;
    unbilledOrders: Array<{
      id: string;
      customerId: string | null;
      customerWhatsapp: string | null;
      currency: string;
      items: Array<{
        id: string;
        itemName: string;
        variantName: string | null;
        quantity: number;
        totalPrice: Prisma.Decimal;
        addons: Array<{ addonName: string; quantity: number }>;
      }>;
      customer: { id: string; name: string | null; phone: string | null } | null;
    }>;
    actorUserId: string | null;
    dto: CreateSessionInvoiceDto;
    ipAddress?: string;
  }) {
    const {
      tx,
      restaurantId,
      branchId,
      branch,
      tableSessionId,
      orderId,
      tableNumber,
      unbilledOrders,
      actorUserId,
      dto,
      ipAddress,
    } = params;

    const taxRate = await this.resolveApplicableTaxRateTx(
      tx,
      restaurantId,
      branchId,
      dto.taxRateId,
    );

    const settings = branch.restaurant.settings;
    const gstType =
      dto.gstType ??
      taxRate?.gstType ??
      settings?.defaultGstType ??
      GstType.CGST_SGST;
    const ratePercent = taxRate?.ratePercent ?? new Prisma.Decimal(0);
    const taxInclusivePrices = settings?.taxInclusivePrices ?? false;

    const lineInputs: GstLineInput[] = [];
    for (const order of unbilledOrders) {
      for (const item of order.items) {
        const addonText =
          item.addons.length > 0
            ? ` + ${item.addons.map((a) => `${a.quantity}x ${a.addonName}`).join(', ')}`
            : '';
        const variantText = item.variantName ? ` (${item.variantName})` : '';
        const perUnitEffective = item.totalPrice
          .div(new Prisma.Decimal(item.quantity))
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

        lineInputs.push({
          orderId: order.id,
          orderItemId: item.id,
          description: `${item.itemName}${variantText}${addonText}`,
          hsnSacCode: taxRate?.hsnSacCode ?? null,
          quantity: item.quantity,
          unitPrice: perUnitEffective,
          lineTotalInclusiveOfAddons: item.totalPrice,
        });
      }
    }

    if (lineInputs.length === 0) {
      throw new BadRequestException('Selected orders contain no line items');
    }

    const calculated = calculateGstInvoice({
      items: lineInputs,
      ratePercent,
      gstType,
      taxInclusivePrices,
      discountAmount:
        dto.discountAmount !== undefined
          ? new Prisma.Decimal(dto.discountAmount)
          : new Prisma.Decimal(0),
      hsnSacCode: taxRate?.hsnSacCode ?? null,
    });

    const primaryCustomer =
      unbilledOrders.find((o) => o.customer)?.customer ?? null;
    const now = new Date();
    const prefix = settings?.invoicePrefix ?? 'INV';
    const invoiceNumber = this.generateInvoiceNumber(prefix, now);
    const restaurant = branch.restaurant;

    const addressParts = [
      branch.addressLine1,
      branch.addressLine2,
      branch.city,
      branch.state,
      branch.postalCode,
    ].filter((part): part is string => Boolean(part && part.trim()));

    const created = await tx.invoice.create({
      data: {
        restaurantId,
        branchId,
        tableSessionId,
        orderId,
        customerId: primaryCustomer?.id ?? null,
        issuedByUserId: actorUserId,
        invoiceNumber,
        status: InvoiceStatus.ISSUED,
        currency: unbilledOrders[0]?.currency ?? settings?.currency ?? 'INR',
        sellerLegalName: restaurant.legalName ?? restaurant.name,
        sellerTradeName: restaurant.name,
        sellerGstin: branch.gstin ?? restaurant.gstin ?? null,
        branchName: branch.name,
        branchAddress: addressParts.length > 0 ? addressParts.join(', ') : null,
        branchState: branch.state ?? null,
        branchPhone: branch.phone ?? null,
        tableNumber,
        customerName: primaryCustomer?.name ?? null,
        customerPhone:
          primaryCustomer?.phone ?? unbilledOrders[0]?.customerWhatsapp ?? null,
        customerGstin: dto.customerGstin?.trim().toUpperCase() || null,
        placeOfSupply: dto.placeOfSupply?.trim() || branch.state || null,
        taxRateNameSnapshot: taxRate?.name ?? 'Tax Exempt (0%)',
        taxRatePercentSnapshot:
          calculated.lines[0]?.taxRatePercent ?? new Prisma.Decimal(0),
        gstType,
        subtotalAmount: calculated.subtotalAmount,
        discountAmount: calculated.discountAmount,
        taxableAmount: calculated.taxableAmount,
        cgstAmount: calculated.cgstAmount,
        sgstAmount: calculated.sgstAmount,
        igstAmount: calculated.igstAmount,
        taxAmount: calculated.taxAmount,
        tipAmount: calculated.tipAmount,
        roundOffAmount: calculated.roundOffAmount,
        totalAmount: calculated.totalAmount,
        paidAmount: new Prisma.Decimal(0),
        refundedAmount: new Prisma.Decimal(0),
        notes: dto.notes?.trim() || null,
        issuedAt: now,
      },
      select: { id: true },
    });

    await tx.invoiceItem.createMany({
      data: calculated.lines.map((line) => ({
        restaurantId,
        invoiceId: created.id,
        orderId: line.orderId,
        orderItemId: line.orderItemId,
        description: line.description,
        hsnSacCode: line.hsnSacCode,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        discountAmount: line.discountAmount,
        taxableAmount: line.taxableAmount,
        taxRatePercent: line.taxRatePercent,
        cgstAmount: line.cgstAmount,
        sgstAmount: line.sgstAmount,
        igstAmount: line.igstAmount,
        totalAmount: line.totalAmount,
      })),
    });

    await tx.order.updateMany({
      where: { id: { in: unbilledOrders.map((o) => o.id) } },
      data: { invoiceId: created.id },
    });

    await this.auditService.record(
      {
        restaurantId,
        branchId,
        actorUserId: actorUserId ?? undefined,
        action: 'INVOICE_ISSUED',
        entityType: 'Invoice',
        entityId: created.id,
        metadata: {
          invoiceNumber,
          tableSessionId,
          orderId,
          totalAmount: calculated.totalAmount.toFixed(2),
          taxAmount: calculated.taxAmount.toFixed(2),
          gstType,
        },
        ipAddress,
      },
      tx,
    );

    const fullInvoice = await tx.invoice.findUniqueOrThrow({
      where: { id: created.id },
      select: INVOICE_FULL_SELECT,
    });

    return { invoice: fullInvoice, newlyCreated: true };
  }

  async listBranchInvoices(tenant: TenantContext, query: ListInvoicesQueryDto) {
    const branchId = this.requireBranchId(tenant);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.InvoiceWhereInput = {
      restaurantId: tenant.restaurantId,
      branchId,
      ...(query.status
        ? { status: query.status }
        : query.openOnly
          ? {
              status: {
                in: [
                  InvoiceStatus.DRAFT,
                  InvoiceStatus.ISSUED,
                  InvoiceStatus.PARTIALLY_PAID,
                ],
              },
            }
          : {}),
      ...(query.tableSessionId ? { tableSessionId: query.tableSessionId } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.invoice.findMany({
        where,
        skip,
        take: limit,
        orderBy: { issuedAt: 'desc' },
        select: INVOICE_FULL_SELECT,
      }),
      this.prisma.invoice.count({ where }),
    ]);

    return {
      items: items.map((inv) => serializeInvoice(inv)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getBranchInvoice(tenant: TenantContext, invoiceId: string) {
    const branchId = this.requireBranchId(tenant);
    const invoice = await this.prisma.invoice.findFirst({
      where: { id: invoiceId, branchId, restaurantId: tenant.restaurantId },
      select: INVOICE_FULL_SELECT,
    });
    if (!invoice) {
      throw new NotFoundException('Invoice not found in this branch');
    }
    return serializeInvoice(invoice);
  }

  async getInvoicePdfBuffer(tenant: TenantContext, invoiceId: string) {
    const invoice = await this.getBranchInvoice(tenant, invoiceId);
    const buffer = await renderInvoicePdfBuffer(invoice);
    return {
      filename: `${invoice.invoiceNumber}.pdf`,
      buffer,
    };
  }

  async voidInvoice(
    tenant: TenantContext,
    invoiceId: string,
    actorUserId: string,
    dto: VoidInvoiceDto,
    ipAddress?: string,
  ) {
    const branchId = this.requireBranchId(tenant);

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.invoice.findFirst({
        where: { id: invoiceId, branchId, restaurantId: tenant.restaurantId },
        select: {
          id: true,
          status: true,
          paidAmount: true,
          invoiceNumber: true,
          tableSessionId: true,
        },
      });
      if (!existing) {
        throw new NotFoundException('Invoice not found in this branch');
      }
      if (existing.status === InvoiceStatus.VOID) {
        throw new BadRequestException('Invoice is already void');
      }
      if (existing.paidAmount.gt(new Prisma.Decimal(0))) {
        throw new ConflictException(
          'Cannot void an invoice that has captured payments; issue a refund instead',
        );
      }

      await tx.invoice.update({
        where: { id: existing.id },
        data: {
          status: InvoiceStatus.VOID,
          voidedAt: new Date(),
          notes: dto.reason.trim(),
        },
      });

      await tx.order.updateMany({
        where: { invoiceId: existing.id, branchId, restaurantId: tenant.restaurantId },
        data: { invoiceId: null },
      });

      await this.auditService.record(
        {
          restaurantId: tenant.restaurantId,
          branchId,
          actorUserId,
          action: 'INVOICE_VOIDED',
          entityType: 'Invoice',
          entityId: existing.id,
          metadata: {
            invoiceNumber: existing.invoiceNumber,
            reason: dto.reason.trim(),
          },
          ipAddress,
        },
        tx,
      );

      return tx.invoice.findUniqueOrThrow({
        where: { id: existing.id },
        select: INVOICE_FULL_SELECT,
      });
    });

    const serialized = serializeInvoice(updated);
    this.kitchenGateway?.emitInvoiceUpdated({
      id: serialized.id,
      branchId: serialized.branchId,
      tableSessionId: serialized.tableSessionId,
    });
    return serialized;
  }

  private async resolveApplicableTaxRateTx(
    tx: Prisma.TransactionClient,
    restaurantId: string,
    branchId: string,
    explicitTaxRateId?: string,
  ) {
    if (explicitTaxRateId) {
      const explicit = await tx.taxRate.findFirst({
        where: {
          id: explicitTaxRateId,
          restaurantId,
          isActive: true,
          OR: [{ branchId }, { branchId: null }],
        },
      });
      if (!explicit) {
        throw new NotFoundException('Active tax rate not found for this branch');
      }
      return explicit;
    }

    const branchDefault = await tx.taxRate.findFirst({
      where: { restaurantId, branchId, isActive: true, isDefault: true },
    });
    if (branchDefault) return branchDefault;

    return tx.taxRate.findFirst({
      where: { restaurantId, branchId: null, isActive: true, isDefault: true },
    });
  }

  private generateInvoiceNumber(prefix: string, now: Date): string {
    const y = now.getUTCFullYear();
    const m = String(now.getUTCMonth() + 1).padStart(2, '0');
    const suffix = randomBytes(3).toString('hex').toUpperCase();
    return `${prefix}-${y}${m}-${suffix}`;
  }

  private requireBranchId(tenant: TenantContext): string {
    if (!tenant.branchId) {
      throw new BadRequestException('Branch context is missing');
    }
    return tenant.branchId;
  }
}
