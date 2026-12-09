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

import type { Invoice } from '../src/store';
import { DEFAULT_SETTINGS } from '../src/store';

const inv = (uuid: string, ts: string, total = 1000): Invoice => ({
  no: 'INV-1',
  uuid,
  ts,
  lines: [{ id: 1, nameAr: 'لاتيه', nameEn: 'Latte', qty: 1, price: total, cost: 400 }],
  total,
  net: total,
  vat: 0,
  cost: 400,
  mode: 'none',
  pay: 'cash',
});

beforeEach(() => mem.clear());

describe('encrypted secrets store', () => {
  it('round-trips secrets without storing them in cfg', async () => {
    const { saveSettings, loadSettings, stripSecrets } = await import('../src/store');
    const s = { ...DEFAULT_SETTINGS, ai: { ...DEFAULT_SETTINGS.ai, key: 'sk-or-secret-123' } };
    s.zatca = { ...DEFAULT_SETTINGS.zatca, env: 'sandbox', csid: 'CSID-TOKEN', privateKey: 'PRIVATE-KEY', otp: '123456', csidSecret: 'ZSECRET' };
    s.integration = { ...DEFAULT_SETTINGS.integration, password: 'supa-pass' };
    await saveSettings(s);

    const cfgRaw = mem.get('cfg') ?? '';
    expect(cfgRaw).not.toContain('sk-or-secret-123');
    expect(cfgRaw).not.toContain('CSID-TOKEN');
    expect(cfgRaw).not.toContain('PRIVATE-KEY');
    expect(cfgRaw).not.toContain('supa-pass');
    expect(mem.get('secrets:v1:data') ?? '').not.toContain('sk-or-secret-123');

    const loaded = await loadSettings();
    expect(loaded.ai.key).toBe('sk-or-secret-123');
    expect(loaded.zatca.csid).toBe('CSID-TOKEN');
    expect(loaded.zatca.privateKey).toBe('PRIVATE-KEY');
    expect(loaded.zatca.otp).toBe('123456');
    expect(loaded.integration.password).toBe('supa-pass');

    const clean = stripSecrets(loaded);
    expect(clean.ai.key).toBe('');
    expect(clean.zatca.csid).toBe('');
    expect(clean.integration.password).toBe('');
  });

  it('ignores unknown backup keys and never wipes products with an empty list', async () => {
    document.body.innerHTML = '<div id="toast"></div>';
    mem.set('products', JSON.stringify([{ id: 7, nameAr: 'لاتيه', nameEn: 'Latte', price: 1600, cost: 600, category: '', barcode: '', active: true, stock: 0 }]));
    const { doImport } = await import('../src/files');
    const bad = new File([JSON.stringify({ products: [], 'evil:key': 1, 'secrets:v1:data': 'x' })], 'b.json', { type: 'application/json' });
    await doImport(bad);
    expect(mem.get('products')).toContain('لاتيه');
    expect(mem.has('evil:key')).toBe(false);
  });

  it('migrates legacy plaintext secrets from cfg into the encrypted store', async () => {
    const legacy = {
      ...DEFAULT_SETTINGS,
      ai: { ...DEFAULT_SETTINGS.ai, key: 'legacy-key' },
    };
    mem.set('cfg', JSON.stringify(legacy));
    const { loadSettings } = await import('../src/store');
    const loaded = await loadSettings();
    expect(loaded.ai.key).toBe('legacy-key');
    const cfgRaw = mem.get('cfg') ?? '';
    expect(cfgRaw).not.toContain('legacy-key');
    expect(mem.get('secrets:v1:data') ?? '').not.toContain('legacy-key');
  });
});

describe('per-invoice storage', () => {
  it('saves one invoice without rewriting the whole day', async () => {
    const { saveInvoice, loadDayInvoices } = await import('../src/store');
    await saveInvoice(inv('u-1', '2026-11-29T10:00:00'));
    await saveInvoice(inv('u-2', '2026-11-29T11:00:00'));
    expect(mem.has('invd:u-1')).toBe(true);
    expect(mem.has('invd:u-2')).toBe(true);
    expect(mem.get('invidx:2026-11-29')).toContain('u-1');
    const day = await loadDayInvoices('2026-11-29');
    expect(day.map((i) => i.uuid)).toEqual(['u-1', 'u-2']);
  });

  it('migrates legacy day arrays on first read and removes them', async () => {
    mem.set('inv:2026-11-01', JSON.stringify([inv('old-1', '2026-11-01T09:00:00')]));
    const { loadDayInvoices } = await import('../src/store');
    const day = await loadDayInvoices('2026-11-01');
    expect(day).toHaveLength(1);
    expect(day[0].uuid).toBe('old-1');
    expect(mem.has('inv:2026-11-01')).toBe(false);
    expect(mem.has('invd:old-1')).toBe(true);
    // قراءة ثانية ثابتة (idempotent)
    const again = await loadDayInvoices('2026-11-01');
    expect(again).toHaveLength(1);
  });

  it('deleteInvoice removes doc and index entry', async () => {
    const { saveInvoice, deleteInvoice, loadDayInvoices } = await import('../src/store');
    const one = inv('gone', '2026-11-29T10:00:00');
    await saveInvoice(one);
    await deleteInvoice(one);
    expect(mem.has('invd:gone')).toBe(false);
    expect(await loadDayInvoices('2026-11-29')).toHaveLength(0);
  });

  it('reports reads both legacy arrays and new index', async () => {
    mem.set('inv:2026-06-15', JSON.stringify([inv('m6', '2026-06-15T10:00:00', 500)]));
    const { saveInvoice } = await import('../src/store');
    await saveInvoice(inv('m11', '2026-11-02T12:00:00', 900));
    mem.set('exp:2026-11-02', JSON.stringify([{ id: 1, ts: '2026-11-02T12:00:00', note: 'x', amount: 300 }]));
    const { listMonths, loadMonth } = await import('../src/reports');
    const months = await listMonths();
    expect(months[0]).toBe('2026-11');
    expect(months).toContain('2026-06');
    const r = await loadMonth('2026-11');
    expect(r.invoices).toHaveLength(1);
    expect(r.expenses).toHaveLength(1);
  });
});
