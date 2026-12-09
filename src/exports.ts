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

/* ================= استيراد منتجات CSV ================= */

/** محلل CSV كامل: BOM + حقول مقتبسة + فواصل/اقتباسات داخل الحقول */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field); field = '';
      rows.push(row); row = [];
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const PRODUCT_HEADERS: Record<string, string> = {
  'المعرف': 'id', id: 'id',
  'الاسم (عربي)': 'nameAr', 'الاسم': 'nameAr', namear: 'nameAr',
  'الاسم (إنجليزي)': 'nameEn', nameen: 'nameEn',
  'السعر': 'price', price: 'price',
  'التكلفة': 'cost', cost: 'cost',
  'القسم': 'category', category: 'category',
  'الباركود': 'barcode', barcode: 'barcode',
  'المخزون': 'stock', stock: 'stock',
  'مفعّل': 'active', 'مفعل': 'active', active: 'active',
};

function riyalsToHalalas(v: string): number {
  const n = parseFloat(String(v ?? '').trim().replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

/** تحويل صفوف CSV إلى منتجات (المبالغ بالريال في الملف ← هللات داخلياً) */
export function csvRowsToProducts(rows: string[][]): Product[] {
  if (!rows.length) return [];
  const keys = rows[0].map((h) => {
    const t = String(h).trim();
    return PRODUCT_HEADERS[t] ?? PRODUCT_HEADERS[t.toLowerCase()] ?? '';
  });
  const hasHeader = keys.some(Boolean);
  const fixed = ['id', 'nameAr', 'nameEn', 'price', 'cost', 'category', 'barcode', 'stock', 'active'];
  const val = (r: string[], k: string): string =>
    (hasHeader ? (r[keys.indexOf(k)] ?? '') : (r[fixed.indexOf(k)] ?? ''));
  const out: Product[] = [];
  for (const r of hasHeader ? rows.slice(1) : rows) {
    const nameAr = String(val(r, 'nameAr')).trim();
    const nameEn = String(val(r, 'nameEn')).trim();
    const price = riyalsToHalalas(String(val(r, 'price')));
    if ((!nameAr && !nameEn) || price <= 0) continue;
    const idRaw = parseInt(String(val(r, 'id')).trim(), 10);
    const act = String(val(r, 'active')).trim().toLowerCase();
    out.push({
      id: Number.isFinite(idRaw) && idRaw > 0 ? idRaw : 0,
      nameAr: nameAr || nameEn,
      nameEn,
      price,
      cost: Math.max(0, riyalsToHalalas(String(val(r, 'cost')))),
      category: String(val(r, 'category')).trim(),
      barcode: String(val(r, 'barcode')).trim(),
      stock: Math.max(0, parseInt(String(val(r, 'stock')).trim().replace(',', '.'), 10) || 0),
      active: !['لا', 'no', 'false', '0'].includes(act),
    });
  }
  return out;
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
