import { Preferences } from '@capacitor/preferences';
import { Expense, Invoice, Product, dayKey, expKey, invKey, load } from './store';

export interface Totals {
  count: number;
  sales: number; // إجمالي المبيعات (شامل الضريبة إن وُجدت)
  cash: number;
  card: number;
  net: number; // قبل الضريبة
  vat: number;
  cogs: number; // تكلفة البضاعة
  gross: number; // الربح الإجمالي = net - cogs
  expenses: number;
  profit: number; // الصافي = gross - expenses
  avg: number;
}

export async function loadInvoices(day = dayKey()): Promise<Invoice[]> {
  return load<Invoice[]>(invKey(day), []);
}

export async function loadExpenses(day = dayKey()): Promise<Expense[]> {
  return load<Expense[]>(expKey(day), []);
}

export function totals(invoices: Invoice[], expenses: Expense[]): Totals {
  const sum = (k: 'cash' | 'card') => invoices.filter((i) => i.pay === k).reduce((s, i) => s + i.total, 0);
  const sales = invoices.reduce((s, i) => s + i.total, 0);
  const net = invoices.reduce((s, i) => s + (i.net ?? i.total), 0);
  const vat = invoices.reduce((s, i) => s + (i.vat ?? 0), 0);
  const cogs = invoices.reduce((s, i) => s + (i.cost ?? 0), 0);
  const exp = expenses.reduce((s, e) => s + e.amount, 0);
  const gross = net - cogs;
  return {
    count: invoices.length,
    sales,
    cash: sum('cash'),
    card: sum('card'),
    net,
    vat,
    cogs,
    gross,
    expenses: exp,
    profit: gross - exp,
    avg: invoices.length ? Math.round(sales / invoices.length) : 0,
  };
}

export interface RankRow {
  id: number;
  nameAr: string;
  nameEn: string;
  qty: number;
  revenue: number; // بعد الضريبة
  profit: number; // (price - cost) * qty
}

/** تجميع الأصناف حسب الكمية/الربح من قائمة فواتير */
export function rank(invoices: Invoice[], key: 'qty' | 'profit' = 'qty'): RankRow[] {
  const map = new Map<number, RankRow>();
  for (const inv of invoices) {
    for (const l of inv.lines) {
      const row = map.get(l.id) ?? {
        id: l.id,
        nameAr: l.nameAr ?? '',
        nameEn: l.nameEn ?? '',
        qty: 0,
        revenue: 0,
        profit: 0,
      };
      row.qty += l.qty;
      row.revenue += l.qty * l.price;
      row.profit += l.qty * (l.price - (l.cost ?? 0));
      map.set(l.id, row);
    }
  }
  const arr = [...map.values()];
  arr.sort((a, b) => (key === 'profit' ? b.profit - a.profit : b.qty - a.qty) || b.revenue - a.revenue);
  return arr;
}

/** 
 * الأقل مبيعاً: الأصناف التي بِيعت في الفترة لكن كميتها هي الأدنى.
 * (الأصناف غير المباعة إطلاقاً تُستبعد لأنها بلا نشاط في الفترة)
 */
export function worst(invoices: Invoice[], limit = 5): RankRow[] {
  const active = new Set(invoices.flatMap((i) => i.lines.map((l) => l.id)));
  const all = rank(invoices, 'qty').filter((r) => active.has(r.id));
  return all.slice(-limit).reverse();
}

/** 
 * الأصناف راكدة: ظاهرة في القائمة لكنها لم تُبع في الفترة.
 * تُحسب في main.ts بمقارنة rank() مع قائمة المنتجات.
 */
export function idleProducts(products: Product[], invoices: Invoice[]): Product[] {
  const sold = new Set(rank(invoices).map((r) => r.id));
  return products.filter((p) => p.active && !sold.has(p.id));
}

/** فواتير آخر n يوماً */
export async function recentInvoices(days: number): Promise<Invoice[]> {
  const out: Invoice[] = [];
  const keys: string[] = [];
  for (let i = 0; i < days; i++) keys.push(dayKey(new Date(Date.now() - i * 864e5)));
  for (const k of keys) out.push(...(await loadInvoices(k)));
  return out;
}

/** مبيعات آخر 365 يوماً (المسجلة) — لحد تسجيل ضريبة القيمة المضافة */
export async function yearSales(): Promise<number> {
  const { keys } = await Preferences.keys();
  const from = dayKey(new Date(Date.now() - 365 * 864e5));
  let s = 0;
  for (const k of keys) {
    if (k.startsWith('inv:') && k.slice(4) >= from) {
      s += (await loadInvoices(k.slice(4))).reduce((a, i) => a + (i.net ?? i.total), 0);
    }
  }
  return s;
}