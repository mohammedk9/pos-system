import { describe, expect, it } from 'vitest';
import { csvCell, toCsv, daySummaryText, parseCsv, csvRowsToProducts } from '../src/exports';
import { mergeImportedProducts } from '../src/products';
import { totals } from '../src/reports';
import type { Invoice } from '../src/store';

describe('exports', () => {
  it('escapes csv cells', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('x"y')).toBe('"x""y"');
    expect(csvCell('plain')).toBe('plain');
  });

  it('builds csv with BOM', () => {
    const csv = toCsv([['a', 'ب'], [1, 2]]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('a,ب');
  });

  it('builds a shareable day summary with the top item', () => {
    const inv: Invoice = {
      no: 'INV-1',
      uuid: 'u1',
      ts: new Date().toISOString(),
      lines: [{ id: 1, nameAr: 'لاتيه', nameEn: 'Latte', qty: 3, price: 1600, cost: 600 }],
      pay: 'cash',
      total: 4800,
      net: 4800,
      vat: 0,
      cost: 1800,
      mode: 'none',
    };
    const txt = daySummaryText('2026-11-29', totals([inv], []), [inv], 'ar');
    expect(txt).toContain('لاتيه');
    expect(txt).toContain('×3');
  });

  it('parses quoted CSV with BOM and header names', () => {
    const text = '\uFEFFالمعرف,الاسم (عربي),الاسم (إنجليزي),السعر,التكلفة,القسم,الباركود,المخزون,مفعّل\r\n5,"لاتيه, دبل",Latte,16.50,6.00,"قهوة",123,10,نعم';
    const products = csvRowsToProducts(parseCsv(text));
    expect(products).toHaveLength(1);
    expect(products[0]).toMatchObject({ id: 5, nameAr: 'لاتيه, دبل', nameEn: 'Latte', price: 1650, cost: 600, stock: 10, active: true });
  });

  it('merges CSV products without deleting or colliding ids', () => {
    const current = [
      { id: 5, nameAr: 'لاتيه', nameEn: 'Latte', price: 1500, cost: 500, category: '', barcode: '', active: true, stock: 3 },
      { id: 9, nameAr: 'شاي', nameEn: 'Tea', price: 800, cost: 200, category: '', barcode: '', active: true, stock: 0 },
    ];
    const merged = mergeImportedProducts(current, [
      { id: 5, nameAr: 'لاتيه', nameEn: 'Latte', price: 1650, cost: 600, category: 'قهوة', barcode: '', active: true, stock: 10 },
      { id: 0, nameAr: 'موكا', nameEn: 'Mocha', price: 1800, cost: 700, category: '', barcode: '', active: true, stock: 0 },
    ]);
    expect(merged.added).toBe(1);
    expect(merged.updated).toBe(1);
    expect(merged.list).toHaveLength(3);
    expect(merged.list.find((p) => p.id === 5)?.price).toBe(1650);
    expect(merged.list.find((p) => p.nameAr === 'شاي')).toBeTruthy();
    expect(new Set(merged.list.map((p) => p.id)).size).toBe(3);
  });
});
