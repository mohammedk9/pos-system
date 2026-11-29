import { Invoice, Line, ZatcaConfig, money, saudiStamp, uuid } from '../store';

/**
 * مضيف الهيئة الموثّق في مواصفات OpenAPI المنشورة في بوابة المطورين
 * (`servers[].url` في كل ملفات المواصفة):
 *   sandbox:    <host>/developer-portal
 *   production: <host>/core
 * ملاحظة: المضيف بـ fatoora (بفتح التاء وواو) وليس fatura.
 */
export const ZATCA_HOST = 'https://gw-fatoora.zatca.gov.sa/e-invoicing';

/** نقاط النهاية الرسمية — Reporting للفاتورة المبسطة (B2C) */
export const ZATCA_ENDPOINTS = {
  sandbox: `${ZATCA_HOST}/developer-portal/invoices/reporting/single`,
  // لم أتمكن من التحقق من مسار الإنتاج بمصدر رسمي مباشر؛ مبني على جدول البيئات.
  production: `${ZATCA_HOST}/core/invoices/reporting/single`,
} as const;

/** v1 (الفاتورة المبسطة) = 388 */
const DOC_TYPE_SIMPLIFIED = '388';

/** إصدار الواجهة الذي تطلبه الهيئة؛ أي قيمة غير V2 تُرجع 406. */
const ACCEPT_VERSION = 'V2';

export interface ZatcaLine {
  description: string;
  quantity: number;
  /** سعر الوحدة قبل الضريبة (BT-146) */
  unitPrice: number;
  discount: number;
  taxPercent: number;
  /** قيمة السطر قبل الضريبة (BT-131) */
  total: number;
  /** ضريبة السطر (KSA-11) */
  taxAmount: number;
  /** قيمة السطر شاملة الضريبة (KSA-12) */
  totalWithTax: number;
}

export interface ZatcaPayload {
  invoiceNumber: string;
  uuid: string;
  documentType: string;
  /** YYYY-MM-DD بالتوقيت المحلي السعودي */
  issueDate: string;
  /** HH:mm:ss بالتوقيت المحلي السعودي */
  issueTime: string;
  dueDate: string;
  seller: { name: string; identifier: string; category: string };
  buyer: { name: string; identifier: string };
  invoiceLines: ZatcaLine[];
  /** قبل الضريبة (BT-109) */
  taxExclusiveAmount: number;
  taxTotal: { taxAmount: number; percent: number }[];
  totalAmount: number;
  totalDiscount: number;
  totalTaxAmount: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
/**
 * يوزّع مبلغاً (بالهللات) على أوزان بلا فقدان تقريب:
 * آخر سطر يستلم الباقي، فيبقى المجموع مطابقاً تماماً.
 */
function allocate(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum) return weights.map(() => 0);
  let acc = 0;
  return weights.map((w, i) => {
    if (i === weights.length - 1) return total - acc;
    const part = Math.round((total * w) / sum);
    acc += part;
    return part;
  });
}

/**
 * يحوّل فاتورة التطبيق إلى حمولة الهيئة.
 *
 * الوضع الضريبي يحدد من أين تأتي قيمة السطر:
 *  - `incl`: السعر شامل الضريبة → قبل الضريبة = الإجمالي − الضريبة.
 *  - `add` : السعر قبل الضريبة → الإجمالي = قبل الضريبة + الضريبة.
 *  - `none`: لا ضريبة.
 * في كل الحالات مجموع الأسطر يطابق إجمالي الفاتورة بالضبط.
 *
 * المبالغ بالريال (لا هللة) لأن مستند الهيئة بالريال.
 */
