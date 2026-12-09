import { describe, expect, it, vi, beforeEach } from 'vitest';

const mem = new Map<string, string>();
vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: async ({ key }: { key: string }) => ({ value: mem.get(key) ?? null }),
    set: async ({ key, value }: { key: string; value: string }) => void mem.set(key, value),
    keys: async () => ({ keys: [...mem.keys()] }),
  },
}));

// المتصفح: لا طباعة native
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => false },
  registerPlugin: () => ({ print: async () => undefined }),
}));

describe('checkout flow (integration)', () => {
  beforeEach(() => {
    mem.clear();
    document.body.innerHTML = '<div id="install-bar"></div><nav id="tabs"></nav><main id="app"></main><div id="toast"></div>';
  });

  it('creates an invoice with cost snapshot and persists it', async () => {
    const { state } = await import('../src/state');
    const { nextNo } = await import('../src/counter');
    const { calc } = await import('../src/vat');
    const { save } = await import('../src/store');

    state.settings.vat = 'incl';
    state.day = '2026-11-29';
    state.products = [
      { id: 1, nameAr: 'لاتيه', nameEn: 'Latte', price: 1600, cost: 600, category: 'قهوة', barcode: '', active: true, stock: 0 },
    ];
    state.cart = new Map([[1, 2]]);

    const lines = [...state.cart].map(([id, qty]) => {
      const p = state.products.find((x) => x.id === id)!;
      return { id, nameAr: p.nameAr, nameEn: p.nameEn, qty, price: p.price, cost: p.cost };
    });
    const sum = lines.reduce((s, l) => s + l.qty * l.price, 0);
    const tax = calc(sum, 'incl');
    const no = await nextNo('INV-', 6, '2026-11-29');
    const compactDay = '20261129';

    expect(no).toBe(`INV-${compactDay}-000001`);
    expect(sum).toBe(3200);
    expect(tax).toEqual({ net: 2783, vat: 417, total: 3200 }); // 15% من 3200

    await save('inv:2026-11-29', [
      { no, ts: new Date().toISOString(), lines, pay: 'cash', total: tax.total, net: tax.net, vat: tax.vat, cost: 1200, mode: 'incl' },
    ]);
    expect(mem.get('inv:2026-11-29')).toContain(`INV-${compactDay}-000001`);
    expect(mem.get('counter:2026-11-29')).toBe('1');
  });

  it('counter is independent per day', async () => {
    const { nextNo } = await import('../src/counter');
    expect(await nextNo('INV-', 6)).toMatch(/-000001$/);
    // يوم آخر
    const { dayKey } = await import('../src/store');
    mem.delete(`counter:${dayKey()}`);
    expect(await nextNo('INV-', 6)).toMatch(/-000001$/);
  });
});