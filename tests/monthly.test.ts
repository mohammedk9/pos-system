import { describe, expect, it, vi, beforeEach } from 'vitest';

const mem = new Map<string, string>();
vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: async ({ key }: { key: string }) => ({ value: mem.get(key) ?? null }),
    set: async ({ key, value }: { key: string; value: string }) => void mem.set(key, value),
    keys: async () => ({ keys: [...mem.keys()] }),
  },
}));

import type { Invoice } from '../src/store';

const inv = (ts: string, total: number, net: number, cost: number): Invoice => ({
  no: 'X', uuid: 'u', ts, lines: [], total, net, vat: 0, cost, mode: 'none', pay: 'cash',
});

beforeEach(() => mem.clear());

describe('monthly accounting', () => {
  it('lists months with data (desc) and loads a month', async () => {
    mem.set('inv:2026-06-15', JSON.stringify([inv('2026-06-15T10:00:00', 1000, 900, 400)]));
    mem.set('inv:2026-11-01', JSON.stringify([inv('2026-11-01T10:00:00', 2000, 1800, 800)]));
    mem.set('inv:2026-11-02', JSON.stringify([inv('2026-11-02T12:00:00', 500, 450, 200)]));
    mem.set('exp:2026-11-02', JSON.stringify([{ id: 1, ts: '2026-11-02T12:00:00', note: 'x', amount: 300 }]));

    const { listMonths, loadMonth, dailyBreakdown } = await import('../src/reports');
    const months = await listMonths();
    expect(months[0]).toBe('2026-11');
    expect(months).toContain('2026-06');

    const r = await loadMonth('2026-11');
    expect(r.invoices).toHaveLength(2);
    expect(r.expenses).toHaveLength(1);

    const daily = dailyBreakdown(r.invoices);
    expect(daily).toHaveLength(2);
    expect(daily[0].dayNum).toBe(1);
    expect(daily[0].net).toBe(1800);
    expect(daily[1].dayNum).toBe(2);
    expect(daily[1].net).toBe(450);
  });
});