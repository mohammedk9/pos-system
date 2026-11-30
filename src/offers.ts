// محرّك العروض: حساب أفضل عرض مؤهّل وتطبيقه — دوال نقية بلا آثار جانبية.
import type { Offer } from './store';

/** خط الأداة المساعد: أسماء الأصناف والكمية والسعر */
export interface OfferLine {
  id: number;
  qty: number;
  price: number;
}

export interface OfferResult {
  offer: Offer;
  discount: number; // بالهللات
  name: string; // حسب اللغة
}

const toMin = (hhmm?: string): number | null => {
  if (!hhmm) return null;
  const m = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
};

/** هل العرض ضمن الأيام/النافذة الزمنية المسموحة؟ */
export function withinSchedule(o: Offer, now: Date): boolean {
  if (o.days && o.days.length && !o.days.includes(now.getDay())) return false;
  const from = toMin(o.from);
  const to = toMin(o.to);
  if (from == null && to == null) return true;
  const cur = now.getHours() * 60 + now.getMinutes();
  // نافذة قد تعبر منتصف الليل (from > to)
  if (from != null && to != null && from > to) return cur >= from || cur <= to;
  if (from != null && cur < from) return false;
  if (to != null && cur > to) return false;
  return true;
}

/** الأصناف الخاضعة للعرض (كل الأصناف إذا كان النطاق فارغاً) */
function inScope(o: Offer, id: number): boolean {
  return !o.productIds || o.productIds.length === 0 || o.productIds.includes(id);
}

/** حساب قيمة الخصم (بالهللات) لعرض واحد على مجموعة أسطر */
export function discountOf(o: Offer, lines: OfferLine[]): number {
  const eligible = lines.filter((l) => inScope(o, l.id));
  const eligibleSum = eligible.reduce((s, l) => s + l.qty * l.price, 0);

  switch (o.type) {
    case 'percent':
    case 'happyHour':
      return Math.round((eligibleSum * o.value) / 100);
    case 'fixed':
      return Math.min(o.value, eligibleSum);
    case 'bundle': {
      // وجود صنف من النطاق + صنف الحزمة bargue → الحزمة مجاناً
      const hasAnchor = eligible.length > 0;
      const bundleLine = lines.find((l) => l.id === o.bundleId);
      if (!hasAnchor || !bundleLine) return 0;
      const bundleSum = bundleLine.qty * bundleLine.price;
      // إن وُجد سعر حزمة محدد (value) نخصمه بدل السعر الكامل
      return Math.max(0, bundleSum - (o.value || 0));
    }
    default:
      return 0;
  }
}

/** أفضل عرض مؤهّل (الأعلى خصماً) مع مراعاة الجدولة والتفعيل */
export function bestOffer(
  offers: Offer[],
  lines: OfferLine[],
  now: Date = new Date(),
  lang: 'ar' | 'en' = 'ar',
): OfferResult | null {
  let best: OfferResult | null = null;
  for (const o of offers) {
    if (!o.active) continue;
    if (!withinSchedule(o, now)) continue;
    const discount = discountOf(o, lines);
    if (discount <= 0) continue;
    if (!best || discount > best.discount) {
      best = { offer: o, discount, name: lang === 'en' ? o.nameEn || o.nameAr : o.nameAr || o.nameEn };
    }
  }
  return best;
}

/** حساب الخصم مباشرة من سلة (Map) — يُستخدم عند الدفع */
export function bestOfferForCart(
  offers: Offer[],
  cart: Map<number, number>,
  priceOf: (id: number) => number,
  now: Date = new Date(),
  lang: 'ar' | 'en' = 'ar',
): OfferResult | null {
  const lines: OfferLine[] = [...cart].map(([id, qty]) => ({ id, qty, price: priceOf(id) }));
  return bestOffer(offers, lines, now, lang);
}