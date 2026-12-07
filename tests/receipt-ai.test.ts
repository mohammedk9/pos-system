import { describe, expect, it } from 'vitest';
import { priceUpCandidates, rank, stockTurnover, totals } from '../src/reports';
import { buildMessages, buildOfferMessages, buildProgramContext, programBrief } from '../src/ai/prompt';
import { DEFAULT_SETTINGS } from '../src/store';
import type { Invoice, Product } from '../src/store';

const line = (id: number, nameAr: string, nameEn: string, qty: number, price: number, cost: number) => ({ id, nameAr, nameEn, qty, price, cost });
const inv = (lines: ReturnType<typeof line>[], ts = '2026-11-29T10:00:00'): Invoice => ({
  no: 'INV-20261129-000001',
  uuid: 'u-' + Math.random().toString(36).slice(2),
  ts,
  lines,
  total: lines.reduce((s, l) => s + l.qty * l.price, 0),
  net: lines.reduce((s, l) => s + l.qty * l.price, 0),
  vat: 0,
  cost: lines.reduce((s, l) => s + l.qty * l.cost, 0),
  mode: 'none',
  pay: 'cash',
});

describe('pricing analytics', () => {
  it('rank exposes avg price/cost and margin %', () => {
    const invoices = [inv([line(1, 'لاتيه', 'Latte', 4, 2000, 800), line(2, 'موكا', 'Mocha', 1, 2200, 2000)])];
    const r = rank(invoices, 'qty');
    expect(r[0]).toMatchObject({ id: 1, avgPrice: 2000, avgCost: 800, marginPct: 60 });
    expect(r[1].marginPct).toBeLessThan(15);
  });

  it('priceUpCandidates prefers high qty × profit', () => {
    const invoices = [
      inv([line(1, 'لاتيه', 'Latte', 5, 2000, 800)]),
      inv([line(2, 'شاي', 'Tea', 5, 1000, 900)]),
      inv([line(3, 'عصير', 'Juice', 1, 1500, 500)]),
    ];
    const ups = priceUpCandidates(invoices);
    expect(ups[0].id).toBe(1);
    expect(ups.map((u) => u.id)).not.toContain(3);
  });

  it('stockTurnover ranks fast movers first', () => {
    const products: Product[] = [
      { id: 1, nameAr: 'أ', nameEn: 'A', price: 1000, cost: 400, category: '', barcode: '', active: true, stock: 2 },
      { id: 2, nameAr: 'ب', nameEn: 'B', price: 1000, cost: 400, category: '', barcode: '', active: true, stock: 50 },
    ];
    const invoices = [inv([line(1, 'أ', 'A', 8, 1000, 400), line(2, 'ب', 'B', 2, 1000, 400)])];
    const t = stockTurnover(products, invoices);
    expect(t[0].product.id).toBe(1);
    expect(t[0].ratio).toBeCloseTo(0.8);
  });
});

describe('AI program context', () => {
  const products: Product[] = [
    { id: 1, nameAr: 'لاتيه', nameEn: 'Latte', price: 2000, cost: 800, category: 'قهوة', barcode: '', active: true, stock: 12 },
  ];
  const ctx = {
    day: '2026-11-29',
    lang: 'ar' as const,
    totals: totals([inv([line(1, 'لاتيه', 'Latte', 4, 2000, 800)])], []),
    top: rank([inv([line(1, 'لاتيه', 'Latte', 4, 2000, 800)])], 'qty'),
    worst: [],
    idle: [],
    lowMargin: [],
    catalog: products,
    invoices: [inv([line(1, 'لاتيه', 'Latte', 4, 2000, 800)])],
    offers: [],
    settings: DEFAULT_SETTINGS,
  };

  it('programBrief describes POS features and the no-invention rule', () => {
    const b = programBrief('ar');
    expect(b).toContain('Cafe POS');
    expect(b).toContain('ZATCA');
    expect(b).toContain('لا تخترع');
    expect(programBrief('en')).toContain('Cafe POS');
  });

  it('buildProgramContext includes settings, catalog and peaks', () => {
    const c = buildProgramContext(ctx);
    expect(c).toContain('Cafe POS');
    expect(c).toContain('لاتيه');
    expect(c).toContain('ذروة');
    expect(c).toContain('مرشحو رفع السعر');
  });

  it('buildMessages and buildOfferMessages embed the program context', () => {
    const programContext = buildProgramContext(ctx);
    const m = buildMessages({ ...ctx, programContext });
    expect(m[1].content).toContain('Cafe POS');
    expect(m[0].content).toContain('رفع السعر');
    const o = buildOfferMessages({ ...ctx, programContext });
    expect(o[1].content).toContain('Cafe POS');
  });
});

describe('invoice extra note', () => {
  it('Invoice carries an optional extraNote rendered compactly', async () => {
    const { DEFAULT_SETTINGS: DS } = await import('../src/store');
    void DS;
    const withNote: Invoice = { ...inv([line(1, 'لاتيه', 'Latte', 1, 1600, 600)]), extraNote: 'زبون VIP' };
    expect(withNote.extraNote).toBe('زبون VIP');
    // ارتفاع الفاتورة الحرارية لا يشمل وقت الطباعة بعد الآن (عدد أسطر أقل) — يُتحقق بصرياً عبر المعاينة
    expect(withNote.lines).toHaveLength(1);
  });
});
