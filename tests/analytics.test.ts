import { describe, expect, it } from 'vitest';
import { byWeekday, hourly, periodDelta } from '../src/reports';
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

  it('byWeekday returns 7 buckets', () => {
    const d = byWeekday([inv('2026-11-29T10:00:00', 100)]);
    expect(d).toHaveLength(7);
    expect(d.reduce((s, b) => s + b.count, 0)).toBe(1);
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