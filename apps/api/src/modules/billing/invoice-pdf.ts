import PDFDocument from 'pdfkit';
import type { serializeInvoice } from './billing.mapper.js';

export type SerializedInvoice = ReturnType<typeof serializeInvoice>;

export function renderInvoicePdfBuffer(
  invoice: SerializedInvoice,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const isGstRegistered =
      Boolean(invoice.sellerGstin) && invoice.gstType !== 'EXEMPT';

    doc
      .fontSize(16)
      .font('Helvetica-Bold')
      .text(isGstRegistered ? 'TAX INVOICE' : 'BILL OF SUPPLY', {
        align: 'center',
      });
    doc.moveDown(0.5);

    doc.fontSize(12).text(invoice.sellerLegalName);
    doc
      .fontSize(9)
      .font('Helvetica')
      .text(
        `${invoice.sellerTradeName} — ${invoice.branchName}${
          invoice.branchAddress ? ` | ${invoice.branchAddress}` : ''
        }`,
      );
    if (invoice.branchState || invoice.branchPhone) {
      doc.text(
        [
          invoice.branchState ? `State: ${invoice.branchState}` : null,
          invoice.branchPhone ? `Phone: ${invoice.branchPhone}` : null,
        ]
          .filter(Boolean)
          .join(' | '),
      );
    }
    if (invoice.sellerGstin) {
      doc.font('Helvetica-Bold').text(`GSTIN: ${invoice.sellerGstin}`);
      doc.font('Helvetica');
    }

    doc.moveDown(0.6);
    doc
      .moveTo(40, doc.y)
      .lineTo(555, doc.y)
      .strokeColor('#CBD5E1')
      .stroke();
    doc.moveDown(0.6);

    doc.text(
      `Invoice No: ${invoice.invoiceNumber}   |   Status: ${invoice.status}   |   Date: ${new Date(invoice.issuedAt).toISOString()}`,
    );
    doc.text(
      [
        invoice.tableNumber ? `Table: ${invoice.tableNumber}` : null,
        invoice.customerName ? `Customer: ${invoice.customerName}` : null,
        invoice.customerPhone ? `Phone: ${invoice.customerPhone}` : null,
        invoice.customerGstin ? `Customer GSTIN: ${invoice.customerGstin}` : null,
        invoice.placeOfSupply ? `Place of Supply: ${invoice.placeOfSupply}` : null,
      ]
        .filter(Boolean)
        .join(' | '),
    );

    doc.moveDown(0.8);
    doc.font('Helvetica-Bold');
    const startY = doc.y;
    doc.text('Description', 40, startY, { width: 200 });
    doc.text('HSN/SAC', 245, startY, { width: 55 });
    doc.text('Qty', 305, startY, { width: 30, align: 'right' });
    doc.text('Taxable', 340, startY, { width: 65, align: 'right' });
    doc.text('Tax', 410, startY, { width: 65, align: 'right' });
    doc.text('Total', 480, startY, { width: 75, align: 'right' });
    doc.moveDown(0.4);
    doc.font('Helvetica');

    for (const item of invoice.items) {
      const y = doc.y;
      const itemTax = (
        Number.parseFloat(item.cgstAmount) +
        Number.parseFloat(item.sgstAmount) +
        Number.parseFloat(item.igstAmount)
      ).toFixed(2);

      doc.text(item.description, 40, y, { width: 200 });
      doc.text(item.hsnSacCode ?? '-', 245, y, { width: 55 });
      doc.text(String(item.quantity), 305, y, { width: 30, align: 'right' });
      doc.text(item.taxableAmount, 340, y, { width: 65, align: 'right' });
      doc.text(itemTax, 410, y, { width: 65, align: 'right' });
      doc.text(item.totalAmount, 480, y, { width: 75, align: 'right' });
      doc.moveDown(0.5);
    }

    doc.moveDown(0.4);
    doc
      .moveTo(40, doc.y)
      .lineTo(555, doc.y)
      .strokeColor('#CBD5E1')
      .stroke();
    doc.moveDown(0.5);

    const addTotalRow = (label: string, val: string, bold = false) => {
      const y = doc.y;
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica');
      doc.text(label, 350, y, { width: 120, align: 'right' });
      doc.text(`${invoice.currency} ${val}`, 475, y, {
        width: 80,
        align: 'right',
      });
      doc.moveDown(0.35);
    };

    addTotalRow('Subtotal:', invoice.subtotalAmount);
    if (Number.parseFloat(invoice.discountAmount) > 0) {
      addTotalRow('Discount:', `-${invoice.discountAmount}`);
    }
    addTotalRow('Taxable Value:', invoice.taxableAmount);
    if (invoice.gstType === 'CGST_SGST') {
      addTotalRow('CGST:', invoice.cgstAmount);
      addTotalRow('SGST:', invoice.sgstAmount);
    } else if (invoice.gstType === 'IGST') {
      addTotalRow('IGST:', invoice.igstAmount);
    }
    if (Number.parseFloat(invoice.tipAmount) > 0) {
      addTotalRow('Tip:', invoice.tipAmount);
    }
    addTotalRow('Grand Total:', invoice.totalAmount, true);
    addTotalRow('Paid Amount:', invoice.paidAmount);
    addTotalRow('Balance Due:', invoice.balanceDue, true);

    if (invoice.payments.length > 0) {
      doc.moveDown(0.8);
      doc.font('Helvetica-Bold').text('Payments Recorded:');
      doc.font('Helvetica');
      for (const p of invoice.payments) {
        doc.text(
          `• ${p.method} (${p.provider}) — ${p.currency} ${p.amount} — ${p.status}${
            p.referenceNumber ? ` | Ref: ${p.referenceNumber}` : ''
          }`,
        );
      }
    }

    doc.end();
  });
}
