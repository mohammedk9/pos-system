import { describe, expect, it, vi, beforeEach } from 'vitest';

const mem = new Map<string, string>();
vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: async ({ key }: { key: string }) => ({ value: mem.get(key) ?? null }),
    set: async ({ key, value }: { key: string; value: string }) => void mem.set(key, value),
    remove: async ({ key }: { key: string }) => void mem.delete(key),
    keys: async () => ({ keys: [...mem.keys()] }),
  },
}));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => false },
  registerPlugin: () => ({ print: async () => undefined }),
}));

beforeEach(() => {
  mem.clear();
  document.body.innerHTML = '<div id="install-bar"></div><nav id="tabs"></nav><main id="app"></main><div id="toast"></div>';
});

describe('render fingerprint', () => {
  it('skips DOM replacement when output is unchanged (polling does not steal focus)', async () => {
    const { state } = await import('../src/state');
    const { render, forceRender } = await import('../src/render');
    state.tab = 'sell';
    state.products = [
      { id: 1, nameAr: 'لاتيه', nameEn: 'Latte', price: 1600, cost: 600, category: '', barcode: '', active: true, stock: 5 },
    ];
    render(state);
    const firstNode = document.getElementById('app')!.firstElementChild;
    const input = document.getElementById('q') as HTMLInputElement | null;
    input?.focus();
    if (input) input.value = 'lat';
    render(state); // نفس المخرجات — يجب ألا يستبدل DOM
    expect(document.getElementById('app')!.firstElementChild).toBe(firstNode);
    expect(document.activeElement?.id).toBe('q');
    expect((document.getElementById('q') as HTMLInputElement | null)?.value).toBe('lat');

    forceRender(state); // قسراً — يُستبدل
    expect(document.getElementById('app')!.firstElementChild).not.toBe(firstNode);
  });

  it('preserves scroll position across a real re-render', async () => {
    const { state } = await import('../src/state');
    const { render } = await import('../src/render');
    state.tab = 'sell';
    render(state);
    const app = document.getElementById('app')!;
    app.scrollTop = 40;
    state.query = 'x';
    render(state);
    expect(app.scrollTop).toBe(40);
  });
});
