import { Product, load, migrateProducts, save } from './store';

const PRODUCTS_KEY = 'products';

export async function loadProducts(): Promise<Product[]> {
  const stored = migrateProducts(await load<unknown>(PRODUCTS_KEY, null));
  // لا بيانات تجريبية — المتجر يبدأ فارغاً ويضيف أصنافه
  return stored;
}

export const persistProducts = (p: Product[]) => save(PRODUCTS_KEY, p);

export function upsertProduct(list: Product[], p: Product): Product[] {
  const i = list.findIndex((x) => x.id === p.id);
  if (i === -1) return [...list, p];
  const next = [...list];
  next[i] = p;
  return next;
}

export const removeProduct = (list: Product[], id: number) => list.filter((p) => p.id !== id);

/**
 * دمج منتجات مستوردة (CSV) مع القائمة الحالية دون حذف أي منتج:
 * المطابقة بالمعرف ثم الباركود ثم الاسمين، والجدد يأخذون معرفات
 * لا تصطدم بأي معرف موجود (حتى تبقى الفواتير القديمة مرتبطة بمنتجاتها).
 */
export function mergeImportedProducts(
  list: Product[],
  imported: Product[],
): { list: Product[]; added: number; updated: number } {
  const next = [...list];
  const nameKey = (p: Product) => `${p.nameAr.trim().toLowerCase()}|${p.nameEn.trim().toLowerCase()}`;
  let maxId = next.reduce((m, p) => Math.max(m, p.id || 0), 0);
  const freshId = (): number => {
    let id = Date.now();
    const used = new Set(next.map((x) => x.id));
    while (used.has(id)) id++;
    maxId = Math.max(maxId, id);
    return id;
  };
  let added = 0;
  let updated = 0;
  for (const inc of imported) {
    let i = inc.id > 0 ? next.findIndex((x) => x.id === inc.id) : -1;
    if (i === -1 && inc.barcode.trim()) i = next.findIndex((x) => x.barcode.trim() === inc.barcode.trim());
    if (i === -1) i = next.findIndex((x) => nameKey(x) === nameKey(inc));
    if (i >= 0) {
      next[i] = { ...inc, id: next[i].id };
      updated++;
    } else {
      const id = inc.id > 0 && !next.some((x) => x.id === inc.id) ? inc.id : freshId();
      next.push({ ...inc, id });
      added++;
    }
  }
  return { list: next, added, updated };
}

/** المنتجات الظاهرة في البيع فقط */
export const visibleProducts = (list: Product[]) => list.filter((p) => p.active);

/** بحث يطابق الاسمين والباركود */
export function searchProducts(list: Product[], q: string): Product[] {
  const s = q.trim().toLowerCase();
  if (!s) return list;
  return list.filter(
    (p) =>
      p.nameAr.toLowerCase().includes(s) ||
      p.nameEn.toLowerCase().includes(s) ||
      p.barcode.toLowerCase().includes(s),
  );
}

export const categories = (list: Product[]) =>
  [...new Set(list.map((p) => p.category.trim()).filter(Boolean))];

/** ترتيب الأصناف لشاشة المنتجات */
export type ProductSort = 'name' | 'price-asc' | 'price-desc' | 'stock' | 'margin';
export type ProductFilter = 'all' | 'active' | 'archived' | 'low';

export function sortProducts(list: Product[], sort: ProductSort, lang: 'ar' | 'en' = 'ar'): Product[] {
  const arr = [...list];
  const nm = (p: Product) => (lang === 'en' ? p.nameEn || p.nameAr : p.nameAr || p.nameEn).trim();
  const margin = (p: Product) => (p.price ? (p.price - p.cost) / p.price : 0);
  arr.sort((a, b) => {
    switch (sort) {
      case 'price-asc': return a.price - b.price;
      case 'price-desc': return b.price - a.price;
      case 'stock': return (a.stock ?? 0) - (b.stock ?? 0);
      case 'margin': return margin(b) - margin(a);
      default: return nm(a).localeCompare(nm(b), lang === 'en' ? 'en' : 'ar');
    }
  });
  return arr;
}

export function filterProducts(list: Product[], filter: ProductFilter, lowAt: number): Product[] {
  switch (filter) {
    case 'active': return list.filter((p) => p.active);
    case 'archived': return list.filter((p) => !p.active);
    case 'low': return list.filter((p) => p.active && (p.stock ?? 0) > 0 && (p.stock ?? 0) <= lowAt);
    default: return list;
  }
}

/** لون ثابت للقسم (نقطة ملوّنة في البطاقة) — بتجزئة بسيطة للاسم */
export function categoryColor(cat: string): string {
  const palette = ['#4f46e5', '#0ea5e9', '#16a34a', '#d97706', '#db2777', '#0891b2', '#7c3aed', '#65a30d'];
  let h = 0;
  for (let i = 0; i < cat.length; i++) h = (h * 31 + cat.charCodeAt(i)) >>> 0;
  return palette[h % palette.length];
}

/** هل الصنف متتبَّع المخزون؟ (كمية أكبر من صفر) */
export const isTracked = (p: Product | undefined | null): boolean => !!p && (p.stock ?? 0) > 0;

/** المتاح للبيع من صنف: الكمية الحالية إن كان متتبعاً، وإلا لا نهائي */
export const availableOf = (p: Product | undefined | null): number => (p && isTracked(p) ? (p.stock ?? 0) : Number.POSITIVE_INFINITY);

/**
 * التحقق من توفر السلة قبل الدفع.
 * يُرجع أسماء الأصناف الناقصة (المطلوب > المتاح) عند المنع.
 */
export function stockShortage(
  list: Product[],
  cart: Map<number, number>,
  cfg: { track: boolean; allowOversell: boolean },
): Product[] {
  if (!cfg.track || cfg.allowOversell) return [];
  const out: Product[] = [];
  for (const [id, qty] of cart) {
    const p = list.find((x) => x.id === id);
    if (p && isTracked(p) && qty > (p.stock ?? 0)) out.push(p);
  }
  return out;
}

/**
 * خصم كميات الفاتورة من المخزون (عند البيع) أو إعادتها (عند الإلغاء/التراجع).
 * الأصناف غير المتتبعة (stock = 0) لا تتغير. يعيد قائمة جديدة.
 */
export function applyStock(
  list: Product[],
  lines: { id: number; qty: number }[],
  delta: -1 | 1,
): Product[] {
  const byId = new Map(lines.map((l) => [l.id, l.qty]));
  return list.map((p) => {
    const q = byId.get(p.id);
    if (!q || !isTracked(p)) return p;
    return { ...p, stock: Math.max(0, (p.stock ?? 0) + delta * q) };
  });
}

export const deductStock = (list: Product[], lines: { id: number; qty: number }[]): Product[] => applyStock(list, lines, -1);
export const restoreStock = (list: Product[], lines: { id: number; qty: number }[]): Product[] => applyStock(list, lines, 1);

/** تكلفة الأصناف في السلة = COGS */
export const cartCost = (list: Product[], cart: Map<number, number>) =>
  [...cart].reduce((s, [id, q]) => s + q * (list.find((p) => p.id === id)?.cost ?? 0), 0);