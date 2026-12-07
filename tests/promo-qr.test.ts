import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, mergeSettings } from '../src/store';
import { ar } from '../src/i18n/ar';
import { en } from '../src/i18n/en';

vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: async () => ({ value: null }),
    set: async () => undefined,
    remove: async () => undefined,
    keys: async () => ({ keys: [] }),
  },
}));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => false },
  registerPlugin: () => ({ print: async () => undefined }),
}));

describe('promo QR config (receipt marketing barcode)', () => {
  it('defaults to off with empty link/caption (existing receipts unchanged)', () => {
    expect(DEFAULT_SETTINGS.receipt.showPromoQR).toBe(false);
    expect(DEFAULT_SETTINGS.receipt.promoQrUrl).toBe('');
    expect(DEFAULT_SETTINGS.receipt.promoQrText).toBe('');
  });

  it('mergeSettings fills promo fields for older saved configs', () => {
    const s = mergeSettings({ receipt: { showQR: true } });
    expect(s.receipt.showQR).toBe(true); // القيم المحفوظة لا تُمسّ
    expect(s.receipt.showPromoQR).toBe(false);
    expect(s.receipt.promoQrUrl).toBe('');
    expect(s.receipt.promoQrText).toBe('');
  });

  it('mergeSettings preserves a saved promo link/caption', () => {
    const s = mergeSettings({
      receipt: { showPromoQR: true, promoQrUrl: 'https://example.com/app', promoQrText: 'حمّل تطبيقنا' },
    });
    expect(s.receipt.showPromoQR).toBe(true);
    expect(s.receipt.promoQrUrl).toBe('https://example.com/app');
    expect(s.receipt.promoQrText).toBe('حمّل تطبيقنا');
  });

  it('has ar/en labels and receipt caption', () => {
    for (const k of ['set.showPromoQR', 'set.promoQrUrl', 'set.promoQrText', 'help.showPromoQR', 'help.promoQr', 'inv.promoQr'] as const) {
      expect(ar[k].trim().length, k).toBeGreaterThan(0);
      expect(en[k].trim().length, k).toBeGreaterThan(0);
    }
    expect(ar['inv.promoQr']).toContain('امسح');
  });

  it('receipt panel exposes toggle + link fields when enabled', async () => {
    document.body.innerHTML = '<div id="install-bar"></div><nav id="tabs"></nav><main id="app"></main><div id="toast"></div>';
    const { state } = await import('../src/state');
    const { receiptPanel } = await import('../src/views/receipt-panel');
    state.settings.receipt = {
      ...state.settings.receipt,
      showPromoQR: true,
      promoQrUrl: 'https://example.com/app',
      promoQrText: 'حمّل تطبيقنا',
    };
    const html = receiptPanel(state);
    expect(html).toContain('id="r-showpromoqr"');
    expect(html).toContain('checked');
    expect(html).toContain('id="r-promoQrUrl"');
    expect(html).toContain('https://example.com/app');
    expect(html).toContain('id="r-promoQrText"');
    expect(html).toContain('حمّل تطبيقنا');
  });
});
