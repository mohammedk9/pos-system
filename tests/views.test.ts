import { describe, expect, it, vi, beforeAll } from 'vitest';

// تخزين بديل
const mem = new Map<string, string>();
vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: async ({ key }: { key: string }) => ({ value: mem.get(key) ?? null }),
    set: async ({ key, value }: { key: string; value: string }) => void mem.set(key, value),
    keys: async () => ({ keys: [...mem.keys()] }),
  },
}));

//打个桩: canvas غير مدعوم في jsdom
beforeAll(() => {
  const ctxStub = {
    fillRect() {},
    strokeRect() {},
    drawImage() {},
    fillText() {},
    measureText: () => ({ width: 10 }),
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    canvas: { width: 576, height: 100 },
  };
  HTMLCanvasElement.prototype.getContext = (() => ctxStub) as never;
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: { ready: Promise.resolve(), load: async () => [] },
  });
});

describe('views render (smoke)', () => {
  it('renders every tab without throwing', async () => {
    const { state } = await import('../src/state');
    const { render } = await import('../src/render');
    const { loadProducts } = await import('../src/products');

    document.body.innerHTML = '<div id="install-bar"></div><nav id="tabs"></nav><main id="app"></main><div id="toast"></div>';
    // لا بيانات تجريبية في المتجر — نضيف صنفاً صريحاً للاختبار
    state.products = [
      { id: 1, nameAr: 'لاتيه', nameEn: 'Latte', price: 1600, cost: 600, category: 'قهوة', barcode: '', active: true, stock: 0 },
    ];
    state.day = '2026-11-29';
    state.invoices = [
      {
        no: 'INV-000001',
        uuid: '11111111-1111-4111-8111-111111111111',
        ts: new Date().toISOString(),
        lines: [{ id: 1, nameAr: 'لاتيه', nameEn: 'Latte', qty: 2, price: 1600, cost: 600 }],
        pay: 'cash',
        total: 3200,
        net: 3200,
        vat: 0,
        cost: 1200,
        mode: 'none',
      },
    ];
    state.expenses = [];
    state.cart = new Map([[1, 2]]);

    for (const tab of ['sell', 'products', 'acct', 'ai', 'settings'] as const) {
      state.tab = tab;
      expect(() => render(state)).not.toThrow();
      expect(document.getElementById('app')!.innerHTML.length).toBeGreaterThan(50);
      expect(document.querySelectorAll('#tabs button')).toHaveLength(5);
    }
  });

  it('shows whether ZATCA sending is on or off in settings', async () => {
    const { state } = await import('../src/state');
    const { render } = await import('../src/render');
    state.settings.lang = 'ar';
    state.settings.zatca.env = 'off';
    state.tab = 'settings';
    render(state);
    const html = document.getElementById('app')!.innerHTML;
    expect(html).toContain('الإرسال إلى الهيئة');
    expect(html).toContain('متوقف');
    expect(html).toContain('data-zprobe');
    expect(html).toContain('data-zqr');
    state.settings.zatca.env = 'production';
    render(state);
    expect(document.getElementById('app')!.innerHTML).toContain('مفعّل');
    state.settings.zatca.env = 'off';
  });

  it('switches direction to ltr for English', async () => {
    const { state } = await import('../src/state');
    const { render } = await import('../src/render');
    state.settings.lang = 'en';
    state.tab = 'sell';
    render(state);
    expect(document.documentElement.dir).toBe('ltr');
    expect(document.documentElement.lang).toBe('en');
    state.settings.lang = 'ar';
    render(state);
    expect(document.documentElement.dir).toBe('rtl');
  });

  it('hides dismissed setup bar and keeps orders in a fixed scroll area', async () => {
    const { state } = await import('../src/state');
    const { render } = await import('../src/render');
    const { dismissSetupBar, setupBar } = await import('../src/guide');
    const { viewOrders } = await import('../src/views/orders');
    const { viewIncoming } = await import('../src/views/incoming');

    state.tab = 'sell';
    state.setupBarDismissed = false;
    expect(setupBar(state)).toContain('data-setup-dismiss');
    await dismissSetupBar();
    expect(state.setupBarDismissed).toBe(true);
    expect(mem.get('guide:setup-dismissed')).toBe('true');
    render(state);
    expect(document.getElementById('app')!.innerHTML).not.toContain('data-setup-dismiss');
    state.setupBarDismissed = false;

    const order = {
      key: 'external:873597', source: 'external' as const, invoiceNumber: '',
      id: 'o1', number: '873597', customerName: 'عميل', phone: '0500000000',
      itemName: 'لاتيه', quantity: 1, items: [{ name: 'لاتيه', quantity: 1, unitPrice: 1600 }],
      totalHalalas: 1600, payMethod: 'cash' as const, cashierName: '',
      deliveryType: 'pickup' as const, lat: null, lng: null, mapsUrl: '',
      address: '', notes: '', status: 'preparing' as const,
      createdAt: '2026-12-09T10:00:00Z', updatedAt: '2026-12-09T10:00:00Z',
    };
    state.settings.integration.enabled = true;
    state.orders = [order];
    expect(viewOrders(state)).toContain('class="orders-scroll" id="orders-scroll"');
    expect(viewIncoming(state)).toContain('class="orders-scroll" id="orders-scroll"');
    state.settings.integration.enabled = false;
    state.orders = [];
  });

  it('shows the customer pickup place and location in incoming orders', async () => {
    const { state } = await import('../src/state');
    const { deliveryCard, deliveryLabel } = await import('../src/views/incoming');
    const { viewIncoming } = await import('../src/views/incoming');
    const mk = (over: Record<string, unknown>) => ({
      key: 'external:900001', source: 'external' as const, invoiceNumber: '',
      id: 'x', number: '900001', customerName: 'عميل', phone: '0500000000',
      itemName: '', quantity: 1, items: [{ name: 'لاتيه', quantity: 1, unitPrice: 1600 }],
      totalHalalas: 1600, payMethod: 'cash' as const, cashierName: '',
      lat: null, lng: null, mapsUrl: '', address: '', notes: '',
      status: 'preparing' as const, createdAt: '2026-12-09T10:00:00Z', updatedAt: '2026-12-09T10:00:00Z',
      ...over,
    });
    const delivery = mk({ deliveryType: 'delivery' as const, address: 'حي النرجس، شارع الأمير سلطان', lat: 24.7, lng: 46.6 });
    expect(deliveryLabel(delivery as never, 'ar')).toBe('توصيل');
    expect(deliveryCard(delivery as never, 'ar')).toContain('حي النرجس');
    expect(deliveryCard(delivery as never, 'ar')).toContain('24.700000');
    const pickup = mk({ deliveryType: 'pickup' as const });
    expect(deliveryLabel(pickup as never, 'ar')).toBe('استلام من المحل');
    expect(deliveryCard(pickup as never, 'ar')).toContain('سيستلم من داخل المحل');
    const car = mk({
      deliveryType: 'car_pickup' as const, lat: 24.7136, lng: 46.6753,
      notes: 'الاستلام من السيارة: كامري بيضاء بجانب المدخل',
    });
    expect(deliveryLabel(car as never, 'ar')).toBe('استلام من السيارة 🚗');
    expect(deliveryCard(car as never, 'ar')).toContain('كامري بيضاء');
    expect(deliveryCard(car as never, 'ar')).toContain('ينتظر في سيارته');

    state.settings.integration.enabled = true;
    state.orders = [car as never];
    const html = viewIncoming(state);
    expect(html).toContain('استلام من السيارة');
    expect(html).toContain('كامري بيضاء');
    expect(html).toContain('24.713600');
    state.settings.integration.enabled = false;
    state.orders = [];
  });

  it('search filters products by both names', async () => {
    const { searchProducts } = await import('../src/products');
    const list = [
      { id: 1, nameAr: 'لاتيه', nameEn: 'Latte', price: 100, cost: 50, category: '', barcode: '', active: true, stock: 0 },
      { id: 2, nameAr: 'شاي', nameEn: 'Tea', price: 100, cost: 50, category: '', barcode: '123', active: true, stock: 0 },
    ];
    expect(searchProducts(list, 'latt').map((p) => p.id)).toEqual([1]);
    expect(searchProducts(list, 'لاتيه').map((p) => p.id)).toEqual([1]);
    expect(searchProducts(list, '123').map((p) => p.id)).toEqual([2]);
    expect(searchProducts(list, '')).toHaveLength(2);
  });
});