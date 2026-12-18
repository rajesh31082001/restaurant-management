import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { buildReportsExcelBuffer } from './excel-exporter.js';

describe('excel-exporter', () => {
  it('builds a valid multi-sheet XLSX workbook readable back via ExcelJS', async () => {
    const { buffer, totalRows } = await buildReportsExcelBuffer({
      restaurantName: 'Spice Bistro',
      branchLabel: 'All Branches',
      startDate: '2026-12-01',
      endDate: '2026-12-18',
      summaryRows: [
        {
          period: '2026-12-18',
          ordersCount: 4,
          completedCount: 3,
          cancelledCount: 1,
          grossSales: '1260.00',
          discountTotal: '0.00',
          taxTotal: '60.00',
          refundTotal: '0.00',
          netCollected: '1260.00',
        },
      ],
      orders: [
        {
          orderNumber: 'ORD-001',
          branchName: 'Park Street',
          tableNumber: 'T-01',
          status: 'COMPLETED',
          customerPhone: '+919876543210',
          subtotalAmount: '1200.00',
          discountAmount: '0.00',
          taxAmount: '60.00',
          totalAmount: '1260.00',
          placedAt: '2026-12-18T12:00:00.000Z',
        },
      ],
      orderItems: [
        {
          orderNumber: 'ORD-001',
          branchName: 'Park Street',
          categoryName: 'Biryani',
          itemName: 'Chicken Biryani',
          variantName: 'Full',
          quantity: 3,
          unitPrice: '400.00',
          totalPrice: '1200.00',
          status: 'SERVED',
        },
      ],
      paymentsAndGst: [
        {
          invoiceNumber: 'INV-2026-0001',
          branchName: 'Park Street',
          gstin: '19AABCS1234F1Z5',
          tableNumber: 'T-01',
          gstType: 'CGST_SGST',
          taxableAmount: '1200.00',
          cgstAmount: '30.00',
          sgstAmount: '30.00',
          igstAmount: '0.00',
          taxAmount: '60.00',
          totalAmount: '1260.00',
          paidAmount: '1260.00',
          refundedAmount: '0.00',
          paymentMethods: 'UPI_QR',
          status: 'PAID',
          issuedAt: '2026-12-18T12:30:00.000Z',
        },
      ],
      inventoryRows: [
        {
          branchName: 'Park Street',
          categoryName: 'Proteins',
          itemName: 'Chicken',
          unit: 'KILOGRAM',
          currentQuantity: '2.400',
          reorderLevel: '1.000',
          lastUnitCost: '260.00',
          isLowStock: 'NO',
        },
      ],
      customers: [
        {
          name: 'Aarav',
          phone: '+919876543210',
          ordersCount: 1,
          totalSpend: '1260.00',
          whatsappOrderUpdates: 'YES',
          whatsappMarketing: 'NO',
        },
      ],
    });

    expect(totalRows).toBe(6);
    expect(buffer.byteLength).toBeGreaterThan(1000);

    const parsed = new ExcelJS.Workbook();
    await parsed.xlsx.load(Uint8Array.from(buffer).buffer);
    expect(parsed.worksheets.map((ws) => ws.name)).toEqual([
      'Sales Summary',
      'Orders',
      'Order Items',
      'Payments & GST',
      'Inventory Summary',
      'Customers',
    ]);
    expect(parsed.getWorksheet('Orders')?.getRow(2).getCell(1).value).toBe(
      'ORD-001',
    );
  });
});