export function toPayload(inv: Invoice, z: ZatcaConfig, at: Date = new Date(inv.ts)): ZatcaPayload {
  const gross = inv.lines.map((l: Line) => l.qty * l.price);
  let nets: number[];
  let totals: number[];
  if (inv.mode === 'incl') {
    // السعر شامل: الإجمالي معروف، والصافي يُوزّع ثم تُشتق الضريبة
    totals = gross;
    nets = allocate(inv.net, gross);
  } else if (inv.mode === 'add') {
    // السعر قبل الضريبة: الصافي معروف، والإجمالي يُوزّع
    nets = gross;
    totals = allocate(inv.total, gross);
  } else {
    nets = gross;
    totals = gross;
  }

  const lines: ZatcaLine[] = inv.lines.map((l: Line, i) => {
    const net = nets[i];
    const total = totals[i];
    return {
      description: l.nameAr || l.nameEn,
      quantity: l.qty,
      unitPrice: r2(net / l.qty / 100),
      discount: 0,
      taxPercent: inv.mode === 'none' ? 0 : 15,
      total: r2(net / 100),
      taxAmount: r2((total - net) / 100),
      totalWithTax: r2(total / 100),
    };
  });

  const stamp = saudiStamp(at);
  return {
    invoiceNumber: inv.no,
    uuid: inv.uuid || uuid(),
    documentType: DOC_TYPE_SIMPLIFIED,
    issueDate: stamp.date,
    issueTime: stamp.time,
    dueDate: stamp.date,
    seller: {
      name: z.sellerName || 'Seller',
      identifier: z.vatNumber || z.sellerUuid,
      category: 'S',
    },
    buyer: { name: 'Customer', identifier: 'Customer' },
    invoiceLines: lines,
    taxExclusiveAmount: r2(inv.net / 100),
    taxTotal: inv.mode === 'none' ? [] : [{ taxAmount: r2(inv.vat / 100), percent: 15 }],
    totalAmount: r2(inv.total / 100),
    totalDiscount: 0,
    totalTaxAmount: r2(inv.vat / 100),
  };
}

export interface ZatcaResult {
  ok: boolean;
  message: string;
  reference?: string;
  /** رد الهيئة كما هو (للتشخيص) */
  raw?: string;
  /** لم تُجرَ محاولة إرسال: المستند غير موقّع بعد (المرحلة الثانية) */
  pending?: boolean;
}

/**
 * ترميز base64 لسلسلة UTF-8.
 * بديل `unescape(encodeURIComponent(x))` — كلتاهما مهجورتان، وTextEncoder
 * هي الطريقة القياسية.
 */
