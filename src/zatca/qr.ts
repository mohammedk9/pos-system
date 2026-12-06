import { Invoice, ZatcaConfig, saudiStamp } from '../store';

/**
 * QRCode بترميز TLV حسب مواصفة الهيئة:
 * 1 = اسم البائع | 2 = الرقم الضريبي | 3 = التاريخ | 4 = الإجمالي | 5 = الضريبة
 * الناتج Base64 من البايتات.
 */
function tlv(tag: number, value: string): number[] {
  const bytes = [...new TextEncoder().encode(value)];
  return [tag, bytes.length, ...bytes];
}

const b64 = (bytes: number[]): string => {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
};

export function zatcaQr(inv: Invoice, z: ZatcaConfig): string {
  // الوسم 3 يقارنه مدقّق الهيئة حرفياً بـ IssueDate + T + IssueTime،
  // بلا لاحقة Z: الطابع الزمني بلا منطقة يُقرأ كوقت سعودي محلي.
  const stamp = saudiStamp(new Date(inv.ts));
  const parts = [
    ...tlv(1, z.sellerName || ''),
    ...tlv(2, z.vatNumber || ''),
    ...tlv(3, stamp.iso),
    ...tlv(4, (inv.total / 100).toFixed(2)),
    ...tlv(5, (inv.vat / 100).toFixed(2)),
  ];
  return b64(parts);
}

/** QR المرحلة الثانية من فاتورة موقعة (يُفضَّل عند توفر signedXml) */
export function zatcaQrPhase2(
  inv: Invoice,
  z: ZatcaConfig,
  invoiceHashBase64: string,
  signatureBase64: string,
  publicKeyDer: Uint8Array,
  certificateSignature?: Uint8Array,
): string {
  const stamp = saudiStamp(new Date(inv.ts));
  const parts: number[][] = [
    tlv(1, z.sellerName || ''),
    tlv(2, z.vatNumber || ''),
    tlv(3, stamp.iso),
    tlv(4, (inv.total / 100).toFixed(2)),
    tlv(5, ((inv.vat ?? 0) / 100).toFixed(2)),
    tlv(6, invoiceHashBase64),
    tlv(7, signatureBase64),
  ];
  const raw: number[] = [];
  for (const p of parts) raw.push(...p);
  const pushRaw = (tag: number, data: Uint8Array) => { raw.push(tag, data.length, ...data); };
  pushRaw(8, publicKeyDer);
  if (certificateSignature) pushRaw(9, certificateSignature);
  return b64(raw);
}

/** محتوى QR بشكل مقروء (للفحص) */
export const zatcaQrPlain = (inv: Invoice, z: ZatcaConfig): string =>
  [
    `Seller: ${z.sellerName}`,
    `VAT No: ${z.vatNumber}`,
    `Date: ${saudiStamp(new Date(inv.ts)).iso}`,
    `Total: ${(inv.total / 100).toFixed(2)}`,
    `VAT: ${(inv.vat / 100).toFixed(2)}`,
  ].join('\n');