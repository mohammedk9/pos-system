import { Invoice, ZatcaConfig, saudiStamp } from '../store';
import { toPayload } from './client';
import { buildXadesExtension, parseCertificate, sha256Base64, signInvoiceHash, b64, fromB64 } from './xades';

export const PIH_PLACEHOLDER = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';

const escXml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const sar = (halalas: number): string => (halalas / 100).toFixed(2);

export interface SignedInvoice {
  xml: string;
  invoiceHash: string;
  signature: string;
  qrPhase2: string;
  publicKeyDer: Uint8Array;
}

function tlv(tag: number, value: Uint8Array): Uint8Array {
  const out = new Uint8Array(2 + value.length);
  out[0] = tag;
  out[1] = value.length;
  out.set(value, 2);
  return out;
}
const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s);
const concat = (parts: Uint8Array[]): Uint8Array => {
  const len = parts.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(len);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};

/** بناء QR المرحلة الثانية (وسوم 1–9) */
export function buildPhase2Qr(input: {
  invoice: Invoice;
  z: ZatcaConfig;
  invoiceHashBase64: string;
  signatureBase64: string;
  publicKeyDer: Uint8Array;
  certificateSignature?: Uint8Array;
}): string {
  const stamp = saudiStamp(new Date(input.invoice.ts));
  const parts: Uint8Array[] = [
    tlv(1, utf8(input.z.sellerName || '')),
    tlv(2, utf8(input.z.vatNumber || '')),
    tlv(3, utf8(stamp.iso)),
    tlv(4, utf8(sar(input.invoice.total))),
    tlv(5, utf8(sar(input.invoice.vat ?? 0))),
    tlv(6, utf8(input.invoiceHashBase64)),
    tlv(7, utf8(input.signatureBase64)),
    tlv(8, input.publicKeyDer),
  ];
  if (input.certificateSignature) parts.push(tlv(9, input.certificateSignature));
  return b64(concat(parts));
}

function partyXml(z: ZatcaConfig, isSeller: boolean): string {
  const vat = z.vatNumber || '';
  const name = z.sellerName || 'Seller';
  const crn = z.crn || '';
  const street = z.street || '';
  const building = z.building || '';
  const district = z.district || '';
  const city = z.city || '';
  const postal = z.postal || '';
  return `    <cac:Accounting${isSeller ? 'Supplier' : 'Customer'}Party>
      <cac:Party>
        ${crn ? `<cac:PartyIdentification>\n          <cbc:ID schemeID="CRN">${escXml(crn)}</cbc:ID>\n        </cac:PartyIdentification>` : ''}
        ${street || building || city ? `<cac:PostalAddress>
          ${street ? `<cbc:StreetName>${escXml(street)}</cbc:StreetName>` : ''}
          ${building ? `<cbc:BuildingNumber>${escXml(building)}</cbc:BuildingNumber>` : ''}
          ${district ? `<cbc:CitySubdivisionName>${escXml(district)}</cbc:CitySubdivisionName>` : ''}
          ${city ? `<cbc:CityName>${escXml(city)}</cbc:CityName>` : ''}
          ${postal ? `<cbc:PostalZone>${escXml(postal)}</cbc:PostalZone>` : ''}
          <cac:Country>
            <cbc:IdentificationCode>SA</cbc:IdentificationCode>
          </cac:Country>
        </cac:PostalAddress>` : ''}
        <cac:PartyTaxScheme>
          <cbc:CompanyID>${escXml(vat)}</cbc:CompanyID>
          <cac:TaxScheme>
            <cbc:ID>VAT</cbc:ID>
          </cac:TaxScheme>
        </cac:PartyTaxScheme>
        <cac:PartyLegalEntity>
          <cbc:RegistrationName>${escXml(name)}</cbc:RegistrationName>
        </cac:PartyLegalEntity>
      </cac:Party>
    </cac:Accounting${isSeller ? 'Supplier' : 'Customer'}Party>`;
}

