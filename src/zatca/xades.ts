// توقيع ZATCA XAdES B-B — قوالب حرفية (المسافات load-bearing، لا تُنسَّق).

export interface CertificateInfo {
  base64Der: string;
  hashBase64: string;
  issuerName: string;
  serialDecimal: string;
  publicKeyDer: Uint8Array;
  signatureBytes: Uint8Array;
}

interface Tlv { tag: number; value: Uint8Array; end: number }

function readTlv(buf: Uint8Array, offset: number): Tlv {
  const tag = buf[offset];
  let len = buf[offset + 1];
  let headerLen = 2;
  if (len & 0x80) {
    const n = len & 0x7f;
    let v = 0;
    for (let k = 0; k < n; k++) v = v * 256 + buf[offset + 2 + k];
    len = v;
    headerLen = 2 + n;
  }
  const start = offset + headerLen;
  return { tag, value: buf.subarray(start, start + len), end: start + len };
}

function children(node: Uint8Array): Tlv[] {
  const out: Tlv[] = [];
  let off = 0;
  while (off < node.length) {
    const tlv = readTlv(node, off);
    out.push(tlv);
    off = tlv.end;
  }
  return out;
}

const OID_NAMES: Record<string, string> = {
  '2.5.4.3': 'CN', '2.5.4.6': 'C', '2.5.4.7': 'L', '2.5.4.8': 'ST',
  '2.5.4.10': 'O', '2.5.4.11': 'OU', '0.9.2342.19200300.100.1.25': 'DC',
};

function decodeOid(bytes: Uint8Array): string {
  const first = bytes[0];
  const parts = [Math.floor(first / 40), first % 40];
  let acc = 0;
  for (let i = 1; i < bytes.length; i++) {
    acc = acc * 128 + (bytes[i] & 0x7f);
    if (!(bytes[i] & 0x80)) { parts.push(acc); acc = 0; }
  }
  return parts.join('.');
}

export const b64 = (bytes: Uint8Array): string => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};

export const fromB64 = (s: string): Uint8Array => {
  const bin = atob(s.replace(/\s/g, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

async function sha256Hex(ascii: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ascii)));
  return Array.from(digest).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function headerLenOf(buf: Uint8Array, off: number): number {
  const b = buf[off + 1];
  return (b & 0x80) ? 2 + (b & 0x7f) : 2;
}

export async function parseCertificate(base64Der: string): Promise<CertificateInfo> {
  const cleaned = base64Der.replace(/\s/g, '');
  const der = fromB64(cleaned);
  const cert = readTlv(der, 0);
  const [tbs, , sigBits] = children(cert.value);
  const tbsParts = children(tbs.value);
  const i = tbsParts[0].tag === 0xa0 ? 1 : 0;
  const serialHex = Array.from(tbsParts[i].value).map((b) => b.toString(16).padStart(2, '0')).join('');
  const serial = BigInt('0x' + serialHex).toString(10);
  const issuerSeq = tbsParts[i + 2];
  const rdns = children(issuerSeq.value).map((rdn) => {
    const atv = children(children(rdn.value)[0].value);
    const oid = decodeOid(atv[0].value);
    return `${OID_NAMES[oid] ?? oid}=${new TextDecoder().decode(atv[1].value)}`;
  });
  // SPKI الكامل: مسح أبناء tbs بدءاً من محتوى tbs داخل الشهادة
  const tbsContentStart = headerLenOf(der, 0) + headerLenOf(cert.value, 0);
  let cursor = tbsContentStart;
  let publicKeyDer: Uint8Array | undefined;
  for (let k = 0; k <= i + 5; k++) {
    const tlv = readTlv(der, cursor);
    if (k === i + 5) { publicKeyDer = der.subarray(cursor, tlv.end); break; }
    cursor = tlv.end;
  }
  const hex = await sha256Hex(cleaned);
  return {
    base64Der: cleaned,
    hashBase64: b64(new TextEncoder().encode(hex)),
    issuerName: rdns.reverse().join(', '),
    serialDecimal: serial,
    publicKeyDer: publicKeyDer ?? new Uint8Array(),
    signatureBytes: sigBits.value.subarray(1),
  };
}

export async function sha256Base64(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes.buffer as ArrayBuffer));
  return b64(digest);
}

