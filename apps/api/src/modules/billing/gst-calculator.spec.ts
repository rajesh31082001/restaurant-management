import { describe, expect, it } from 'vitest';
import { Prisma } from '../../generated/prisma/client.js';
import { GstType } from '../../generated/prisma/enums.js';
import { calculateGstInvoice } from './gst-calculator.js';

describe('calculateGstInvoice', () => {
  it('computes exclusive CGST + SGST evenly with discount reconciliation', () => {
    const result = calculateGstInvoice({
      items: [
        {
          description: 'Paneer Tikka',
          hsnSacCode: '996331',
          quantity: 2,
          unitPrice: new Prisma.Decimal('250.00'),
          lineTotalInclusiveOfAddons: new Prisma.Decimal('500.00'),
        },
        {
          description: 'Butter Naan',
          hsnSacCode: '996331',
          quantity: 2,
          unitPrice: new Prisma.Decimal('50.00'),
          lineTotalInclusiveOfAddons: new Prisma.Decimal('100.00'),
        },
      ],
      ratePercent: new Prisma.Decimal('5.00'),
      gstType: GstType.CGST_SGST,
      taxInclusivePrices: false,
      discountAmount: new Prisma.Decimal('60.00'),
    });

    expect(result.subtotalAmount.toFixed(2)).toBe('600.00');
    expect(result.discountAmount.toFixed(2)).toBe('60.00');
    expect(result.taxableAmount.toFixed(2)).toBe('540.00');
    expect(result.cgstAmount.toFixed(2)).toBe('13.50');
    expect(result.sgstAmount.toFixed(2)).toBe('13.50');
    expect(result.igstAmount.toFixed(2)).toBe('0.00');
    expect(result.taxAmount.toFixed(2)).toBe('27.00');
    expect(result.totalAmount.toFixed(2)).toBe('567.00');
  });

  it('back-calculates IGST accurately for tax-inclusive prices', () => {
    const result = calculateGstInvoice({
      items: [
        {
          description: 'Thali Combo',
          quantity: 1,
          unitPrice: new Prisma.Decimal('210.00'),
          lineTotalInclusiveOfAddons: new Prisma.Decimal('210.00'),
        },
      ],
      ratePercent: new Prisma.Decimal('5.00'),
      gstType: GstType.IGST,
      taxInclusivePrices: true,
    });

    expect(result.taxableAmount.toFixed(2)).toBe('200.00');
    expect(result.igstAmount.toFixed(2)).toBe('10.00');
    expect(result.cgstAmount.toFixed(2)).toBe('0.00');
    expect(result.sgstAmount.toFixed(2)).toBe('0.00');
    expect(result.totalAmount.toFixed(2)).toBe('210.00');
  });

  it('returns zero tax for EXEMPT invoices', () => {
    const result = calculateGstInvoice({
      items: [
        {
          description: 'Packaged Water',
          quantity: 1,
          unitPrice: new Prisma.Decimal('40.00'),
          lineTotalInclusiveOfAddons: new Prisma.Decimal('40.00'),
        },
      ],
      ratePercent: new Prisma.Decimal('18.00'),
      gstType: GstType.EXEMPT,
      taxInclusivePrices: false,
    });

    expect(result.taxAmount.toFixed(2)).toBe('0.00');
    expect(result.totalAmount.toFixed(2)).toBe('40.00');
  });
});
