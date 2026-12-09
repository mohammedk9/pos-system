import { Preferences } from '@capacitor/preferences';
import { Expense, GoalsConfig, Invoice, Product, dayKey, expKey, invKey, invIndexKey, load, loadDayInvoices, migrateDayInvoices } from './store';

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
  return loadDayInvoices(day);
}

export async function loadExpenses(day = dayKey()): Promise<Expense[]> {
  return load<Expense[]>(expKey(day), []);
}

/** الفواتير الفعلية فقط (بلا الملغاة) — تُستخدم في كل التقارير */
export const activeInvoices = (invoices: Invoice[]): Invoice[] => invoices.filter((i) => !i.voided);

export function totals(raw: Invoice[], expenses: Expense[]): Totals {
  const invoices = activeInvoices(raw);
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
  /** متوسط سعر البيع (هللات) ومتوسط التكلفة (هللات) من لقطات الفواتير */
  avgPrice: number;
  avgCost: number;
  /** هامش الربح بالنسبة المئوية من الإيراد (0..100) */
  marginPct: number;
}

/** تجميع الأصناف حسب الكمية/الربح من قائمة فواتير */
export function rank(raw: Invoice[], key: 'qty' | 'profit' = 'qty'): RankRow[] {
  const invoices = activeInvoices(raw);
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
        avgPrice: 0,
        avgCost: 0,
        marginPct: 0,
      };
      row.qty += l.qty;
      row.revenue += l.qty * l.price;
      row.profit += l.qty * (l.price - (l.cost ?? 0));
      map.set(l.id, row);
    }
  }
  const arr = [...map.values()];
  for (const r of arr) {
    r.avgPrice = r.qty ? Math.round(r.revenue / r.qty) : 0;
    r.avgCost = r.qty ? Math.round((r.revenue - r.profit) / r.qty) : 0;
    r.marginPct = r.revenue ? Math.round((r.profit / r.revenue) * 100) : 0;
  }
  arr.sort((a, b) => (key === 'profit' ? b.profit - a.profit : b.qty - a.qty) || b.revenue - a.revenue);
  return arr;
}

/** مرشحو رفع السعر: مبيعات مرتفعة + ربح إجمالي مرتفع (طلب على السعر محتمل) */
export function priceUpCandidates(raw: Invoice[], limit = 6): RankRow[] {
  return rank(raw, 'qty')
    .filter((r) => r.qty >= 3 && r.profit > 0)
    .sort((a, b) => b.profit * b.qty - a.profit * a.qty)
    .slice(0, limit);
}

