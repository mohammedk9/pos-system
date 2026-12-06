import { describe, expect, it } from 'vitest';
import { deductStock, restoreStock, stockShortage, sortProducts, filterProducts, isTracked } from '../src/products';
import { totals } from '../src/reports';
import type { Invoice, Product } from '../src/store';

const p = (stock: number): Product => ({
  id: 1,
  nameAr: 'لاتيه',
  nameEn: 'Latte',
  price: 1600,
  cost: 600,
  category: 'قهوة',
  barcode: '111',
  active: true,
  stock,
});

describe('stock', () => {
  it('deducts and restores only tracked items', () => {
    const list = [p(10), { ...p(0), id: 2 }];
    const after = deductStock(list, [
      { id: 1, qty: 3 },
      { id: 2, qty: 5 },
    ]);
    expect(after[0].stock).toBe(7);
    expect(after[1].stock).toBe(0); // غير متتبع لا يتغير
    expect(restoreStock(after, [{ id: 1, qty: 3 }])[0].stock).toBe(10);
  });

  it('reports shortage only when tracked and oversell off', () => {
    const list = [p(2)];
    expect(stockShortage(list, new Map([[1, 3]]), { track: true, allowOversell: false })).toHaveLength(1);
    expect(stockShortage(list, new Map([[1, 3]]), { track: true, allowOversell: true })).toHaveLength(0);
    expect(stockShortage(list, new Map([[1, 3]]), { track: false, allowOversell: false })).toHaveLength(0);
    expect(stockShortage(list, new Map([[1, 2]]), { track: true, allowOversell: false })).toHaveLength(0);
  });

  it('voided invoices leave totals', () => {
    const inv = (voided: boolean): Invoice => ({
      no: 'INV-1',
      uuid: 'u1',
      ts: new Date().toISOString(),
      lines: [{ id: 1, nameAr: 'x', nameEn: '', qty: 1, price: 1000, cost: 400 }],
      pay: 'cash',
      total: 1000,
      net: 1000,
      vat: 0,
      cost: 400,
      mode: 'none',
      voided,
    });
    expect(totals([inv(false)], []).sales).toBe(1000);
    expect(totals([inv(true)], []).sales).toBe(0);
    expect(totals([inv(true)], []).count).toBe(0);
  });

  it('sorts and filters products', () => {
    const list: Product[] = [
      { ...p(3), id: 1, price: 2000, nameAr: 'ب' },
      { ...p(9), id: 2, price: 1000, nameAr: 'أ' },
      { ...p(0), id: 3, price: 1500, nameAr: 'ت', active: false },
    ];
    expect(sortProducts(list, 'price-asc').map((x) => x.id)).toEqual([2, 3, 1]);
    expect(sortProducts(list, 'stock').map((x) => x.id)).toEqual([3, 1, 2]);
    expect(filterProducts(list, 'low', 5).map((x) => x.id)).toEqual([1]);
    expect(filterProducts(list, 'archived', 5).map((x) => x.id)).toEqual([3]);
    expect(isTracked(p(1))).toBe(true);
    expect(isTracked(p(0))).toBe(false);
  });
});
