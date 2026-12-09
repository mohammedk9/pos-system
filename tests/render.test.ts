import { describe, expect, it, vi, beforeEach } from 'vitest';
import { pairAmount, makePen, W, PAD, type Pen } from '../src/receipt/canvas';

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
  it('draws the riyal emblem to the left of the amount in RTL receipts', () => {
    const fills: Array<{ text: string; x: number }> = [];
    const draws: Array<{ x: number; w: number }> = [];
    const ctx = {
      font: '',
      fillStyle: '',
      textAlign: 'start',
      textBaseline: 'alphabetic',
      direction: 'rtl',
      fillText: (text: string, x: number) => fills.push({ text, x }),
      drawImage: (_img: unknown, x: number, _y: number, w: number) => draws.push({ x, w }),
      measureText: (t: string) => ({ width: t.length * 14 }),
    } as unknown as CanvasRenderingContext2D;
    const img = { width: 1124, height: 1256 } as HTMLImageElement;
    const pen: Pen = { ...makePen(ctx, true, 1), riyal: img };

    pairAmount(pen, 'لاتيه', '120.00', 26, true);

    expect(draws).toHaveLength(1);
    const emblem = draws[0];
    const amount = fills.find((f) => f.text === '120.00');
    expect(amount).toBeTruthy();
    // الشعار عند الهامش الأيسر والرقم يبدأ بعده — لا يمين الرقم ولا خارج الورقة
    expect(emblem.x).toBe(PAD);
    expect(amount!.x).toBeGreaterThanOrEqual(emblem.x + emblem.w);
    expect(amount!.x + 6 * 14).toBeLessThan(W - PAD);
  });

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
