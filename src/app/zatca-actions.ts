import { state } from '../state';
import { Invoice, load, save, saveInvoice, today, uuid, zatcaReady } from '../store';
import { t } from '../i18n';
import { esc, toast, modal, closeModal } from '../ui/kit';
import { reportInvoice, probeGateway, issueComplianceCsid, issueProductionCsid } from '../zatca/client';
import { generateCsr } from '../zatca/csr';
import { signInvoice, signedXmlBase64 } from '../zatca/ubl';
import { zatcaQr, zatcaQrPlain } from '../zatca/qr';
import { lastChainHead } from '../reports';
import { render, val } from './helpers';
import type { ZatcaConfig, ZatcaEnv } from '../store';
import QRCode from 'qrcode';

/**
 * توقيع فاتورة وسلسلتها (ICV/PIH) عند اكتمال الإعدادات.
 * عند فشل التوقيع تُعلَّم الفاتورة `failed` مع حفظ الرسالة في `zatcaMsg`،
 * ولا تُرسل أبداً للهيئة بهذه الحالة — الرسالة تبقى حتى تُصحح وتُعاد المحاولة.
 */
export async function signInvoiceForZatca(inv: Invoice): Promise<boolean> {
  if (!zatcaReady(state.settings.zatca)) return false;
  try {
    const head = await lastChainHead();
    inv.icv = head.icv + 1;
    inv.pih = head.pih;
    const signed = await signInvoice(inv, state.settings.zatca, inv.icv, inv.pih);
    inv.invoiceHash = signed.invoiceHash;
    inv.signature = signed.signature;
    inv.publicKeyDerB64 = btoa(String.fromCharCode(...signed.publicKeyDer));
    inv.signedXml = signedXmlBase64(signed.xml);
    inv.zatca = 'pending';
    inv.zatcaMsg = undefined;
    return true;
  } catch (e) {
    inv.zatca = 'failed';
    inv.zatcaMsg = (e as Error).message;
    return false;
  }
}

/** إرسال فاتورة للهيئة وتحديث حالتها (يُحتفظ برسالة فشل التوقيع ولا تُبتلع) */
export async function sendToZatca(inv: Invoice): Promise<void> {
  const target = state.invoices.find((i) => i.uuid === inv.uuid) ?? inv;
  if (target.zatca === 'failed' && !target.signedXml) {
    toast(`${t('zatca.failed')}: ${target.zatcaMsg ?? ''}`, true);
    render();
    return;
  }
  target.zatca = 'pending';
  render();
  try {
    const r = await reportInvoice(target, state.settings.zatca);
    target.zatca = r.ok ? 'sent' : r.pending ? 'pending' : 'failed';
    target.zatcaMsg = r.message;
    if (r.reference) target.zatcaNo = r.reference;
    await saveInvoice(target);
    if (!r.pending) toast(r.ok ? `${t('zatca.sent')} ${target.no}` : `${t('zatca.failed')}: ${r.message}`, !r.ok);
  } catch (e) {
    target.zatca = 'failed';
    target.zatcaMsg = (e as Error).message;
    await saveInvoice(target);
    toast(`${t('zatca.failed')}: ${(e as Error).message}`, true);
  } finally {
    render();
  }
}

/** يقرأ حقول الهيئة من النموذج إلى إعدادات (بدون حفظ) */
export function readZatcaForm(): ZatcaConfig {
  return {
    env: (val('z-env') as ZatcaEnv) || 'off',
    sellerName: val('z-name'),
    vatNumber: val('z-vat'),
    sellerUuid: val('z-uuid'),
    otp: val('z-otp'),
    csid: (document.getElementById('z-csid') as HTMLTextAreaElement)?.value.trim() ?? '',
    csidSecret: val('z-secret'),
    privateKey: (document.getElementById('z-key') as HTMLTextAreaElement)?.value.trim() ?? '',
    street: val('z-street'),
    building: val('z-building'),
    city: val('z-city'),
    district: val('z-district'),
    postal: val('z-postal'),
    crn: val('z-crn'),
    clearance: (document.getElementById('z-clearance') as HTMLInputElement | null)?.checked ?? false,
    complianceRequestId: val('z-compid'),
  };
}

/** فحص اتصال البوابة بالإعدادات المدخلة في النموذج (بدون حفظ) */
export async function runZatcaProbe(): Promise<void> {
  const z = readZatcaForm();
  toast(state.settings.lang === 'en' ? 'Testing connection…' : 'جارٍ فحص الاتصال…');
  const r = await probeGateway(z);
  modal({
    title: t('zatca.probe'),
    body: `<p class="${r.ok ? '' : 'warn'}">${esc(r.message)}</p>`,
    okLabel: t('common.close'),
    onOk: () => closeModal(),
  });
}

