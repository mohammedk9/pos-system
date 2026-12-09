import { describe, expect, it, vi, afterEach } from 'vitest';
import { toPayload, ZATCA_ENDPOINTS, toBase64, authHeader, reportInvoice, probeGateway } from '../src/zatca/client';
import { zatcaQr, zatcaQrPlain } from '../src/zatca/qr';
import { uuid, zatcaReady, DEFAULT_ZATCA, saudiStamp } from '../src/store';
import type { Invoice, ZatcaConfig } from '../src/store';

const z: ZatcaConfig = {
  ...DEFAULT_ZATCA,
  env: 'sandbox',
  otp: '123456',
  csid: 'TUlJQ1BUQ0NBZU9n',
  csidSecret: 'secret-value',
  sellerName: 'مقهى الاختبار',
  vatNumber: '300000000000003',
  sellerUuid: '550e8400-e29b-41d4-a716-446655440000',
};

const inv: Invoice = {
  no: 'INV-000001',
  uuid: '550e8400-e29b-41d4-a716-446655440000',
  ts: '2026-11-29T10:00:00.000Z',
  lines: [{ id: 1, nameAr: 'لاتيه', nameEn: 'Latte', qty: 2, price: 1600, cost: 600 }],
  pay: 'cash',
  total: 3200,
  net: 2783,
  vat: 417,
  cost: 1200,
  mode: 'incl',
};

/** يفكّ ترميز TLV إلى أزواج (tag, value) */
function decodeTlv(b64: string): [number, string][] {
  const bin = atob(b64);
  const bytes = [...bin].map((c) => c.charCodeAt(0));
  const out: [number, string][] = [];
  let i = 0;
  while (i < bytes.length) {
    const tag = bytes[i++];
    const len = bytes[i++];
    out.push([tag, new TextDecoder().decode(new Uint8Array(bytes.slice(i, i + len)))]);
    i += len;
  }
  return out;
}

describe('ZATCA UUID', () => {
  it('generates a v4-shaped unique id', () => {
    const a = uuid();
    const b = uuid();
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a).not.toBe(b);
  });
});

describe('zatcaReady', () => {
  it('is false when off', () => {
    expect(zatcaReady({ ...z, env: 'off' })).toBe(false);
  });
  it('needs csid + key', () => {
    expect(zatcaReady({ ...z, csid: '', privateKey: '' })).toBe(false);
    expect(zatcaReady({ ...z, csid: 'x', privateKey: 'y' })).toBe(true);
  });
  it('needs OTP in sandbox but not in production', () => {
    expect(zatcaReady({ ...z, csid: 'x', privateKey: 'y', otp: '' })).toBe(false);
    expect(zatcaReady({ ...z, env: 'production', csid: 'x', privateKey: 'y', otp: '' })).toBe(true);
  });
  it('needs a VAT number (used in QR and XML)', () => {
    expect(zatcaReady({ ...z, csid: 'x', privateKey: 'y', vatNumber: '' })).toBe(false);
  });
});

describe('toPayload', () => {
  const p = toPayload(inv, z);

  it('uses riyals not halalas', () => {
    expect(p.totalAmount).toBe(32);
    expect(p.taxTotal[0].taxAmount).toBe(4.17);
  });

  it('is a simplified tax invoice (388)', () => {
    expect(p.documentType).toBe('388');
  });

  it('carries the uuid and invoice number', () => {
    expect(p.uuid).toBe(inv.uuid);
    expect(p.invoiceNumber).toBe('INV-000001');
  });

  it('uses the VAT number as seller identifier', () => {
    expect(p.seller.identifier).toBe(z.vatNumber);
    expect(p.seller.category).toBe('S');
  });

  it('splits the gross line into net + tax so the line adds up', () => {
    const l = p.invoiceLines[0];
    expect(l.total).toBe(27.83); // 55.65 * 100/115
    expect(l.quantity).toBe(2);
    expect(l.taxAmount).toBe(4.17);
    expect(l.totalWithTax).toBe(32); // net + tax = gross, exactly
    expect(Math.round((l.total + l.taxAmount) * 100) / 100).toBe(l.totalWithTax);
  });

  it('emits a Saudi-local date and time (no Z suffix)', () => {
    // 2026-11-29T10:00:00Z = 13:00 بالتوقيت السعودي
    expect(p.issueDate).toBe('2026-11-29');
    expect(p.issueTime).toBe('13:00:00');
    expect(p.issueDate).not.toContain('Z');
  });
});

