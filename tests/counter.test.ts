import { describe, expect, it, vi, beforeEach } from 'vitest';

// مخزون ذاكرة بديل لـ @capacitor/preferences (لا يعمل في Node)
const mem = new Map<string, string>();
vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: async ({ key }: { key: string }) => ({ value: mem.get(key) ?? null }),
    set: async ({ key, value }: { key: string; value: string }) => void mem.set(key, value),
    keys: async () => ({ keys: [...mem.keys()] }),
  },
}));

import { dayKey } from '../src/store';
import { nextNo, resetCounter, isNewDay, formatNo } from '../src/counter';

describe('daily invoice counter', () => {
  beforeEach(() => mem.clear());

  it('starts at 1 with prefix, date and zero padding', async () => {
    const day = dayKey();
    const compact = day.replace(/-/g, '');
    expect(await nextNo('INV-', 6)).toBe(`INV-${compact}-000001`);
    expect(await nextNo('INV-', 6)).toBe(`INV-${compact}-000002`);
  });

  it('uses a per-day key so each day restarts at 1', async () => {
    await nextNo('INV-', 6);
    await nextNo('INV-', 6);
    // يوم مختلف
    const yesterday = dayKey(new Date(Date.now() - 864e5));
    const saved = mem.get(`counter:${yesterday}`);
    expect(saved).toBeUndefined();
    expect(mem.get(`counter:${dayKey()}`)).toBe('2');
  });

  it('gives a different number for the same sequence on another day (global uniqueness)', async () => {
    const a = await nextNo('INV-', 6, '2026-11-29');
    const b = await nextNo('INV-', 6, '2026-11-30');
    expect(a).toBe('INV-20261129-000001');
    expect(b).toBe('INV-20261130-000001');
    expect(a).not.toBe(b); // ترقيم عارٍ من التاريخ كان يعطي نفس الرقم
  });

  it('resetCounter sets today back to 0', async () => {
    await nextNo('INV-', 4);
    await resetCounter();
    expect(await nextNo('INV-', 4)).toBe(`INV-${dayKey().replace(/-/g, '')}-0001`);
  });

  it('isNewDay detects a date change', () => {
    expect(isNewDay('2000-01-01')).toBe(true);
    expect(isNewDay(dayKey())).toBe(false);
  });

  it('honours custom digit count', async () => {
    expect(formatNo('Y1-', 3, 1, '2026-01-05')).toBe('Y1-20260105-001');
  });
});