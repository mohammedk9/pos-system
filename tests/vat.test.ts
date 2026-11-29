import { describe, expect, it } from 'vitest';
import { calc } from '../src/vat';

describe('calc (VAT)', () => {
  it('no tax: total = net = sum', () => {
    expect(calc(10000, 'none')).toEqual({ net: 10000, vat: 0, total: 10000 });
  });

  it('incl: extracts 15% from gross', () => {
    // 11500 incl → net 10000, vat 1500
    expect(calc(11500, 'incl')).toEqual({ net: 10000, vat: 1500, total: 11500 });
  });

  it('add: adds 15% on top', () => {
    expect(calc(10000, 'add')).toEqual({ net: 10000, vat: 1500, total: 11500 });
  });

  it('rounding is at invoice level', () => {
    // 100 halalas incl → vat = round(1500/115) = 13
    const r = calc(100, 'incl');
    expect(r.vat).toBe(13);
    expect(r.net).toBe(87);
    expect(r.total).toBe(100);
  });
});