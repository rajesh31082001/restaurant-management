import ExcelJS from 'exceljs';

export interface ExcelReportPayload {
  restaurantName: string;
  branchLabel: string;
  startDate: string;
  endDate: string;
  summaryRows: Array<{
    period: string;
    ordersCount: number;
    completedCount: number;
    cancelledCount: number;
    grossSales: string;
    discountTotal: string;
    taxTotal: string;
    refundTotal: string;
    netCollected: string;
  }>;
  orders: Array<{
    orderNumber: string;
    branchName: string;
    tableNumber: string;
    status: string;
    customerPhone: string;
    subtotalAmount: string;
    discountAmount: string;
    taxAmount: string;
    totalAmount: string;
    placedAt: string;
  }>;
  orderItems: Array<{
    orderNumber: string;
    branchName: string;
    categoryName: string;
    itemName: string;
    variantName: string;
    quantity: number;
    unitPrice: string;
    totalPrice: string;
    status: string;
  }>;
  paymentsAndGst: Array<{
    invoiceNumber: string;
    branchName: string;
    gstin: string;
    tableNumber: string;
    gstType: string;
    taxableAmount: string;
    cgstAmount: string;
    sgstAmount: string;
    igstAmount: string;
    taxAmount: string;
    totalAmount: string;
    paidAmount: string;
    refundedAmount: string;
    paymentMethods: string;
    status: string;
    issuedAt: string;
  }>;
  inventoryRows: Array<{
    branchName: string;
    categoryName: string;
    itemName: string;
    unit: string;
    currentQuantity: string;
    reorderLevel: string;
    lastUnitCost: string;
    isLowStock: string;
  }>;
  customers: Array<{
    name: string;
    phone: string;
    ordersCount: number;
    totalSpend: string;
    whatsappOrderUpdates: string;
    whatsappMarketing: string;
  }>;
}

function styleHeaderRow(sheet: ExcelJS.Worksheet): void {
  const row = sheet.getRow(1);
  row.font = { bold: true };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
}

function autoFitColumns(sheet: ExcelJS.Worksheet): void {
  sheet.columns.forEach((column) => {
    if (!column.eachCell) return;
    let maxLen = 12;
    column.eachCell({ includeEmpty: true }, (cell) => {
      const text =
        typeof cell.value === 'string' || typeof cell.value === 'number'
          ? String(cell.value)
          : '';
      const len = text.length;
      if (len + 2 > maxLen) {
        maxLen = Math.min(len + 2, 42);
      }
    });
    column.width = maxLen;
  });
}

