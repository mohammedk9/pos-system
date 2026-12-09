import { describe, expect, it } from 'vitest';
import { byWeekday, hourly, periodDelta, daysInclusive, previousRange } from '../src/reports';
import { hBarChart } from '../src/ui/kit';
import { money, setCurrency } from '../src/store';
import type { Invoice } from '../src/store';

const inv = (ts: string, total: number): Invoice => ({
  no: 'X',
  uuid: 'u',
  ts,
  lines: [],
  total,
  net: total,
  vat: 0,
  cost: 0,
  mode: 'none',
  pay: 'cash',
});

describe('analytics', () => {
  it('hourly buckets sales by local hour', () => {
    const data = [inv('2026-11-29T09:15:00', 1000), inv('2026-11-29T09:45:00', 500), inv('2026-11-29T14:00:00', 2000)];
    const h = hourly(data);
    expect(h).toHaveLength(24);
    const at9 = h.find((b) => b.key === 9)!;
    expect(at9.count).toBe(2);
    expect(at9.sales).toBe(1500);
  });

  it('hourly sales at 19:00 render as riyals, never raw halalas', () => {
    setCurrency('ar');
    // 120 ريالاً = 12000 هللة دخلت الساعة 19:00
    const h = hourly([inv('2026-11-29T19:05:00', 12000)]);
    const at19 = h.find((b) => b.key === 19)!;
    expect(at19.sales).toBe(12000);
    expect(money(at19.sales)).toBe('120.00 ر.س');
    const chart = hBarChart(h.map((b) => ({ label: `${String(b.key).padStart(2, '0')}`, value: b.sales, display: money(b.sales) })));
    expect(chart).toContain('120.00 ر.س');
    expect(chart).not.toContain('>12000<');
  });

  it('byWeekday returns 7 buckets', () => {
    const d = byWeekday([inv('2026-11-29T10:00:00', 100)]);
    expect(d).toHaveLength(7);
    expect(d.reduce((s, b) => s + b.count, 0)).toBe(1);
  });

  it('computes inclusive day ranges and the previous comparison range', () => {
    expect(daysInclusive('2026-11-29', '2026-11-29')).toBe(1);
    expect(daysInclusive('2026-11-29', '2026-12-05')).toBe(7);
    expect(previousRange('2026-11-29', '2026-11-29')).toEqual({ from: '2026-11-28', to: '2026-11-28' });
    expect(previousRange('2026-12-01', '2026-12-07')).toEqual({ from: '2026-11-24', to: '2026-11-30' });
  });

  it('periodDelta computes percentage change safely', () => {
    const cur = { sales: 1200, count: 12, avg: 100 } as never;
    const prev = { sales: 1000, count: 10, avg: 100 } as never;
    const d = periodDelta(cur, prev);
    expect(d.sales).toBe(20);
    expect(d.count).toBe(20);
    expect(d.avg).toBe(0);
  });
});