describe('toPayload across VAT modes', () => {
  const base = { ...inv, uuid: '550e8400-e29b-41d4-a716-446655440000' };

  it('mode "none": no tax, line total equals gross', () => {
    const p = toPayload({ ...base, mode: 'none', net: 3200, vat: 0, total: 3200 }, z);
    expect(p.invoiceLines[0].taxAmount).toBe(0);
    expect(p.invoiceLines[0].total).toBe(32);
    expect(p.totalTaxAmount).toBe(0);
    expect(p.taxTotal).toEqual([]);
  });

  it('mode "add": price is net, total = net + 15%', () => {
    // سعر 1600 هللة قبل الضريبة × 2 = 3200، الضريبة 480، الإجمالي 3680
    const p = toPayload({ ...base, mode: 'add', net: 3200, vat: 480, total: 3680 }, z);
    expect(p.invoiceLines[0].total).toBe(32);
    expect(p.invoiceLines[0].taxAmount).toBe(4.8);
    expect(p.invoiceLines[0].totalWithTax).toBe(36.8);
    expect(p.totalAmount).toBe(36.8);
  });

  it('line totals always sum to the invoice total', () => {
    for (const mode of ['incl', 'add', 'none'] as const) {
      const inv2: Invoice = {
        ...base,
        mode,
        lines: [
          { id: 1, nameAr: 'أ', nameEn: 'a', qty: 1, price: 333, cost: 100 },
          { id: 2, nameAr: 'ب', nameEn: 'b', qty: 2, price: 777, cost: 100 },
          { id: 3, nameAr: 'ج', nameEn: 'c', qty: 3, price: 1111, cost: 100 },
        ],
      };
      const sum = 333 + 2 * 777 + 3 * 1111;
      const t =
        mode === 'incl'
          ? { net: sum - Math.round((sum * 15) / 115), vat: Math.round((sum * 15) / 115), total: sum }
          : mode === 'add'
            ? { net: sum, vat: Math.round((sum * 15) / 100), total: sum + Math.round((sum * 15) / 100) }
            : { net: sum, vat: 0, total: sum };
      const p2 = toPayload({ ...inv2, ...t }, z);
      const lineSum = Math.round(p2.invoiceLines.reduce((s, l) => s + l.totalWithTax, 0) * 100) / 100;
      expect(lineSum, mode).toBe(p2.totalAmount);
    }
  });
});

describe('saudiStamp', () => {
  it('shifts UTC to +03:00 and drops the zone suffix', () => {
    expect(saudiStamp(new Date('2026-11-29T21:30:45Z')).iso).toBe('2026-11-30T00:30:45');
    // منتصف الليل لا يُعرض 24
    expect(saudiStamp(new Date('2026-11-29T21:00:00Z')).time).toBe('00:00:00');
  });
});

describe('zatcaQr (TLV)', () => {
  const pairs = decodeTlv(zatcaQr(inv, z));
  const map = Object.fromEntries(pairs);

  it('encodes the 5 required tags', () => {
    expect(pairs.map(([t]) => t)).toEqual([1, 2, 3, 4, 5]);
  });

  it('tag 1 = seller name', () => expect(map[1]).toBe('مقهى الاختبار'));
  it('tag 2 = VAT number', () => expect(map[2]).toBe('300000000000003'));
  it('tag 3 = Saudi local ISO timestamp (no Z)', () => expect(map[3]).toBe('2026-11-29T13:00:00'));
  it('tag 4 = total in riyals', () => expect(map[4]).toBe('32.00'));
  it('tag 5 = VAT in riyals', () => expect(map[5]).toBe('4.17'));
});

describe('endpoints', () => {
  it('sandbox points at the documented reporting endpoint', () => {
    expect(ZATCA_ENDPOINTS.sandbox).toBe(
      'https://gw-fatoora.zatca.gov.sa/e-invoicing/developer-portal/invoices/reporting/single',
    );
  });
  it('uses the fatoora host, not the misspelled fatura one', () => {
    expect(ZATCA_ENDPOINTS.sandbox).toContain('gw-fatoora');
    expect(ZATCA_ENDPOINTS.sandbox).not.toContain('gw-fatura');
  });
  it('sandbox and production are distinct', () => {
    expect(ZATCA_ENDPOINTS.sandbox).not.toBe(ZATCA_ENDPOINTS.production);
    expect(ZATCA_ENDPOINTS.production).toContain('/core/');
  });
  it('plain text mirrors the QR content', () => {
    expect(zatcaQrPlain(inv, z)).toContain('300000000000003');
  });
});