export async function buildReportsExcelBuffer(
  payload: ExcelReportPayload,
): Promise<{ buffer: Buffer; totalRows: number }> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'RestroManagement';
  workbook.created = new Date();

  let totalRows = 0;

  // 1. Sales Summary
  const summarySheet = workbook.addWorksheet('Sales Summary');
  summarySheet.columns = [
    { header: 'Period', key: 'period' },
    { header: 'Orders', key: 'ordersCount' },
    { header: 'Completed Orders', key: 'completedCount' },
    { header: 'Cancelled/Rejected', key: 'cancelledCount' },
    { header: 'Gross Sales', key: 'grossSales' },
    { header: 'Discounts', key: 'discountTotal' },
    { header: 'GST Tax', key: 'taxTotal' },
    { header: 'Refunds', key: 'refundTotal' },
    { header: 'Net Collected', key: 'netCollected' },
  ];
  for (const r of payload.summaryRows) {
    summarySheet.addRow(r);
    totalRows++;
  }
  styleHeaderRow(summarySheet);
  autoFitColumns(summarySheet);

  // 2. Orders
  const ordersSheet = workbook.addWorksheet('Orders');
  ordersSheet.columns = [
    { header: 'Order Number', key: 'orderNumber' },
    { header: 'Branch', key: 'branchName' },
    { header: 'Table', key: 'tableNumber' },
    { header: 'Status', key: 'status' },
    { header: 'Customer Phone', key: 'customerPhone' },
    { header: 'Subtotal', key: 'subtotalAmount' },
    { header: 'Discount', key: 'discountAmount' },
    { header: 'Tax', key: 'taxAmount' },
    { header: 'Total', key: 'totalAmount' },
    { header: 'Placed At (UTC)', key: 'placedAt' },
  ];
  for (const r of payload.orders) {
    ordersSheet.addRow(r);
    totalRows++;
  }
  styleHeaderRow(ordersSheet);
  autoFitColumns(ordersSheet);

  // 3. Order Items
  const itemsSheet = workbook.addWorksheet('Order Items');
  itemsSheet.columns = [
    { header: 'Order Number', key: 'orderNumber' },
    { header: 'Branch', key: 'branchName' },
    { header: 'Category', key: 'categoryName' },
    { header: 'Dish Name', key: 'itemName' },
    { header: 'Variant', key: 'variantName' },
    { header: 'Quantity', key: 'quantity' },
    { header: 'Unit Price', key: 'unitPrice' },
    { header: 'Line Total', key: 'totalPrice' },
    { header: 'Status', key: 'status' },
  ];
  for (const r of payload.orderItems) {
    itemsSheet.addRow(r);
    totalRows++;
  }
  styleHeaderRow(itemsSheet);
  autoFitColumns(itemsSheet);

  // 4. Payments & GST
  const gstSheet = workbook.addWorksheet('Payments & GST');
  gstSheet.columns = [
    { header: 'Invoice Number', key: 'invoiceNumber' },
    { header: 'Branch', key: 'branchName' },
    { header: 'Seller GSTIN', key: 'gstin' },
    { header: 'Table', key: 'tableNumber' },
    { header: 'GST Type', key: 'gstType' },
    { header: 'Taxable Amount', key: 'taxableAmount' },
    { header: 'CGST', key: 'cgstAmount' },
    { header: 'SGST', key: 'sgstAmount' },
    { header: 'IGST', key: 'igstAmount' },
    { header: 'Total Tax', key: 'taxAmount' },
    { header: 'Invoice Total', key: 'totalAmount' },
    { header: 'Paid Amount', key: 'paidAmount' },
    { header: 'Refunded Amount', key: 'refundedAmount' },
    { header: 'Payment Methods', key: 'paymentMethods' },
    { header: 'Invoice Status', key: 'status' },
    { header: 'Issued At (UTC)', key: 'issuedAt' },
  ];
  for (const r of payload.paymentsAndGst) {
    gstSheet.addRow(r);
    totalRows++;
  }
  styleHeaderRow(gstSheet);
  autoFitColumns(gstSheet);

  // 5. Inventory Summary
  const invSheet = workbook.addWorksheet('Inventory Summary');
  invSheet.columns = [
    { header: 'Branch', key: 'branchName' },
    { header: 'Category', key: 'categoryName' },
    { header: 'Ingredient', key: 'itemName' },
    { header: 'Unit', key: 'unit' },
    { header: 'Current Quantity', key: 'currentQuantity' },
    { header: 'Reorder Level', key: 'reorderLevel' },
    { header: 'Last Unit Cost', key: 'lastUnitCost' },
    { header: 'Low Stock Alert', key: 'isLowStock' },
  ];
  for (const r of payload.inventoryRows) {
    invSheet.addRow(r);
    totalRows++;
  }
  styleHeaderRow(invSheet);
  autoFitColumns(invSheet);

  // 6. Customers
  const custSheet = workbook.addWorksheet('Customers');
  custSheet.columns = [
    { header: 'Customer Name', key: 'name' },
    { header: 'WhatsApp / Phone', key: 'phone' },
    { header: 'Orders in Period', key: 'ordersCount' },
    { header: 'Total Spend', key: 'totalSpend' },
    { header: 'Order Updates Consent', key: 'whatsappOrderUpdates' },
    { header: 'Marketing Consent', key: 'whatsappMarketing' },
  ];
  for (const r of payload.customers) {
    custSheet.addRow(r);
    totalRows++;
  }
  styleHeaderRow(custSheet);
  autoFitColumns(custSheet);

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return {
    buffer: Buffer.from(arrayBuffer),
    totalRows,
  };
}
