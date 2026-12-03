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

/* ============ المخزون ============ */

/** حدّ التنبيه للمخزون المنخفض */
export const LOW_STOCK = 5;

export interface InventorySummary {
  products: number; // عدد الأصناف المفعّلة
  units: number; // إجمالي القطع في المخزون
  costValue: number; // قيمة المخزون بسعر التكلفة
  retailValue: number; // القيمة بسعر البيع
  lowStock: Product[]; // كمية > 0 و<= الحد
  outStock: Product[]; // كمية = 0 (نفدت)
}

/** ملخّص المخزون + قوائم المنخفض/المنفد */
export function inventory(products: Product[]): InventorySummary {
  const active = products.filter((p) => p.active);
  let units = 0;
  let costValue = 0;
  let retailValue = 0;
  const lowStock: Product[] = [];
  const outStock: Product[] = [];
  for (const p of active) {
    const q = Math.max(0, p.stock ?? 0);
    units += q;
    costValue += q * (p.cost ?? 0);
    retailValue += q * (p.price ?? 0);
    if (q === 0) outStock.push(p);
    else if (q <= LOW_STOCK) lowStock.push(p);
  }
  lowStock.sort((a, b) => (a.stock ?? 0) - (b.stock ?? 0));
  return { products: active.length, units, costValue, retailValue, lowStock, outStock };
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

/* ============ تحليلات أعمق (المرحلة 2) ============ */

export interface Bucket {
  key: number; // الساعة 0..23 أو اليوم 0..6
  count: number;
  sales: number;
}

/** توزيع المبيعات على ساعات اليوم (0..23) من حقل ts في الفاتورة */
export function hourly(invoices: Invoice[]): Bucket[] {
  const out: Bucket[] = Array.from({ length: 24 }, (_, h) => ({ key: h, count: 0, sales: 0 }));
  for (const inv of invoices) {
    const h = new Date(inv.ts).getHours();
    if (h >= 0 && h < 24) {
      out[h].count += 1;
      out[h].sales += inv.total;
    }
  }
  return out;
}

/** توزيع المبيعات على أيام الأسبوع (0=الأحد .. 6=السبت) */
export function byWeekday(invoices: Invoice[]): Bucket[] {
  const out: Bucket[] = Array.from({ length: 7 }, (_, d) => ({ key: d, count: 0, sales: 0 }));
  for (const inv of invoices) {
    const d = new Date(inv.ts).getDay();
    if (d >= 0 && d < 7) {
      out[d].count += 1;
      out[d].sales += inv.total;
    }
  }
  return out;
}

/** فرق النسب بين فترتين (الحالية مقابل السابقة) */
export function periodDelta(cur: Totals, prev: Totals): { sales: number; count: number; avg: number } {
  const pct = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : 0);
  return {
    sales: pct(cur.sales, prev.sales),
    count: pct(cur.count, prev.count),
    avg: pct(cur.avg, prev.avg),
  };
}

/* ============ تحليلات شهرية (المحاسبة) ============ */

/** قائمة الأشهر التي بها بيانات (YYYY-MM) — الأحدث أولاً */
export async function listMonths(): Promise<string[]> {
  const { keys } = await Preferences.keys();
  const set = new Set<string>();
  for (const k of keys) {
    const m = k.match(/^(?:inv|exp):(\d{4}-\d{2})-\d{2}$/);
    if (m) set.add(m[1]);
  }
  return [...set].sort().reverse();
}

/** تحميل فواتير ومصروفات شهر كامل */
export async function loadMonth(month: string): Promise<{ invoices: Invoice[]; expenses: Expense[] }> {
  const { keys } = await Preferences.keys();
  const pref = `${month}-`;
  const invoices: Invoice[] = [];
  const expenses: Expense[] = [];
  for (const k of keys) {
    if (k.startsWith(`inv:${pref}`)) invoices.push(...(await loadInvoices(k.slice(4))));
    else if (k.startsWith(`exp:${pref}`)) expenses.push(...(await loadExpenses(k.slice(4))));
  }
  return { invoices, expenses };
}

export interface DayNet {
  day: string; // YYYY-MM-DD
  dayNum: number;
  count: number;
  sales: number;
  net: number;
  cogs: number;
}

/** تفصيل صافي كل يوم (يوم واحد لكل تاريخ فيه فواتير) */
export function dailyBreakdown(invoices: Invoice[]): DayNet[] {
  const map = new Map<string, DayNet>();
  for (const inv of invoices) {
    const day = dayKey(new Date(inv.ts));
    const row = map.get(day) ?? { day, dayNum: Number(day.slice(8, 10)), count: 0, sales: 0, net: 0, cogs: 0 };
    row.count += 1;
    row.sales += inv.total;
    row.net += inv.net ?? inv.total;
    row.cogs += inv.cost ?? 0;
    map.set(day, row);
  }
  return [...map.values()].sort((a, b) => a.dayNum - b.dayNum);
}