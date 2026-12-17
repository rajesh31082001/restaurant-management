import { Injectable } from '@nestjs/common';
import QRCode from 'qrcode';

export interface BuildUpiQrInput {
  upiVpa: string;
  payeeName: string;
  amount: string;
  currency: string;
  transactionRef: string;
  note: string;
}

export interface BuildUpiQrResult {
  upiUri: string;
  qrDataUrl: string;
}

@Injectable()
export class UpiDeepLinkProvider {
  buildUpiDeepLink(input: BuildUpiQrInput): string {
    const queryPairs: Array<[string, string]> = [
      ['pa', input.upiVpa.trim()],
      ['pn', input.payeeName.trim()],
      ['am', input.amount],
      ['cu', input.currency.toUpperCase()],
      ['tr', input.transactionRef],
      ['tn', input.note.slice(0, 80)],
    ];

    const query = queryPairs
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join('&');

    return `upi://pay?${query}`;
  }

  async generateUpiQr(input: BuildUpiQrInput): Promise<BuildUpiQrResult> {
    const upiUri = this.buildUpiDeepLink(input);
    const qrDataUrl = await QRCode.toDataURL(upiUri, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 320,
    });

    return { upiUri, qrDataUrl };
  }
}
