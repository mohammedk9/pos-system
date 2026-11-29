export type VatMode = 'none' | 'incl' | 'add'; // بدون ضريبة | الأسعار شاملة | إضافة 15% فوق السعر

/** كل المبالغ بالهللات. التقريب على مستوى الفاتورة. */
export function calc(sum: number, mode: VatMode): { net: number; vat: number; total: number } {
  if (mode === 'incl') { const vat = Math.round((sum * 15) / 115); return { net: sum - vat, vat, total: sum }; }
  if (mode === 'add') { const vat = Math.round((sum * 15) / 100); return { net: sum, vat, total: sum + vat }; }
  return { net: sum, vat: 0, total: sum };
}