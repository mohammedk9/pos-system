import { describe, expect, it } from 'vitest';
import { csvCell, toCsv, daySummaryText } from '../src/exports';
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
});