/** جسم الفاتورة بدون امتداد التوقيع (المدخل للهاش) */
export function buildUnsignedXml(inv: Invoice, z: ZatcaConfig, icv: number, pih: string, qr: string): string {
  const p = toPayload(inv, z);
  const stamp = saudiStamp(new Date(inv.ts));
  const docType = inv.docType || '388';
  const isB2B = docType === '380';
  const profile = isB2B ? 'clearance:1.0' : 'reporting:1.0';
  const typeName = isB2B ? '0100000' : '0211010';
  const payCode = inv.pay === 'card' ? '48' : '10';
  const lines = p.invoiceLines
    .map((l, idx) => `    <cac:InvoiceLine>
        <cbc:ID>${idx + 1}</cbc:ID>
        <cbc:InvoicedQuantity unitCode="PCE">${l.quantity}</cbc:InvoicedQuantity>
        <cbc:LineExtensionAmount currencyID="SAR">${l.total.toFixed(2)}</cbc:LineExtensionAmount>
        <cac:TaxTotal>
            <cbc:TaxAmount currencyID="SAR">${l.taxAmount.toFixed(2)}</cbc:TaxAmount>
            <cbc:RoundingAmount currencyID="SAR">${l.totalWithTax.toFixed(2)}</cbc:RoundingAmount>
        </cac:TaxTotal>
        <cac:Item>
            <cbc:Name>${escXml(l.description)}</cbc:Name>
            <cac:ClassifiedTaxCategory>
                <cbc:ID>S</cbc:ID>
                <cbc:Percent>${l.taxPercent.toFixed(2)}</cbc:Percent>
                <cac:TaxScheme>
                    <cbc:ID>VAT</cbc:ID>
                </cac:TaxScheme>
            </cac:ClassifiedTaxCategory>
        </cac:Item>
        <cac:Price>
            <cbc:PriceAmount currencyID="SAR">${l.unitPrice.toFixed(4)}</cbc:PriceAmount>
        </cac:Price>
    </cac:InvoiceLine>`)
    .join('\n');
  const buyer = isB2B
    ? `    <cac:AccountingCustomerParty>
      <cac:Party>
        <cac:PartyTaxScheme>
          <cbc:CompanyID>${escXml(inv.buyerVat || '')}</cbc:CompanyID>
          <cac:TaxScheme>
            <cbc:ID>VAT</cbc:ID>
          </cac:TaxScheme>
        </cac:PartyTaxScheme>
        <cac:PartyLegalEntity>
          <cbc:RegistrationName>${escXml(inv.buyerName || 'Customer')}</cbc:RegistrationName>
        </cac:PartyLegalEntity>
      </cac:Party>
    </cac:AccountingCustomerParty>`
    : '    <cac:AccountingCustomerParty></cac:AccountingCustomerParty>';
  const taxTotal = inv.mode === 'none'
    ? ''
    : `    <cac:TaxTotal>
        <cbc:TaxAmount currencyID="SAR">${sar(inv.vat ?? 0)}</cbc:TaxAmount>
        <cac:TaxSubtotal>
            <cbc:TaxableAmount currencyID="SAR">${sar(inv.net)}</cbc:TaxableAmount>
            <cbc:TaxAmount currencyID="SAR">${sar(inv.vat ?? 0)}</cbc:TaxAmount>
            <cac:TaxCategory>
                <cbc:ID schemeAgencyID="6" schemeID="UN/ECE 5305">S</cbc:ID>
                <cbc:Percent>15.00</cbc:Percent>
                <cac:TaxScheme>
                    <cbc:ID schemeAgencyID="6" schemeID="UN/ECE 5153">VAT</cbc:ID>
                </cac:TaxScheme>
            </cac:TaxCategory>
        </cac:TaxSubtotal>
    </cac:TaxTotal>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2" xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2">
    <cbc:UBLVersionID>2.1</cbc:UBLVersionID>
    <cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0</cbc:CustomizationID>
    <cbc:ProfileID>${profile}</cbc:ProfileID>
    <cbc:ID>${escXml(inv.no)}</cbc:ID>
    <cbc:UUID>${escXml(inv.uuid || '')}</cbc:UUID>
    <cbc:IssueDate>${stamp.date}</cbc:IssueDate>
    <cbc:IssueTime>${stamp.time}</cbc:IssueTime>
    <cbc:InvoiceTypeCode name="${typeName}">${docType}</cbc:InvoiceTypeCode>
    <cbc:DocumentCurrencyCode>SAR</cbc:DocumentCurrencyCode>
    <cbc:TaxCurrencyCode>SAR</cbc:TaxCurrencyCode>
    <cac:AdditionalDocumentReference>
        <cbc:ID>ICV</cbc:ID>
        <cbc:UUID>${icv}</cbc:UUID>
    </cac:AdditionalDocumentReference>
    <cac:AdditionalDocumentReference>
        <cbc:ID>PIH</cbc:ID>
        <cac:Attachment>
            <cbc:EmbeddedDocumentBinaryObject mimeCode="text/plain">${escXml(pih)}</cbc:EmbeddedDocumentBinaryObject>
        </cac:Attachment>
    </cac:AdditionalDocumentReference>
    <cac:AdditionalDocumentReference>
        <cbc:ID>QR</cbc:ID>
        <cac:Attachment>
            <cbc:EmbeddedDocumentBinaryObject mimeCode="text/plain">${escXml(qr)}</cbc:EmbeddedDocumentBinaryObject>
        </cac:Attachment>
    </cac:AdditionalDocumentReference>
${partyXml(z, true)}
${buyer}
    <cac:PaymentMeans>
        <cbc:PaymentMeansCode>${payCode}</cbc:PaymentMeansCode>
    </cac:PaymentMeans>
${taxTotal}
    <cac:LegalMonetaryTotal>
        <cbc:LineExtensionAmount currencyID="SAR">${sar(inv.net)}</cbc:LineExtensionAmount>
        <cbc:TaxExclusiveAmount currencyID="SAR">${sar(inv.net)}</cbc:TaxExclusiveAmount>
        <cbc:TaxInclusiveAmount currencyID="SAR">${sar(inv.total)}</cbc:TaxInclusiveAmount>
        <cbc:PrepaidAmount currencyID="SAR">0.00</cbc:PrepaidAmount>
        <cbc:PayableAmount currencyID="SAR">${sar(inv.total)}</cbc:PayableAmount>
    </cac:LegalMonetaryTotal>
${lines}
</Invoice>`;
}

