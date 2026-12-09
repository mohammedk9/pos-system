import { counterKey, dayKey, load, save, today } from './store';

/** رقم اليوم بلا شرطات: 2026-11-29 → 20261129 */
const compact = (day: string): string => day.replace(/-/g, '');

/** يبني رقم فاتورة من رقم التسلسل — يُستخدم للعرض والمعاينة أيضاً. */
export function formatNo(prefix: string, digits: number, n: number, day: string): string {
  return `${prefix}${compact(day)}-${String(n).padStart(Math.max(1, digits), '0')}`;
}

/**
 * رقم فاتورة اليوم التالي — يبدأ من 1 في كل يوم جديد.
 *
 * يحتوي على التاريخ (INV-20261129-000001) لأن الهيئة تطلب أن يكون رقم
 * الفاتورة فريداً لكل منشأة؛ ترقيم عارٍ من التاريخ يعيد نفس الرقم غداً.
 */
export async function nextNo(prefix: string, digits: number, day = today()): Promise<string> {
  const n = (await load<number>(counterKey(day), 0)) + 1;
  await save(counterKey(day), n); // الحفظ قبل الطباعة دائماً
  return formatNo(prefix, digits, n, day);
}

/** الرقم التسلسلي القصير في نهاية رقم فاتورة الكاشير (بلا أصفار بادئة) */
export function invoiceSerial(no: string): string {
  const m = no.trim().match(/(\d+)\s*$/);
  if (!m) return '';
  const n = parseInt(m[1], 10);
  return Number.isFinite(n) ? String(n) : m[1].replace(/^0+(?=\d)/, '');
}

/** تاريخ الفاتورة المستخرج من رقمها الكامل بصيغة YYYY-MM-DD، أو يوم الفاتورة عند غيابه */
export function invoiceBusinessDate(no: string, ts?: string): string {
  const m = no.trim().match(/-(\d{4})(\d{2})(\d{2})-\d+\s*$/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const d = ts ? new Date(ts) : new Date();
  return Number.isFinite(d.getTime()) ? dayKey(d) : today();
}

/** هل تغيّر اليوم منذ آخر فحص؟ (يُستخدم لإعادة التحميل عند منتصف الليل) */
export function isNewDay(lastDay: string): boolean {
  return lastDay !== today();
}

export const currentDay = () => dayKey();

export async function peekCounter(): Promise<number> {
  return load<number>(counterKey(), 0);
}

export async function resetCounter(): Promise<void> {
  await save(counterKey(), 0);
}