export function formatSigningTime(d: Date): string {
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function signedPropertiesForSigning(signingTime: string, cert: CertificateInfo): string {
  return (
    '<xades:SignedProperties xmlns:xades="http://uri.etsi.org/01903/v1.3.2#" Id="xadesSignedProperties">\n' +
    '                                <xades:SignedSignatureProperties>\n' +
    `                                    <xades:SigningTime>${signingTime}</xades:SigningTime>\n` +
    '                                    <xades:SigningCertificate>\n' +
    '                                        <xades:Cert>\n' +
    '                                            <xades:CertDigest>\n' +
    '                                                <ds:DigestMethod xmlns:ds="http://www.w3.org/2000/09/xmldsig#" Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/>\n' +
    `                                                <ds:DigestValue xmlns:ds="http://www.w3.org/2000/09/xmldsig#">${cert.hashBase64}</ds:DigestValue>\n` +
    '                                            </xades:CertDigest>\n' +
    '                                            <xades:IssuerSerial>\n' +
    `                                                <ds:X509IssuerName xmlns:ds="http://www.w3.org/2000/09/xmldsig#">${cert.issuerName}</ds:X509IssuerName>\n` +
    `                                                <ds:X509SerialNumber xmlns:ds="http://www.w3.org/2000/09/xmldsig#">${cert.serialDecimal}</ds:X509SerialNumber>\n` +
    '                                            </xades:IssuerSerial>\n' +
    '                                        </xades:Cert>\n' +
    '                                    </xades:SigningCertificate>\n' +
    '                                </xades:SignedSignatureProperties>\n' +
    '                            </xades:SignedProperties>'
  );
}

export function signedPropertiesRendered(signingTime: string, cert: CertificateInfo): string {
  return (
    '<xades:SignedProperties xmlns:xades="http://uri.etsi.org/01903/v1.3.2#" Id="xadesSignedProperties">\n' +
    '                                <xades:SignedSignatureProperties>\n' +
    `                                    <xades:SigningTime>${signingTime}</xades:SigningTime>\n` +
    '                                    <xades:SigningCertificate>\n' +
    '                                        <xades:Cert>\n' +
    '                                            <xades:CertDigest>\n' +
    '                                                <ds:DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"></ds:DigestMethod>\n' +
    `                                                <ds:DigestValue>${cert.hashBase64}</ds:DigestValue>\n` +
    '                                            </xades:CertDigest>\n' +
    '                                            <xades:IssuerSerial>\n' +
    `                                                <ds:X509IssuerName>${cert.issuerName}</ds:X509IssuerName>\n` +
    `                                                <ds:X509SerialNumber>${cert.serialDecimal}</ds:X509SerialNumber>\n` +
    '                                            </xades:IssuerSerial>\n' +
    '                                        </xades:Cert>\n' +
    '                                    </xades:SigningCertificate>\n' +
    '                                </xades:SignedSignatureProperties>\n' +
    '                            </xades:SignedProperties>'
  );
}

export async function signedPropertiesHash(signingTime: string, cert: CertificateInfo): Promise<string> {
  const hex = await sha256Hex(signedPropertiesForSigning(signingTime, cert));
  return b64(new TextEncoder().encode(hex));
}

/** استخراج العدد الخاص من SEC1 (EC PRIVATE KEY) أو PKCS8 */
export function privateKeyScalar(pem: string): bigint {
  const body = pem.replace(/-----BEGIN [^-]+-----/, '').replace(/-----END [^-]+-----/, '').replace(/\s/g, '');
  const der = fromB64(body);
  // SEC1: OCTET STRING (04) بطول 32 داخل التسلسل — نبحث عن 04 20 <32>
  for (let i = 0; i + 34 <= der.length; i++) {
    if (der[i] === 0x04 && der[i + 1] === 0x20) {
      const bytes = der.subarray(i + 2, i + 34);
      if (bytes.every((b) => b !== 0)) {
        return BigInt('0x' + Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join(''));
      }
    }
  }
  throw new Error('لم يُعثر على مفتاح خاص secp256k1 صالح داخل PEM');
}

export async function signInvoiceHash(invoiceHashBase64: string, privateKeyPem: string): Promise<string> {
  const hashBytes = fromB64(invoiceHashBase64);
  if (hashBytes.length !== 32) throw new TypeError(`invoiceHashBase64 must decode to 32 SHA-256 bytes, got ${hashBytes.length}`);
  const { ecdsaSignHash } = await import('./ec');
  const sig = ecdsaSignHash(hashBytes, privateKeyScalar(privateKeyPem));
  return b64(sig);
}

export async function buildXadesExtension(input: {
  invoiceHashBase64: string;
  signatureBase64: string;
  certificate: CertificateInfo;
  signingTime: Date;
}): Promise<string> {
  const hashBytes = fromB64(input.invoiceHashBase64);
  if (hashBytes.length !== 32) throw new TypeError(`invoiceHashBase64 must decode to 32 SHA-256 bytes, got ${hashBytes.length}`);
  const signingTime = formatSigningTime(input.signingTime);
  const propsHash = await signedPropertiesHash(signingTime, input.certificate);
  const rendered = signedPropertiesRendered(signingTime, input.certificate);
  return `
    <ext:UBLExtension>
        <ext:ExtensionURI>urn:oasis:names:specification:ubl:dsig:enveloped:xades</ext:ExtensionURI>
        <ext:ExtensionContent>
            <sig:UBLDocumentSignatures
                    xmlns:sac="urn:oasis:names:specification:ubl:schema:xsd:SignatureAggregateComponents-2"
                    xmlns:sbc="urn:oasis:names:specification:ubl:schema:xsd:SignatureBasicComponents-2"
                    xmlns:sig="urn:oasis:names:specification:ubl:schema:xsd:CommonSignatureComponents-2">
                <sac:SignatureInformation>
                    <cbc:ID>urn:oasis:names:specification:ubl:signature:1</cbc:ID>
                    <sbc:ReferencedSignatureID>urn:oasis:names:specification:ubl:signature:Invoice</sbc:ReferencedSignatureID>
                    <ds:Signature Id="signature" xmlns:ds="http://www.w3.org/2000/09/xmldsig#">
                        <ds:SignedInfo>
                            <ds:CanonicalizationMethod
                                    Algorithm="http://www.w3.org/2006/12/xml-c14n11"/>
                            <ds:SignatureMethod
                                    Algorithm="http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha256"/>
                            <ds:Reference Id="invoiceSignedData" URI="">
                                <ds:Transforms>
                                    <ds:Transform
                                            Algorithm="http://www.w3.org/TR/1999/REC-xpath-19991116">
                                        <ds:XPath>not(//ancestor-or-self::ext:UBLExtensions)</ds:XPath>
                                    </ds:Transform>
                                    <ds:Transform
                                            Algorithm="http://www.w3.org/TR/1999/REC-xpath-19991116">
                                        <ds:XPath>not(//ancestor-or-self::cac:Signature)</ds:XPath>
                                    </ds:Transform>
                                    <ds:Transform
                                            Algorithm="http://www.w3.org/TR/1999/REC-xpath-19991116">
                                        <ds:XPath>not(//ancestor-or-self::cac:AdditionalDocumentReference[cbc:ID='QR'])</ds:XPath>
                                    </ds:Transform>
                                    <ds:Transform
                                            Algorithm="http://www.w3.org/2006/12/xml-c14n11"/>
                                </ds:Transforms>
                                <ds:DigestMethod
                                        Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/>
                                <ds:DigestValue>${input.invoiceHashBase64}</ds:DigestValue>
                            </ds:Reference>
                            <ds:Reference
                                    Type="http://www.w3.org/2000/09/xmldsig#SignatureProperties"
                                    URI="#xadesSignedProperties">
                                <ds:DigestMethod
                                        Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/>
                                <ds:DigestValue>${propsHash}</ds:DigestValue>
                            </ds:Reference>
                        </ds:SignedInfo>
                        <ds:SignatureValue>${input.signatureBase64}</ds:SignatureValue>
                        <ds:KeyInfo>
                            <ds:X509Data>
                                <ds:X509Certificate>${input.certificate.base64Der}</ds:X509Certificate>
                            </ds:X509Data>
                        </ds:KeyInfo>
                        <ds:Object>
                            <xades:QualifyingProperties Target="signature"
                                                        xmlns:xades="http://uri.etsi.org/01903/v1.3.2#">
                                ${rendered}
                            </xades:QualifyingProperties>
                        </ds:Object>
                    </ds:Signature>
                </sac:SignatureInformation>
            </sig:UBLDocumentSignatures>
        </ext:ExtensionContent>
    </ext:UBLExtension>`;
}


