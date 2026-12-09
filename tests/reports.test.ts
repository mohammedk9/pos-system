import { describe, expect, it } from 'vitest';
import { rank, totals, worst, idleProducts, goalProgress, weekStart } from '../src/reports';
import type { Expense, Invoice, Product } from '../src/store';

const line = (id: number, nameAr: string, qty: number, price: number, cost: number) => ({
  id,
  nameAr,
  nameEn: '',
  qty,
  price,
  cost,
});

const inv = (lines: ReturnType<typeof line>[], pay: 'cash' | 'card' = 'cash'): Invoice => {
  const sum = lines.reduce((s, l) => s + l.qty * l.price, 0);
  return {
    no: 'INV-000001',
    uuid: '11111111-1111-4111-8111-111111111111',
    ts: new Date().toISOString(),
    lines,
    pay,
    total: sum,
    net: sum,
    vat: 0,
    cost: lines.reduce((s, l) => s + l.qty * l.cost, 0),
    mode: 'none',
  };
};

describe('totals', () => {
  it('computes sales, cogs, gross and net profit', () => {
    const invoices = [inv([line(1, 'لاتيه', 2, 1600, 600)], 'cash'), inv([line(2, 'تشيز كيك', 1, 2200, 900)], 'card')];
    const expenses: Expense[] = [{ id: 1, ts: '', note: 'حليب', amount: 500 }];
    const T = totals(invoices, expenses);
    expect(T.count).toBe(2);
    expect(T.sales).toBe(5400);
    expect(T.cash).toBe(3200);
    expect(T.card).toBe(2200);
    expect(T.cogs).toBe(2100); // 2*600 + 900
    expect(T.gross).toBe(3300); // 5400 - 2100
    expect(T.expenses).toBe(500);
    expect(T.profit).toBe(2800);
    expect(T.avg).toBe(2700);
  });

  it('computes goal progress and week start', () => {
    expect(goalProgress(5000, 10000)).toEqual({ pct: 50, reached: false, remaining: 5000 });
    expect(goalProgress(12000, 10000).reached).toBe(true);
    expect(goalProgress(0, 0).pct).toBe(0);
    // 2026-11-29 is a Sunday → week starts the same day
    expect(weekStart('2026-11-29')).toBe('2026-11-29');
    expect(weekStart('2026-12-02')).toBe('2026-11-29');
  });

  it('handles an empty day', () => {
    const T = totals([], []);
    expect(T).toMatchObject({ count: 0, sales: 0, profit: 0, avg: 0 });
  });
});

describe('rank / worst / idle', () => {
  const invoices = [
    inv([line(1, 'لاتيه', 5, 1600, 600), line(2, 'V60', 1, 1800, 700)]),
    inv([line(1, 'لاتيه', 2, 1600, 600)]),
  ];

  it('ranks by quantity', () => {
    const r = rank(invoices, 'qty');
    expect(r[0]).toMatchObject({ id: 1, qty: 7, revenue: 11200, profit: 7000 });
    expect(r[1]).toMatchObject({ id: 2, qty: 1 });
  });

  it('ranks by profit', () => {
    const r = rank(invoices, 'profit');
    expect(r[0].id).toBe(1);
  });

  it('worst returns the least sold active items', () => {
    const w = worst(invoices, 5);
    expect(w).toHaveLength(2);
    expect(w[0].id).toBe(2);
  });

  it('idle lists active products with zero sales', () => {
    const products: Product[] = [
      { id: 1, nameAr: 'لاتيه', nameEn: 'Latte', price: 1600, cost: 600, category: '', barcode: '', active: true, stock: 0 },
      { id: 9, nameAr: 'ماتشا', nameEn: 'Matcha', price: 1700, cost: 800, category: '', barcode: '', active: true, stock: 0 },
      { id: 10, nameAr: 'مؤرشف', nameEn: '', price: 500, cost: 100, category: '', barcode: '', active: false, stock: 0 },
    ];
    const idle = idleProducts(products, invoices);
    expect(idle.map((p) => p.id)).toEqual([9]);
  });
});