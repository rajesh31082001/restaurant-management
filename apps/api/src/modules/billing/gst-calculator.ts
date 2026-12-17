import { Prisma } from '../../generated/prisma/client.js';
import { GstType } from '../../generated/prisma/enums.js';

export interface GstLineInput {
  orderId?: string | null;
  orderItemId?: string | null;
  description: string;
  hsnSacCode?: string | null;
  quantity: number;
  unitPrice: Prisma.Decimal;
  lineTotalInclusiveOfAddons: Prisma.Decimal;
}

export interface ComputedInvoiceLine {
  orderId: string | null;
  orderItemId: string | null;
  description: string;
  hsnSacCode: string | null;
  quantity: number;
  unitPrice: Prisma.Decimal;
  discountAmount: Prisma.Decimal;
  taxableAmount: Prisma.Decimal;
  taxRatePercent: Prisma.Decimal;
  cgstAmount: Prisma.Decimal;
  sgstAmount: Prisma.Decimal;
  igstAmount: Prisma.Decimal;
  totalAmount: Prisma.Decimal;
}

export interface ComputedGstInvoiceTotals {
  lines: ComputedInvoiceLine[];
  subtotalAmount: Prisma.Decimal;
  discountAmount: Prisma.Decimal;
  taxableAmount: Prisma.Decimal;
  cgstAmount: Prisma.Decimal;
  sgstAmount: Prisma.Decimal;
  igstAmount: Prisma.Decimal;
  taxAmount: Prisma.Decimal;
  tipAmount: Prisma.Decimal;
  roundOffAmount: Prisma.Decimal;
  totalAmount: Prisma.Decimal;
}

function r2(d: Prisma.Decimal): Prisma.Decimal {
  return d.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

export function calculateGstInvoice(params: {
  items: GstLineInput[];
  ratePercent: Prisma.Decimal;
  gstType: GstType;
  taxInclusivePrices: boolean;
  discountAmount?: Prisma.Decimal;
  tipAmount?: Prisma.Decimal;
  hsnSacCode?: string | null;
}): ComputedGstInvoiceTotals {
  const zero = new Prisma.Decimal(0);
  const hundred = new Prisma.Decimal(100);
  const effectiveRate =
    params.gstType === GstType.EXEMPT ? zero : params.ratePercent;

  const grossSubtotal = params.items.reduce(
    (sum, item) => sum.add(item.lineTotalInclusiveOfAddons),
    zero,
  );
  const totalDiscount = r2(
    Prisma.Decimal.min(params.discountAmount ?? zero, grossSubtotal),
  );
  const tipAmount = r2(params.tipAmount ?? zero);

  let remainingDiscount = totalDiscount;
  let subtotalAmount = zero;
  let taxableAmount = zero;
  let cgstAmount = zero;
  let sgstAmount = zero;
  let igstAmount = zero;

  const computedLines: ComputedInvoiceLine[] = params.items.map(
    (item, idx) => {
      const isLast = idx === params.items.length - 1;
      const lineGross = r2(item.lineTotalInclusiveOfAddons);

      // Proportional discount allocation with last-line cent reconciliation
      let lineDiscount = zero;
      if (totalDiscount.gt(zero) && grossSubtotal.gt(zero)) {
        lineDiscount = isLast
          ? r2(remainingDiscount)
          : r2(totalDiscount.mul(lineGross).div(grossSubtotal));
        if (lineDiscount.gt(lineGross)) {
          lineDiscount = lineGross;
        }
        remainingDiscount = remainingDiscount.sub(lineDiscount);
      }

      const netAfterDiscount = r2(lineGross.sub(lineDiscount));
      let lineTaxable: Prisma.Decimal;
      let lineTaxTotal: Prisma.Decimal;

      if (effectiveRate.eq(zero)) {
        lineTaxable = netAfterDiscount;
        lineTaxTotal = zero;
      } else if (params.taxInclusivePrices) {
        lineTaxable = r2(
          netAfterDiscount.div(
            new Prisma.Decimal(1).add(effectiveRate.div(hundred)),
          ),
        );
        lineTaxTotal = r2(netAfterDiscount.sub(lineTaxable));
      } else {
        lineTaxable = netAfterDiscount;
        lineTaxTotal = r2(lineTaxable.mul(effectiveRate).div(hundred));
      }

      let lineCgst = zero;
      let lineSgst = zero;
      let lineIgst = zero;

      if (params.gstType === GstType.CGST_SGST && lineTaxTotal.gt(zero)) {
        lineCgst = r2(lineTaxTotal.div(2));
        lineSgst = r2(lineTaxTotal.sub(lineCgst));
      } else if (params.gstType === GstType.IGST && lineTaxTotal.gt(zero)) {
        lineIgst = lineTaxTotal;
      }

      const lineTotal = r2(
        lineTaxable.add(lineCgst).add(lineSgst).add(lineIgst),
      );
      const preTaxSubtotalLine = params.taxInclusivePrices
        ? r2(lineTaxable.add(lineDiscount))
        : lineGross;

      subtotalAmount = subtotalAmount.add(preTaxSubtotalLine);
      taxableAmount = taxableAmount.add(lineTaxable);
      cgstAmount = cgstAmount.add(lineCgst);
      sgstAmount = sgstAmount.add(lineSgst);
      igstAmount = igstAmount.add(lineIgst);

      return {
        orderId: item.orderId ?? null,
        orderItemId: item.orderItemId ?? null,
        description: item.description.slice(0, 300),
        hsnSacCode: item.hsnSacCode ?? params.hsnSacCode ?? null,
        quantity: item.quantity,
        unitPrice: r2(item.unitPrice),
        discountAmount: lineDiscount,
        taxableAmount: lineTaxable,
        taxRatePercent: effectiveRate,
        cgstAmount: lineCgst,
        sgstAmount: lineSgst,
        igstAmount: lineIgst,
        totalAmount: lineTotal,
      };
    },
  );

  const taxAmount = r2(cgstAmount.add(sgstAmount).add(igstAmount));
  const totalAmount = r2(taxableAmount.add(taxAmount).add(tipAmount));

  return {
    lines: computedLines,
    subtotalAmount: r2(subtotalAmount),
    discountAmount: totalDiscount,
    taxableAmount: r2(taxableAmount),
    cgstAmount: r2(cgstAmount),
    sgstAmount: r2(sgstAmount),
    igstAmount: r2(igstAmount),
    taxAmount,
    tipAmount,
    roundOffAmount: zero,
    totalAmount,
  };
}
