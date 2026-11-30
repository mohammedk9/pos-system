import { describe, expect, it, vi, beforeEach } from 'vitest';

const mem = new Map<string, string>();
vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: async ({ key }: { key: string }) => ({ value: mem.get(key) ?? null }),
    set: async ({ key, value }: { key: string; value: string }) => void mem.set(key, value),
    keys: async () => ({ keys: [...mem.keys()] }),
  },
}));

import type { IntegrationConfig } from '../src/store';

const disabled: IntegrationConfig = {
  enabled: false, url: '', anonKey: '', email: '', password: '', pollSeconds: 7, createOnInvoice: false,
};
const enabledIncomplete: IntegrationConfig = {
  enabled: true, url: 'https://x.supabase.co', anonKey: 'k', email: '', password: '', pollSeconds: 7, createOnInvoice: false,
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