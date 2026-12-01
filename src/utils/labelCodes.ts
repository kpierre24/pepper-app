import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';

const MONTH_ABBR = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
];

export function getTodayIsoDate(): string {
  return new Date().toISOString().split('T')[0];
}

export function addOneYearIso(isoDate: string): string {
  const base = isoDate && /^\d{4}-\d{2}-\d{2}/.test(isoDate) ? isoDate.slice(0, 10) : getTodayIsoDate();
  const d = new Date(`${base}T12:00:00`);
  if (Number.isNaN(d.getTime())) {
    const next = new Date();
    next.setFullYear(next.getFullYear() + 1);
    return next.toISOString().split('T')[0];
  }
  d.setFullYear(d.getFullYear() + 1);
  return d.toISOString().split('T')[0];
}

export function formatLabelDate(isoDate?: string): string {
  if (!isoDate) return '—';
  const match = isoDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return isoDate;
  const year = match[1];
  const monthIdx = parseInt(match[2], 10) - 1;
  const day = match[3];
  const month = MONTH_ABBR[monthIdx] || match[2];
  return `${day} ${month} ${year}`;
}

export function sanitizeBarcodeValue(raw: string): string {
  const ascii = (raw || '').replace(/[^\x20-\x7E]/g, '').trim();
  return ascii || 'RA-SAUCE';
}

export function renderBarcodeDataUrl(
  rawValue: string,
  options?: { height?: number; width?: number; fontSize?: number; displayValue?: boolean }
): string {
  if (typeof document === 'undefined') return '';
  const value = sanitizeBarcodeValue(rawValue);
  const canvas = document.createElement('canvas');
  try {
    JsBarcode(canvas, value, {
      format: 'CODE128',
      lineColor: '#1c1917',
      background: '#ffffff',
      width: options?.width ?? 2.2,
      height: options?.height ?? 64,
      displayValue: options?.displayValue ?? true,
      font: 'monospace',
      fontSize: options?.fontSize ?? 14,
      textMargin: 4,
      margin: 8,
    });
    return canvas.toDataURL('image/png');
  } catch (err) {
    console.error('Barcode generation error', err);
    return '';
  }
}

export async function generateQrDataUrl(text: string, width = 512): Promise<string> {
  if (!text) return '';
  return QRCode.toDataURL(text, {
    width,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#1c1917',
      light: '#ffffff',
    },
  });
}
