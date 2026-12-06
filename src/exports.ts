import { Invoice, Product, money } from './store';
import { Totals, rank } from './reports';
import { toast } from './ui/kit';

/** هروب خلية CSV: اقتباس عند وجود فاصلة/اقتباس/سطر جديد */
export function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** نص CSV (مع BOM ليتعرّف Excel على العربية) */
export function toCsv(rows: (string | number)[][]): string {
  return '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
}

function download(filename: string, content: string, type = 'text/csv;charset=utf-8'): void {
  const blob = new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

const riyals = (h: number) => (h / 100).toFixed(2);

/** تصدير فواتير الفترة (الملغاة تظهر بحالتها) */
export function exportInvoicesCsv(invoices: Invoice[], label: string): void {
  const rows: (string | number)[][] = [
    ['رقم الفاتورة', 'التاريخ', 'الأصناف', 'الدفع', 'الصافي', 'الضريبة', 'الإجمالي', 'الحالة'],
    ...invoices.map((i) => [
      i.no,
      i.ts,
      i.lines.map((l) => `${l.nameAr || l.nameEn} ×${l.qty}`).join('؛ '),
      i.pay === 'cash' ? 'نقدي' : 'شبكة',
      riyals(i.net ?? i.total),
      riyals(i.vat ?? 0),
      riyals(i.total),
      i.voided ? 'ملغاة' : i.zatca === 'sent' ? 'مرسلة للهيئة' : 'غير مرسلة',
    ]),
  ];
  download(`invoices-${label}.csv`, toCsv(rows));
}

/** تصدير قائمة الأصناف الحالية (شاشة المنتجات) */
export function exportProductsCsv(products: Product[]): void {
  const rows: (string | number)[][] = [
    ['المعرف', 'الاسم (عربي)', 'الاسم (إنجليزي)', 'السعر', 'التكلفة', 'القسم', 'الباركود', 'المخزون', 'مفعّل'],
    ...products.map((p) => [
      p.id,
      p.nameAr,
      p.nameEn,
      riyals(p.price),
      riyals(p.cost),
      p.category,
      p.barcode,
      p.stock ?? 0,
      p.active ? 'نعم' : 'لا',
    ]),
  ];
  download('products.csv', toCsv(rows));
}

/** نص ملخص اليوم/الفترة القابل للمشاركة (واتساب/نسخ) */
export function daySummaryText(
  label: string,
  T: Totals,
  inv: Invoice[],
  lang: 'ar' | 'en',
): string {
  const en = lang === 'en';
  const top = rank(inv, 'qty')[0];
  const lines = [
    en ? `📊 Sales summary — ${label}` : `📊 ملخص المبيعات — ${label}`,
    en ? `Invoices: ${T.count}` : `عدد الفواتير: ${T.count}`,
    en ? `Sales: ${money(T.sales)}` : `المبيعات: ${money(T.sales)}`,
    en ? `Cash: ${money(T.cash)} · Card: ${money(T.card)}` : `نقدي: ${money(T.cash)} · شبكة: ${money(T.card)}`,
    en ? `Profit: ${money(T.profit)}` : `الصافي: ${money(T.profit)}`,
    top ? `${en ? 'Top item:' : 'الأعلى مبيعاً:'} ${top.nameAr || top.nameEn} ×${top.qty}` : '',
  ];
  return lines.filter(Boolean).join('\n');
}

/** فتح مشاركة واتساب بنص الملخص */
export function shareWhatsApp(text: string): void {
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}

/** نسخ نص إلى الحافظة مع إشعار */
export async function copyText(text: string, msg: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast(msg);
  } catch {
    toast(msg, true);
  }
}