/** دوران المخزون: أصناف تُباع بسرعة نسبة إلى المتبقي (كمية مباعة ÷ (متبقي+مباعة)) */
export interface TurnoverRow {
  product: Product;
  soldQty: number;
  stockNow: number;
  ratio: number; // 0..1 — الأعلى يعني دوران أسرع
}
export function stockTurnover(products: Product[], raw: Invoice[]): TurnoverRow[] {
  const sold = new Map(rank(raw).map((r) => [r.id, r.qty]));
  return products
    .filter((p) => p.active)
    .map((p) => {
      const soldQty = sold.get(p.id) ?? 0;
      const stockNow = p.stock ?? 0;
      const denom = soldQty + stockNow;
      return { product: p, soldQty, stockNow, ratio: denom ? soldQty / denom : 0 };
    })
    .filter((r) => r.soldQty > 0)
    .sort((a, b) => b.ratio - a.ratio);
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

/** ملخّص المخزون + قوائم المنخفض/المنفد (الحد القابل للإعداد، الافتراضي LOW_STOCK) */
export function inventory(products: Product[], lowAt: number = LOW_STOCK): InventorySummary {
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
    else if (q <= lowAt) lowStock.push(p);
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

/** إزاحة تاريخية: YYYY-MM-DD قبل n يوم */
export function shiftDay(day: string, deltaDays: number): string {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + deltaDays);
  return dayKey(d);
}

/** تحميل فواتير ومصروفات نطاق تواريخ شامل (YYYY-MM-DD ← YYYY-MM-DD) */
export async function invoicesBetween(
  fromDay: string,
  toDay: string,
): Promise<{ invoices: Invoice[]; expenses: Expense[] }> {
  const invoices: Invoice[] = [];
  const expenses: Expense[] = [];
  if (!fromDay || !toDay || fromDay > toDay) return { invoices, expenses };
  let cursor = fromDay;
  let guard = 0;
  while (cursor <= toDay && guard++ < 366) {
    invoices.push(...(await loadInvoices(cursor)));
    expenses.push(...(await loadExpenses(cursor)));
    cursor = shiftDay(cursor, 1);
  }
  return { invoices, expenses };
}

/** عدد الأيام شامل الطرفين بين تاريخين بصيغة YYYY-MM-DD */
export function daysInclusive(fromDay: string, toDay: string): number {
  const a = new Date(`${fromDay}T12:00:00`).getTime();
  const b = new Date(`${toDay}T12:00:00`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.max(0, Math.round((b - a) / 864e5) + 1);
}

/** نطاق المقارنة السابق بنفس طول النطاق الحالي (لأزرار الفترة) */
export function previousRange(fromDay: string, toDay: string): { from: string; to: string } {
  const len = daysInclusive(fromDay, toDay);
  const prevTo = shiftDay(fromDay, -1);
  return { from: shiftDay(prevTo, -(len - 1)), to: prevTo };
}

/** تحميل فواتير نطاق أيام متتالية ينتهي بـ `endDay` (شامل) */
export async function invoicesRange(endDay: string, days: number): Promise<Invoice[]> {
  const out: Invoice[] = [];
  for (let i = 0; i < days; i++) out.push(...(await loadInvoices(shiftDay(endDay, -i))));
  return out;
}

/** كل أيام الفواتير المسجلة (من الفهارس الجديدة والمصفوفات القديمة) — مرتبة تنازلياً */
export async function invoiceDays(): Promise<string[]> {
  const { keys } = await Preferences.keys();
  const set = new Set<string>();
  for (const k of keys) {
    const m = k.match(/^invidx:(\d{4}-\d{2}-\d{2})$/);
    if (m) set.add(m[1]);
    else if (/^inv:\d{4}-\d{2}-\d{2}$/.test(k)) set.add(k.slice(4));
  }
  return [...set].sort().reverse();
}

/** مبيعات آخر 365 يوماً (المسجلة) — لحد تسجيل ضريبة القيمة المضافة */
export async function yearSales(): Promise<number> {
  const from = dayKey(new Date(Date.now() - 365 * 864e5));
  let s = 0;
  for (const day of await invoiceDays()) {
    if (day >= from) {
      s += activeInvoices(await loadInvoices(day)).reduce((a, i) => a + (i.net ?? i.total), 0);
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
export function hourly(raw: Invoice[]): Bucket[] {
  const invoices = activeInvoices(raw);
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
export function byWeekday(raw: Invoice[]): Bucket[] {
  const invoices = activeInvoices(raw);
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
    const m = k.match(/^(?:inv|exp|invidx):(\d{4}-\d{2})-\d{2}$/);
    if (m) set.add(m[1]);
  }
  return [...set].sort().reverse();
}

/** آخر ICV وهاش فاتورة مسجلة (لسلسلة ZATCA) — 0/placeholder عند البداية */
export async function lastChainHead(): Promise<{ icv: number; pih: string }> {
  let best: { icv: number; pih: string } = { icv: 0, pih: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=' };
  for (const day of await invoiceDays()) {
    const list = await loadInvoices(day);
    for (const inv of list) {
      if (inv.icv != null && inv.invoiceHash) {
        if (inv.icv > best.icv) best = { icv: inv.icv, pih: inv.invoiceHash };
      }
    }
  }
  return best;
}

/** تحميل فواتير ومصروفات شهر كامل */
export async function loadMonth(month: string): Promise<{ invoices: Invoice[]; expenses: Expense[] }> {
  const { keys } = await Preferences.keys();
  const pref = `${month}-`;
  const invoices: Invoice[] = [];
  const expenses: Expense[] = [];
  const days = new Set<string>();
  for (const k of keys) {
    if (k.startsWith(`invidx:${pref}`) || k.startsWith(`inv:${pref}`)) days.add(k.slice(k.indexOf(':') + 1));
  }
  for (const day of [...days].sort()) {
    await migrateDayInvoices(day);
    invoices.push(...(await loadInvoices(day)));
  }
  for (const k of keys) {
    if (k.startsWith(`exp:${pref}`)) expenses.push(...(await loadExpenses(k.slice(4))));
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
/** تقدّم هدف واحد */
export function goalProgress(actual: number, goal: number): { pct: number; reached: boolean; remaining: number } {
  if (!goal || goal <= 0) return { pct: 0, reached: false, remaining: 0 };
  const pct = Math.min(100, Math.round((actual / goal) * 100));
  return { pct, reached: actual >= goal, remaining: Math.max(0, goal - actual) };
}

/** بداية الأسبوع (الأحد) بصيغة YYYY-MM-DD */
export function weekStart(day: string): string {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() - d.getDay());
  return dayKey(d);
}

/** بداية الشهر بصيغة YYYY-MM-DD */
export function monthStart(day: string): string {
  return `${day.slice(0, 7)}-01`;
}

/** مبيعات الفترات الثلاث من مجموعة فواتير + الأهداف */
export function goalStats(
  invoices: Invoice[],
  day: string,
  goals: GoalsConfig,
): { daily: ReturnType<typeof goalProgress> & { actual: number; goal: number }; weekly: ReturnType<typeof goalProgress> & { actual: number; goal: number }; monthly: ReturnType<typeof goalProgress> & { actual: number; goal: number } } {
  const ws = weekStart(day);
  const ms = monthStart(day);
  const sum = (list: Invoice[]) => activeInvoices(list).reduce((s, i) => s + i.total, 0);
  const inWeek = invoices.filter((i) => dayKey(new Date(i.ts)) >= ws && dayKey(new Date(i.ts)) <= day);
  const inMonth = invoices.filter((i) => dayKey(new Date(i.ts)) >= ms && dayKey(new Date(i.ts)) <= day);
  const todayInv = invoices.filter((i) => dayKey(new Date(i.ts)) === day);
  const mk = (actual: number, goal: number) => ({ actual, goal, ...goalProgress(actual, goal) });
  return { daily: mk(sum(todayInv), goals.daily), weekly: mk(sum(inWeek), goals.weekly), monthly: mk(sum(inMonth), goals.monthly) };
}

export function dailyBreakdown(raw: Invoice[]): DayNet[] {
  const invoices = activeInvoices(raw);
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