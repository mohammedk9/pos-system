import { Product, pName, Lang } from './store';

export type Cart = Map<number, number>; // معرّف الصنف -> الكمية

export const cartQty = (c: Cart) => [...c.values()].reduce((a, b) => a + b, 0);

export const cartSum = (c: Cart, products: Product[]) =>
  [...c].reduce((s, [id, q]) => s + q * (products.find((p) => p.id === id)?.price ?? 0), 0);

export function addToCart(c: Cart, id: number): Cart {
  const next = new Map(c);
  next.set(id, (next.get(id) ?? 0) + 1);
  return next;
}

export function decFromCart(c: Cart, id: number): Cart {
  const next = new Map(c);
  const q = (next.get(id) ?? 1) - 1;
  if (q > 0) next.set(id, q);
  else next.delete(id);
  return next;
}

/** الأصناف المطلوبة مع أسمائها وقيمتها — تُستخدم للعرض والفاتورة. */
export function cartRows(c: Cart, products: Product[], lang: Lang) {
  return [...c]
    .map(([id, qty]) => {
      const p = products.find((x) => x.id === id);
      if (!p) return null; // صنف حُذف أو مؤرشف: نتجاهله
      return { id, qty, name: pName(p, lang), price: p.price, cost: p.cost, total: qty * p.price };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);
}