/** توليد مفتاح + CSR محلياً وتعبئة الحقول */
export async function runZatcaCsr(): Promise<void> {
  const z = readZatcaForm();
  if (!z.vatNumber.trim() || !z.sellerName.trim()) {
    return toast(state.settings.lang === 'en' ? 'Enter seller name and VAT number first' : 'أدخل اسم المنشأة والرقم الضريبي أولاً', true);
  }
  try {
    const r = await generateCsr(
      {
        commonName: z.sellerName.trim(),
        serialNumber: `1-CafePOS|2-POS|3-${z.sellerUuid || uuid()}`,
        organizationIdentifier: z.vatNumber.trim(),
        organizationUnitName: state.settings.receipt.pos || '1',
        organizationName: z.sellerName.trim(),
        countryName: 'SA',
        invoiceType: z.clearance ? '1100' : '0100',
        locationAddress: [z.street, z.building, z.city].filter(Boolean).join(' ') || 'Riyadh',
        industryBusinessCategory: 'Cafe',
      },
      z.env === 'production' ? 'production' : 'sandbox',
    );
    const keyEl = document.getElementById('z-key') as HTMLTextAreaElement | null;
    if (keyEl) keyEl.value = r.privateKeyPem;
    await save('zatca:csr', r.csrBase64);
    toast(t('zatca.csrDone'));
  } catch (e) {
    toast((e as Error).message, true);
  }
}


/** إصدار شهادة امتثال من CSR محفوظ + OTP */
export async function runZatcaCompliance(): Promise<void> {
  const z = readZatcaForm();
  const csr = await load<string>('zatca:csr', '');
  if (!csr) return toast(t('zatca.needCsr'), true);
  if (!z.otp.trim()) return toast(t('zatca.needOtp'), true);
  const r = await issueComplianceCsid(z, csr);
  if (!r.ok || !r.binarySecurityToken) {
    return toast(`${t('zatca.failed')}: ${r.message}`, true);
  }
  const csidEl = document.getElementById('z-csid') as HTMLTextAreaElement | null;
  if (csidEl) csidEl.value = r.binarySecurityToken;
  const secEl = document.getElementById('z-secret') as HTMLInputElement | null;
  if (secEl && r.secret) secEl.value = r.secret;
  const idEl = document.getElementById('z-compid') as HTMLInputElement | null;
  if (idEl && r.requestID) idEl.value = r.requestID;
  toast(t('zatca.complianceDone'));
}

/** إصدار شهادة إنتاج من طلب امتثال ناجح */
export async function runZatcaProduction(): Promise<void> {
  const z = readZatcaForm();
  const compId = (z.complianceRequestId || '').trim();
  if (!compId) return toast(t('zatca.needCompId'), true);
  if (!z.csid.trim() || !z.csidSecret?.trim()) return toast(t('zatca.needComplianceCreds'), true);
  const r = await issueProductionCsid(z, compId, z.csid, z.csidSecret);
  if (!r.ok || !r.binarySecurityToken) {
    return toast(`${t('zatca.failed')}: ${r.message}`, true);
  }
  const csidEl = document.getElementById('z-csid') as HTMLTextAreaElement | null;
  if (csidEl) csidEl.value = r.binarySecurityToken;
  const secEl = document.getElementById('z-secret') as HTMLInputElement | null;
  if (secEl && r.secret) secEl.value = r.secret;
  toast(t('zatca.productionDone'));
}

/** معاينة رمز QR لفاتورة تجريبية — للتحقق قبل الطباعة */
export async function showZatcaQr(): Promise<void> {
  const z = readZatcaForm();
  if (!z.vatNumber.trim() || !z.sellerName.trim()) {
    return toast(state.settings.lang === 'en' ? 'Enter seller name and VAT number first' : 'أدخل اسم المنشأة والرقم الضريبي أولاً', true);
  }
  const { formatNo } = await import('../counter');
  const day = today();
  const sample: Invoice = {
    no: formatNo(state.settings.prefix, state.settings.digits, 1, day),
    uuid: '00000000-0000-4000-8000-000000000000',
    ts: new Date().toISOString(),
    lines: [],
    pay: 'cash',
    total: 3200,
    net: 2783,
    vat: 417,
    cost: 0,
    mode: 'incl',
  };
  const payload = zatcaQr(sample, z);
  const img = await QRCode.toDataURL(payload, { width: 220, margin: 1 });
  modal({
    title: t('zatca.qrPreview'),
    body: `<div style="text-align:center"><img alt="QR" src="${img}" style="width:220px;height:220px;image-rendering:pixelated"></div>
      <p class="muted" style="direction:ltr;text-align:left">${esc(zatcaQrPlain(sample, z))}</p>
      <p class="muted">${esc(t('zatca.qrHint'))}</p>`,
    okLabel: t('common.close'),
    onOk: () => closeModal(),
  });
}
