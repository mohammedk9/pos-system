import { describe, expect, it, vi, afterEach } from 'vitest';
import { ZATCA_BASES, ZATCA_ENDPOINTS, ZATCA_CLEARANCE } from '../src/zatca/client';
import { buildUnsignedXml, signInvoice, buildPhase2Qr } from '../src/zatca/ubl';
import { parseCertificate } from '../src/zatca/xades';
import { DEFAULT_ZATCA } from '../src/store';
import type { Invoice, ZatcaConfig } from '../src/store';

const CERT_B64 =
  'MIIBezCCASKgAwIBAgIUWK66k7gO4tb4eBMj1iGW3H3EMJswCgYIKoZIzj0EAwIw' +
  'FTETMBEGA1UEAwwKZUludm9pY2luZzAeFw0yNjA4MTgxODEwMDdaFw0zNjA4MTUx' +
  'ODEwMDdaMBUxEzARBgNVBAMMCmVJbnZvaWNpbmcwVjAQBgcqhkjOPQIBBgUrgQQA' +
  'CgNCAASF+ALL1k8lfpz8E8SEoocTUokDNgvWfgAfaci70qx6LeeT3EkfBRBC8c9n' +
  'ZpYX0yGxR8Sq69NVl8cNFijznCmxo1MwUTAdBgNVHQ4EFgQUsKiEHRrwm+e8b9S/' +
  '/to3Qha+EaYwHwYDVR0jBBgwFoAUsKiEHRrwm+e8b9S//to3Qha+EaYwDwYDVR0T' +
  'AQH/BAUwAwEB/zAKBggqhkjOPQQDAgNHADBEAiBehXZRtaMus3abvVmk+7yUW5On' +
  'ddZB293O7tOIjf/PdwIgMHFhPT6RmJH76PjOsaOKorG+WhXFzPZIAujwzr2vlz4=';

const z: ZatcaConfig = {
  ...DEFAULT_ZATCA,
  env: 'sandbox',
  csid: CERT_B64,
  csidSecret: 's',
  sellerName: 'مقهى الاختبار',
  vatNumber: '300000000000003',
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

describe('ZATCA phase 2', () => {
  it('environment bases and endpoints', () => {
    expect(ZATCA_BASES.sandbox).toContain('/developer-portal');
    expect(ZATCA_BASES.production).toContain('/core');
    expect(ZATCA_ENDPOINTS.sandbox).toContain('/invoices/reporting/single');
    expect(ZATCA_CLEARANCE.production).toContain('/invoices/clearance/single');
  });

  it('parses the reference certificate (vector)', async () => {
    const cert = await parseCertificate(CERT_B64);
    expect(cert.issuerName).toBe('CN=eInvoicing');
    expect(cert.serialDecimal).toBe('506287770648388695579712932838298178911138492571');
    expect(cert.publicKeyDer.length).toBe(88);
    expect(cert.publicKeyDer[0]).toBe(0x30);
    expect(cert.signatureBytes[0]).toBe(0x30);
  });

  it('builds unsigned UBL with ICV/PIH/QR slots', () => {
    const xml = buildUnsignedXml(inv, z, 1, 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=', 'QRX');
    expect(xml).toContain('<cbc:InvoiceTypeCode name="0211010">388</cbc:InvoiceTypeCode>');
    expect(xml).toContain('<cbc:ProfileID>reporting:1.0</cbc:ProfileID>');
    expect(xml).toContain('<cbc:UUID>1</cbc:UUID>');
    expect(xml).toContain('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=');
    expect(xml).toContain('QRX');
    expect(xml).toContain('<cac:TaxTotal>');
    expect(xml).toContain('<cac:LegalMonetaryTotal>');
    expect(xml).toContain('<cac:InvoiceLine>');
  });

  it('phase2 QR carries tags 6-9', async () => {
    const cert = await parseCertificate(CERT_B64);
    const qr = buildPhase2Qr({
      invoice: inv,
      z,
      invoiceHashBase64: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
      signatureBase64: 'QUJD',
      publicKeyDer: cert.publicKeyDer,
      certificateSignature: cert.signatureBytes,
    });
    const bin = atob(qr);
    const bytes = [...bin].map((c) => c.charCodeAt(0));
    const tags: number[] = [];
    let i = 0;
    while (i < bytes.length) { tags.push(bytes[i]); i += 2 + bytes[i + 1]; }
    expect(tags).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('signInvoice produces signed XML with XAdES extension', async () => {
    const { generateCsr } = await import('../src/zatca/csr');
    const gen = await generateCsr(
      {
        commonName: 'مقهى الاختبار',
        serialNumber: '1-CafePOS|2-POS|3-550e8400-e29b-41d4-a716-446655440000',
        organizationIdentifier: '300000000000003',
        organizationUnitName: '1',
        organizationName: 'مقهى الاختبار',
        locationAddress: 'Riyadh',
        industryBusinessCategory: 'Cafe',
      },
      'sandbox',
    );
    const privateKeyPem = gen.privateKeyPem;
    const zz = { ...z, privateKey: privateKeyPem };
    const signed = await signInvoice(inv, zz, 1, 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=');
    expect(signed.xml).toContain('ext:UBLExtensions');
    expect(signed.xml).toContain('urn:oasis:names:specification:ubl:dsig:enveloped:xades');
    expect(signed.xml).toContain('xadesSignedProperties');
    expect(signed.invoiceHash.length).toBeGreaterThan(10);
    expect(signed.signature.length).toBeGreaterThan(10);
  });
});

afterEach(() => vi.unstubAllGlobals());