describe('auth header', () => {
  it('is Basic base64(token:secret) — never the private key', () => {
    const h = authHeader({ ...z, privateKey: 'PRIVATE-KEY-MUST-NOT-LEAK' });
    expect(h).toBe(`Basic ${toBase64('TUlJQ1BUQ0NBZU9n:secret-value')}`);
    expect(h).not.toContain('PRIVATE-KEY-MUST-NOT-LEAK');
  });

  it('base64 encodes UTF-8 correctly (replaces deprecated unescape)', () => {
    // "مقهى" = D9 85 D9 82 D9 87 D9 89 بالبايتات
    expect(toBase64('مقهى')).toBe('2YXZgtmH2Yk=');
    expect(atob(toBase64('مقهى'))).not.toBe('مقهى'); // atob يعيد latin1
    expect(new TextDecoder().decode(Uint8Array.from(atob(toBase64('مقهى')), (c) => c.charCodeAt(0)))).toBe('مقهى');
  });
});

describe('reportInvoice transport', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** فاتورة تحمل مستنداً موقّعاً — الشرط الوحيد الذي يسمح بطلب شبكة */
  const signed: Invoice = { ...inv, signedXml: 'PFVCTD48L1VCTD4=', invoiceHash: 'aGFzaA==' };

  it('refuses to call the network when there is no signed document', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const r = await reportInvoice(inv, z);
    expect(r.ok).toBe(false);
    expect(r.message).toContain('UBL 2.1');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses when the CSID secret is missing', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const r = await reportInvoice(signed, { ...z, csidSecret: '' });
    expect(r.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does nothing at all when the integration is off (kill switch)', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const r = await reportInvoice(signed, { ...z, env: 'off' });
    expect(r.ok).toBe(false);
    expect(r.message).toContain('متوقف');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('posts the documented body and headers', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ reportingStatus: 'REPORTED' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const r = await reportInvoice(signed, z);
    expect(r.ok).toBe(true);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(ZATCA_ENDPOINTS.sandbox);
    expect(init.method).toBe('POST');
    const h = init.headers as Record<string, string>;
    expect(h['Accept-Version']).toBe('V2');
    expect(h['Clearance-Status']).toBe('0');
    expect(h['Content-Type']).toBe('application/json');
    expect(h.Authorization).toBe(authHeader(z));
    expect(JSON.parse(init.body as string)).toEqual({
      invoiceHash: 'aGFzaA==',
      uuid: inv.uuid,
      invoice: 'PFVCTD48L1VCTD4=',
    });
  });

  it('treats a 2xx with reportingStatus != REPORTED as failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ reportingStatus: 'NOT_REPORTED' }), { status: 200 })),
    );
    const r = await reportInvoice(signed, z);
    expect(r.ok).toBe(false);
    expect(r.message).toContain('NOT_REPORTED');
  });

  it('explains a 406 as an Accept-Version problem', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('not acceptable', { status: 406 })));
    const r = await reportInvoice(signed, z);
    expect(r.ok).toBe(false);
    expect(r.message).toContain('406');
    expect(r.message).toContain('Accept-Version');
  });

  it('surfaces the first ZATCA validation error message', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              validationResults: { status: 'ERROR', errorMessages: [{ code: 'BR-KSA-27', message: 'QR code is invalid' }] },
            }),
            { status: 400 },
          ),
      ),
    );
    const r = await reportInvoice(signed, z);
    expect(r.message).toContain('QR code is invalid');
    expect(r.message).toContain('BR-KSA-27');
  });

  it('reports a network error instead of throwing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    const r = await reportInvoice(signed, z);
    expect(r.ok).toBe(false);
    expect(r.message).toBe('Failed to fetch');
  });

  it('flags a missing signature as pending, not as a failure', async () => {
    const r = await reportInvoice(inv, z);
    expect(r.ok).toBe(false);
    expect(r.pending).toBe(true);
  });
});

describe('probeGateway', () => {
  afterEach(() => vi.stubGlobal('fetch', vi.fn()));

  it('treats any HTTP answer as proof the request left the browser', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('unauthorized', { status: 401 })));
    const r = await probeGateway(z);
    expect(r.ok).toBe(true);
    expect(r.message).toContain('401');
  });

  it('explains a 406 as an Accept-Version mismatch', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 406 })));
    const r = await probeGateway(z);
    expect(r.ok).toBe(true);
    expect(r.message).toContain('406');
  });

  it('blames CORS when fetch throws a TypeError', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    const r = await probeGateway(z);
    expect(r.ok).toBe(false);
    expect(r.message).toContain('CORS');
    expect(r.message).toContain('APK');
  });

  it('sends the documented headers and no Authorization when unset', async () => {
    const fetchMock = vi.fn(async () => new Response('x', { status: 400 }));
    vi.stubGlobal('fetch', fetchMock);
    await probeGateway({ ...z, csid: '', csidSecret: '' });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const h = init.headers as Record<string, string>;
    expect(h['Accept-Version']).toBe('V2');
    expect(h.Authorization).toBeUndefined();
  });
});