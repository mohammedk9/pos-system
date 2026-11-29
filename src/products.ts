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

/** تكلفة الأصناف في السلة = COGS */
export const cartCost = (list: Product[], cart: Map<number, number>) =>
  [...cart].reduce((s, [id, q]) => s + q * (list.find((p) => p.id === id)?.cost ?? 0), 0);