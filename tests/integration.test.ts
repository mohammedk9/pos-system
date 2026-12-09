import { describe, expect, it, vi, beforeEach } from 'vitest';

const mem = new Map<string, string>();
vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: async ({ key }: { key: string }) => ({ value: mem.get(key) ?? null }),
    set: async ({ key, value }: { key: string; value: string }) => void mem.set(key, value),
    keys: async () => ({ keys: [...mem.keys()] }),
  },
}));

import type { IntegrationConfig, Invoice } from '../src/store';

const disabled: IntegrationConfig = {
  enabled: false, url: '', anonKey: '', email: '', password: '', pollSeconds: 7, createOnInvoice: false, receiveOrders: true, autoPrint: false, printCashierCopy: true,
};
const enabledIncomplete: IntegrationConfig = {
  enabled: true, url: 'https://x.supabase.co', anonKey: 'k', email: '', password: '', pollSeconds: 7, createOnInvoice: false, receiveOrders: true, autoPrint: false, printCashierCopy: true,
};

beforeEach(() => mem.clear());

describe('waiting-app integration', () => {
  it('is not ready when disabled', async () => {
    const { integrationReady } = await import('../src/integrations/orders');
    expect(integrationReady(disabled)).toBe(false);
    expect(integrationReady(enabledIncomplete)).toBe(false);
  });

  it('returns no orders and does not connect when disabled', async () => {
    const { listOrders } = await import('../src/integrations/orders');
    await expect(listOrders(disabled)).resolves.toEqual([]);
  });

  it('detects orders newer than the last seen timestamp', async () => {
    const { ordersAfter } = await import('../src/integrations/orders');
    const mk = (createdAt: string) => ({
      key: `external:${createdAt}`, source: 'external' as const, invoiceNumber: '',
      id: createdAt, number: createdAt, customerName: '', phone: '', itemName: '', quantity: 1,
      items: [], deliveryType: 'delivery' as const, address: '', notes: '', status: 'preparing' as const,
      createdAt, updatedAt: createdAt,
    });
    const list = [mk('2026-11-29T10:00:00Z'), mk('2026-11-29T11:00:00Z')];
    expect(ordersAfter(list, '2026-11-29T10:30:00Z')).toHaveLength(1);
    expect(ordersAfter(list, '')).toHaveLength(2);
    expect(ordersAfter(list, '2026-11-29T12:00:00Z')).toHaveLength(0);
  });

  it('merges cashier invoices with menu orders under unique keys', async () => {
    const { mergeOrderSources, orderKeyOf } = await import('../src/integrations/orders');
    const ext = {
      key: orderKeyOf('external', '3'), source: 'external' as const, invoiceNumber: '',
      id: 'e1', number: '3', customerName: 'عميل', phone: '0500000000', itemName: 'لاتيه', quantity: 1,
      items: [], deliveryType: 'pickup' as const, address: '', notes: '', status: 'preparing' as const,
      createdAt: '2026-12-09T10:00:00Z', updatedAt: '2026-12-09T10:00:00Z',
    };
    const int = {
      key: orderKeyOf('internal', '3', 'INV-20261209-000003'), source: 'internal' as const,
      invoiceNumber: 'INV-20261209-000003',
      id: '', number: '3', customerName: 'كاشير', phone: '', itemName: 'فاتورة', quantity: 1,
      items: [], deliveryType: 'pickup' as const, address: '', notes: '', status: 'preparing' as const,
      createdAt: '2026-12-09T19:24:59Z', updatedAt: '2026-12-09T19:24:59Z',
    };
    const merged = mergeOrderSources([ext], [int, int]);
    expect(merged).toHaveLength(2);
    expect(merged[0].source).toBe('internal'); // الأحدث أولاً — نفس صف صورتك في Supabase
    expect(merged[0].number).toBe('3');
    expect(merged[0].key).toBe('internal:INV-20261209-000003');
    expect(new Set(merged.map((o) => o.key)).size).toBe(2);
  });

  it('tracks staff acceptance per order number', async () => {
    const { isAccepted } = await import('../src/integrations/orders');
    expect(isAccepted([], 'A1')).toBe(false);
    expect(isAccepted(['A1'], 'A1')).toBe(true);
    expect(isAccepted(['A1'], 'A2')).toBe(false);
  });

  it('extracts the short serial and business date from a full invoice number', async () => {
    const { invoiceSerial, invoiceBusinessDate } = await import('../src/counter');
    expect(invoiceSerial('INV-20261209-000009')).toBe('9');
    expect(invoiceSerial('INV-20261209-000010')).toBe('10');
    expect(invoiceBusinessDate('INV-20261209-000009', '2026-12-10T00:00:00Z')).toBe('2026-12-09');
    expect(invoiceBusinessDate('INV-1', '2026-12-09T10:00:00')).toBe('2026-12-09');
  });

  it('queues an internal invoice order with the full hidden number (disabled)', async () => {
    const { createOrderForInvoice } = await import('../src/integrations/orders');
    const inv: Invoice = {
      no: 'INV-20261209-000009', uuid: 'u-9', ts: '2026-12-09T10:00:00',
      lines: [{ id: 1, nameAr: 'قهوة', nameEn: 'Coffee', qty: 2, price: 1000, cost: 0 }],
      pay: 'cash', total: 2000, net: 2000, vat: 0, cost: 0, mode: 'none',
    };
    await createOrderForInvoice(disabled, inv);
    expect(inv.supabaseNumber).toBe('INV-20261209-000009');
    const ops = JSON.parse(mem.get('orders:outbox')!) as Array<Record<string, unknown>>;
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({
      kind: 'internal-create', number: '9',
      invoiceNumber: 'INV-20261209-000009', businessDate: '2026-12-09', status: 'preparing',
    });
  });

  it('queues status change offline without sending (disabled)', async () => {
    const { setStatus } = await import('../src/integrations/orders');
    await setStatus(disabled, '123456', 'ready');
    const outbox = mem.get('orders:outbox');
    expect(outbox).toBeTruthy();
    const ops = JSON.parse(outbox!) as unknown[];
    expect(ops).toHaveLength(1);
    // flush معطّل لا يرسل ولا يحذف
    const { flush } = await import('../src/integrations/orders');
    await flush(disabled);
    expect((JSON.parse(mem.get('orders:outbox')!) as unknown[])).toHaveLength(1);
  });
});