export function toBase64(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/**
 * ترجمة رد الهيئة إلى رسالة مفهومة.
 * الهيئة تُرجع validationResults { status, errorMessages } — نرفع أوّل خطأ.
 */
function describeResponse(status: number, text: string): string {
  let detail = text.slice(0, 300);
  try {
    const body = JSON.parse(text) as {
      validationResults?: {
        status?: string;
        errorMessages?: { message?: string; code?: string }[];
        erroMessages?: { message?: string; code?: string }[];
      };
      reportingStatus?: string;
      errors?: { message?: string; code?: string }[];
    };
    const vr = body.validationResults;
    const first = [...(vr?.errorMessages ?? []), ...(vr?.erroMessages ?? []), ...(body.errors ?? [])][0];
    if (first?.message) detail = `${first.message}${first.code ? ` (${first.code})` : ''}`;
    else if (vr?.status) detail = `validationResults.status = ${vr.status}`;
    else if (body.reportingStatus) detail = `reportingStatus = ${body.reportingStatus}`;
  } catch {
    /* رد غير JSON: نعرض النص كما هو */
  }
  // 406 = Accept-Version ليس V2 — الأكثر شيوعاً عند ربط جديد
  const hint = status === 406 ? ' (تحقق من الترويسة Accept-Version: V2)' : '';
  return `${status}: ${detail}${hint}`;
}

/**
 * يرسل فاتورة مبسّطة إلى الهيئة عبر `/invoices/reporting/single`.
 *
 * الهيئة تطلب جسم `{ invoiceHash, uuid, invoice }` حيث `invoice` مستند
 * UBL 2.1 موقّع رقمياً بترميز base64. هذا التطبيق لا يولّد XML ولا يوقّع،
 * لذلك نتحقق من وجود المستند الموقّع أولاً ونرفض بوضوح بدونه.
 */
export async function reportInvoice(inv: Invoice, z: ZatcaConfig): Promise<ZatcaResult> {
  if (z.env === 'off') return { ok: false, message: 'الربط متوقف' };
  if (!inv.signedXml || !inv.invoiceHash) {
    return {
      ok: false,
      pending: true,
      message: 'لا يوجد مستند UBL 2.1 موقّع للفاتورة — الإرسال يتطلب invoiceHash + XML بترميز base64',
    };
  }
  if (!z.csid.trim() || !z.csidSecret?.trim()) {
    return { ok: false, message: 'يلزم binarySecurityToken والسر (secret) الصادران من الهيئة' };
  }

  const url = ZATCA_ENDPOINTS[z.env === 'sandbox' ? 'sandbox' : 'production'];
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'Accept-Version': ACCEPT_VERSION,
    // 0 = إبلاغ (reporting)، 1 = اعتماد (clearance)
    'Clearance-Status': '0',
    'Accept-Language': 'ar',
    Authorization: authHeader(z),
  };

  const body = JSON.stringify({
    invoiceHash: inv.invoiceHash,
    uuid: inv.uuid,
    invoice: inv.signedXml, // base64 لـ XML
  });

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30_000);
  try {
    const res = await fetch(url, { method: 'POST', headers, body, signal: ctrl.signal });
    const text = await res.text();
    if (!res.ok) return { ok: false, message: describeResponse(res.status, text), raw: text };

    // 200/202: نتحقق من الحالة الفعلية لا من كود HTTP وحده
    try {
      const parsed = JSON.parse(text) as { reportingStatus?: string };
      if (parsed.reportingStatus && parsed.reportingStatus !== 'REPORTED') {
        return { ok: false, message: describeResponse(res.status, text), raw: text };
      }
    } catch {
      /* رد غير JSON مع 2xx: نعتبره نجاحاً ونحفظ النص */
    }
    return { ok: true, message: text.slice(0, 300) || 'OK', raw: text };
  } catch (e) {
    const msg = (e as Error).name === 'AbortError' ? 'انتهت المهلة (30 ثانية)' : (e as Error).message || 'network error';
    return { ok: false, message: msg };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * فحص اتصال بالبوابة: يرسل طلباً خالي الجسم ليميّز ثلاث حالات —
 *  - وصلنا إلى البوابة (أي حالة HTTP، حتى 401/400) → CORS محلول.
 *  - TypeError من fetch → الطلب لم يغادر المتصفح (حجب CORS) → يجب APK.
 *  - مهلة → مشكلة شبكة.
 * لا يُغيّر أي شيء في الهيئة: الجسم فارغ ولا يُحفظ كفاتورة.
 */
export async function probeGateway(z: ZatcaConfig): Promise<ZatcaResult> {
  const url = ZATCA_ENDPOINTS[z.env === 'sandbox' ? 'sandbox' : 'production'];
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Accept-Version': ACCEPT_VERSION,
    'Clearance-Status': '0',
    'Accept-Language': 'ar',
  };
  if (z.csid.trim() && z.csidSecret?.trim()) headers.Authorization = authHeader(z);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ invoiceHash: '', uuid: uuid(), invoice: '' }),
      signal: ctrl.signal,
    });
    const text = await res.text();
    let message: string;
    if (res.status === 401 || res.status === 403)
      message = `البوابة استجابت (401/403 مصادقة): التحقق من البيانات وصل للهيئة${z.csid.trim() ? ' — تأكد من binarySecurityToken والسر' : ' (بلا بيانات مصادقة، 401 متوقع)'}`;
    else if (res.status === 406) message = `البوابة استجابت: 406 — ترويسة Accept-Version غير مقبولة`;
    else if (res.status >= 200 && res.status < 300) message = `البوابة استجابت بالقبول (${res.status})`;
    else message = `البوابة استجابت (${res.status}) ورفضت الطلب الخالي — الاتصال يعمل`;
    return { ok: true, message, raw: text };
  } catch (e) {
    const err = e as Error;
    if (err.name === 'AbortError') return { ok: false, message: 'انتهت مهلة الفحص (15 ثانية) — تحقق من الشبكة' };
    return {
      ok: false,
      message: `لم يغادر الطلب المتصفح (${err.message}) — حجب CORS؛ شغّل الفحص داخل APK حيث يمر عبر الجسر الأصلي`,
    };
  } finally {
    clearTimeout(timer);
  }
}

/** مصادقة Basic كما توثّقها الهيئة: base64(binarySecurityToken:secret) — المفتاح الخاص لا يُرسل. */
export function authHeader(z: ZatcaConfig): string {
  return `Basic ${toBase64(`${z.csid.trim()}:${(z.csidSecret ?? '').trim()}`)}`;
}

/** وصف مختصر للحالة — يُعرض في سجل الفواتير */
export const zatcaBadge = (inv: Invoice): string => {
  if (inv.zatca === 'sent') return 'تم الإرسال للهيئة';
  if (inv.zatca === 'failed') return 'فشل الإرسال';
  return 'لم تُرسل';
};

export const zatcaSummary = (inv: Invoice) => `${inv.no} · ${money(inv.total)}`;