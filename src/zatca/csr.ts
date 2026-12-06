// توليد مفتاح secp256k1 + CSR للهيئة (PKCS#10 DER يدوي — بلا مكتبات خارجية).

export type ZatcaEnvironment = 'sandbox' | 'production';

export const CERTIFICATE_TEMPLATE_BY_ENV: Record<ZatcaEnvironment, string> = {
  sandbox: 'TSTZATCA-Code-Signing',
  production: 'ZATCA-Code-Signing',
};

const OID = {
  commonName: '2.5.4.3',
  surname: '2.5.4.4',
  countryName: '2.5.4.6',
  organizationName: '2.5.4.10',
  organizationalUnitName: '2.5.4.11',
  title: '2.5.4.12',
  businessCategory: '2.5.4.15',
  registeredAddress: '2.5.4.26',
  uid: '0.9.2342.19200300.100.1.1',
  extensionRequest: '1.2.840.113549.1.9.14',
  certificateTemplateName: '1.3.6.1.4.1.311.20.2',
  subjectAltName: '2.5.29.17',
  ecdsaWithSha256: '1.2.840.10045.4.3.2',
  ecPublicKey: '1.2.840.10045.2.1',
  secp256k1: '1.3.132.0.10',
};

const enc = (s: string): Uint8Array => new TextEncoder().encode(s);

function derLen(n: number): Uint8Array {
  if (n < 0x80) return Uint8Array.of(n);
  const bytes: number[] = [];
  for (let v = n; v > 0; v >>= 8) bytes.unshift(v & 0xff);
  return Uint8Array.of(0x80 | bytes.length, ...bytes);
}
function tlv(tag: number, content: Uint8Array): Uint8Array {
  const out = new Uint8Array(1 + derLen(content.length).length + content.length);
  out[0] = tag;
  out.set(derLen(content.length), 1);
  out.set(content, 1 + derLen(content.length).length);
  return out;
}
const concat = (parts: Uint8Array[]): Uint8Array => {
  const len = parts.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(len);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};
const seq = (...parts: Uint8Array[]): Uint8Array => tlv(0x30, concat(parts));
const set = (...parts: Uint8Array[]): Uint8Array => tlv(0x31, concat(parts));
const utf8 = (s: string): Uint8Array => tlv(0x0c, enc(s));
const printable = (s: string): Uint8Array => tlv(0x13, enc(s));
const octetString = (b: Uint8Array): Uint8Array => tlv(0x04, b);
const bitString = (b: Uint8Array): Uint8Array => tlv(0x03, concat([Uint8Array.of(0), b]));
const integer = (n: number): Uint8Array => tlv(0x02, Uint8Array.of(n));
const context = (n: number, content: Uint8Array): Uint8Array => tlv(0xa0 + n, content);

function oid(dotted: string): Uint8Array {
  const p = dotted.split('.').map(Number);
  const out: number[] = [p[0] * 40 + p[1]];
  for (const n of p.slice(2)) {
    if (n === 0) { out.push(0); continue; }
    const chunk: number[] = [n & 0x7f];
    for (let v = n >> 7; v > 0; v >>= 7) chunk.unshift((v & 0x7f) | 0x80);
    out.push(...chunk);
  }
  return tlv(0x06, Uint8Array.from(out));
}

const rdn = (oidStr: string, value: Uint8Array): Uint8Array => set(seq(oid(oidStr), value));

function toPem(label: string, der: Uint8Array): string {
  let s = '';
  for (const b of der) s += String.fromCharCode(b);
  const b64 = btoa(s);
  const lines = b64.match(/.{1,64}/g) ?? [];
  return `-----BEGIN ${label}-----\n${lines.join('\n')}\n-----END ${label}-----\n`;
}
const toB64 = (bytes: Uint8Array): string => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};

export interface CsrConfigInput {
  commonName: string;
  serialNumber: string;
  organizationIdentifier: string;
  organizationUnitName: string;
  organizationName: string;
  countryName?: string;
  invoiceType?: string;
  locationAddress: string;
  industryBusinessCategory: string;
}

export async function generateCsr(
  config: CsrConfigInput,
  environment: ZatcaEnvironment = 'sandbox',
): Promise<{ csrPem: string; csrBase64: string; privateKeyPem: string }> {
  const { ecdsaSignHash, derivePublicPoint, N } = await import('./ec');
  void N;
  const privBytes = new Uint8Array(32);
  crypto.getRandomValues(privBytes);
  const priv = BigInt('0x' + Array.from(privBytes).map((b) => b.toString(16).padStart(2, '0')).join(''));
  const Q = derivePublicPoint(priv);
  const xy = (v: bigint): Uint8Array => {
    const hex = v.toString(16).padStart(64, '0');
    return Uint8Array.from(hex.match(/.{2}/g)!.map((h) => parseInt(h, 16)));
  };
  const point = Uint8Array.from([0x04, ...xy(Q.x), ...xy(Q.y)]);
  const spki = seq(seq(oid(OID.ecPublicKey), oid(OID.secp256k1)), bitString(point));
  const pkcs8 = seq(
    integer(0),
    seq(oid(OID.ecPublicKey), oid(OID.secp256k1)),
    octetString(
      seq(
        integer(1),
        octetString(privBytes),
        context(0, oid(OID.secp256k1)),
        context(1, bitString(point)),
      ),
    ),
  );
  const subject = seq(
    rdn(OID.countryName, printable(config.countryName || 'SA')),
    rdn(OID.organizationalUnitName, utf8(config.organizationUnitName)),
    rdn(OID.organizationName, utf8(config.organizationName)),
    rdn(OID.commonName, utf8(config.commonName)),
  );
  const sanName = seq(
    rdn(OID.surname, utf8(config.serialNumber)),
    rdn(OID.uid, utf8(config.organizationIdentifier)),
    rdn(OID.title, utf8(config.invoiceType || '1100')),
    rdn(OID.registeredAddress, utf8(config.locationAddress)),
    rdn(OID.businessCategory, utf8(config.industryBusinessCategory)),
  );
  const san = seq(context(4, sanName));
  const extensions = seq(
    seq(oid(OID.certificateTemplateName), octetString(utf8(CERTIFICATE_TEMPLATE_BY_ENV[environment]))),
    seq(oid(OID.subjectAltName), octetString(san)),
  );
  const attributes = context(0, seq(oid(OID.extensionRequest), set(extensions)));
  const cri = seq(integer(0), subject, spki, attributes);
  const criHash = new Uint8Array(await crypto.subtle.digest('SHA-256', cri.buffer as ArrayBuffer));
  const sig = ecdsaSignHash(criHash, priv);
  const csrDer = seq(cri, seq(oid(OID.ecdsaWithSha256)), bitString(sig));
  const csrPem = toPem('CERTIFICATE REQUEST', csrDer);
  return { csrPem, csrBase64: toB64(enc(csrPem)), privateKeyPem: toPem('PRIVATE KEY', pkcs8) };
}