/** توقيع فاتورة كاملة: هاش ← توقيع ← QR ← امتداد XAdES */
export async function signInvoice(
  inv: Invoice,
  z: ZatcaConfig,
  icv: number,
  pih: string,
): Promise<SignedInvoice> {
  if (!z.csid.trim()) throw new Error('CSID مفقود — الصق binarySecurityToken');
  if (!z.privateKey.trim()) throw new Error('المفتاح الخاص مفقود');
  if (!z.vatNumber.trim()) throw new Error('الرقم الضريبي مفقود');
  const cert = await parseCertificate(z.csid.trim());
  const unsigned = buildUnsignedXml(inv, z, icv, PIH_PLACEHOLDER, '');
  const invoiceHash = await sha256Base64(unsigned);
  const signature = await signInvoiceHash(invoiceHash, z.privateKey);
  const qr = buildPhase2Qr({
    invoice: inv,
    z,
    invoiceHashBase64: invoiceHash,
    signatureBase64: signature,
    publicKeyDer: cert.publicKeyDer,
    certificateSignature: cert.signatureBytes,
  });
  const withQr = buildUnsignedXml(inv, z, icv, pih, qr);
  const ext = await buildXadesExtension({
    invoiceHashBase64: invoiceHash,
    signatureBase64: signature,
    certificate: cert,
    signingTime: new Date(inv.ts),
  });
  const xml = withQr.replace('\n</Invoice>', `\n    <ext:UBLExtensions>${ext}\n    </ext:UBLExtensions>\n</Invoice>`);
  return { xml, invoiceHash, signature, qrPhase2: qr, publicKeyDer: cert.publicKeyDer };
}

export const signedXmlBase64 = (xml: string): string => b64(new TextEncoder().encode(xml));

export { fromB64 };

