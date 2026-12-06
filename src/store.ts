import { Preferences } from '@capacitor/preferences';
import type { VatMode } from './vat';

export type Lang = 'ar' | 'en';
export type PayKind = 'cash' | 'card';

/** رمز العملة — الريال السعودي */
let CUR = 'ر.س';

/** كل المبالغ بالهللات (1 ريال = 100 هللة). */
export interface Product {
  id: number;
  nameAr: string;
  nameEn: string;
  price: number; // سعر البيع
  cost: number; // سعر التكلفة
  category: string;
  barcode: string;
  active: boolean; // false = مؤرشف (لا يظهر في البيع)
  stock: number; // كمية المخزون الحالية (0 = غير متتبَّع/نفدت)
}

export interface Line {
  id: number;
  nameAr: string;
  nameEn: string;
  qty: number;
  price: number;
  cost: number; // تكلفة الوحدة لحظة البيع (snapshot)
}

export interface Invoice {
  no: string;
  /** الرقم المميز (UUID) لكل فاتورة — مطلوب للهيئة */
  uuid: string;
  ts: string;
  lines: Line[];
  total: number;
  net: number;
  vat: number;
  cost: number; // إجمالي تكلفة البضاعة
  mode: VatMode;
  pay: PayKind;
  /** حالة الإرسال للهيئة: لم تُرسل / بانتظار التوقيع / تم الإرسال / فشل */
  zatca?: 'none' | 'pending' | 'sent' | 'failed';
  /** رسالة الهيئة عند الإرسال */
  zatcaMsg?: string;
  /** الخصم المطبّق (بالهللات) واسم العرض */
  discount?: number;
  offerName?: string;
  /** رقم الطلب في تطبيق الانتظار (Supabase) لربط الفاتورة — إن وُجد */
  supabaseNumber?: string;
  /** رقم الفاتورة في الهيئة (إن أعادت واحداً) */
  zatcaNo?: string;
  /** مستند UBL 2.1 الموقّع بترميز base64 — يُنتج عند تفعيل التوقيع */
  signedXml?: string;
  /** تجزئة SHA-256 للمستند (base64) */
  invoiceHash?: string;
  /** ملغاة (Void): لا تُحتسب في التقارير ويُعاد مخزونها */
  voided?: boolean;
  /** سبب/وقت الإلغاء */
  voidReason?: string;
  voidAt?: string;
  /** سلسلة الهاش: عدّاد الفواتير المتسلسل (ICV) وهاش السابقة (PIH) */
  icv?: number;
  pih?: string;
  /** توقيع ECDSA على هاش الفاتورة (base64) والمفتاح العام SPKI (للـ QR) */
  signature?: string;
  publicKeyDerB64?: string;
  /** نوع المستند: 388 مبسطة B2C (افتراضي) / 380 قياسية B2B */
  docType?: string;
  /** بيانات المشتري لـ B2B clearance (عند توفرها) */
  buyerName?: string;
  buyerVat?: string;
}

/** خيارات سلوك المخزون */
export interface StockConfig {
  /** تتبّع المخزون وخصمه عند البيع */
  track: boolean;
  /** السماح بالبيع فوق المتاح عند التتبّع */
  allowOversell: boolean;
  /** حد التنبيه: كمية ≤ هذا الحد تُعدّ منخفضة */
  lowAt: number;
}

export interface Expense {
  id: number;
  ts: string;
  note: string;
  amount: number;
}

export type Template = 'classic' | 'modern' | 'minimal' | 'thermal';
export type ReceiptLang = 'ar' | 'en' | 'both';
export type QrMode = 'invoice' | 'url';

/** أنواع العروض */
export type OfferType = 'percent' | 'fixed' | 'bundle' | 'happyHour';

/** عرض ترويجي قابل للتفعيل/التعطيل */
export interface Offer {
  id: string;
  nameAr: string;
  nameEn: string;
  type: OfferType;
  /** percent: 0..100 | fixed: مبلغ بالهللات | bundle: سعر الحزمة بالهللات | happyHour: نسبة الخصم */
  value: number;
  /** الأصناف التي ينطبق عليها (فارغ = كل الأصناف) */
  productIds: number[];
  /** للعرض من نوع bundle: الصنف المجاني/المخفّض */
  bundleId?: number;
  /** أيام الأسبوع (0=الأحد .. 6=السبت) — فارغ = كل الأيام */
  days: number[];
  /** نافذة زمنية HH:MM (اختياري) */
  from?: string;
  to?: string;
  active: boolean;
  createdAt: string;
}

export interface ReceiptConfig {
  storeName: string;
  storeNameEn: string;
  subtitle: string;
  subtitleEn: string;
  phone: string;
  taxNumber: string;
  address: string;
  logo: string; // dataURL
  logoWidth: number; // 120..420
  showLogo: boolean;
  headerNote: string; // نص أسفل الشعار
  footerNote: string; // نص أسفل الورقة
  showQR: boolean;
  qrMode: QrMode;
  qrUrl: string; // يُستخدم عندما qrMode = url
  template: Template;
  lang: ReceiptLang;
  fontScale: number; // 0.8 .. 1.4
  copies: 1 | 2;
  showDate: boolean;
  showPay: boolean;
  employee: string; // اسم الموظف (الكاشير)
  pos: string; // اسم/رقم نقطة البيع
}

export type ZatcaEnv = 'off' | 'sandbox' | 'production';

/** إعدادات الربط مع هيئة الزكاة والضريبة (الفاتورة الإلكترونية) */
export interface ZatcaConfig {
  env: ZatcaEnv;
  /** CSID (binarySecurityToken) كما صدر من الهيئة — يُستخدم حرفياً في Basic auth */
  csid: string;
  /** مفتاح الخصوصي المقابل للشهادة (PEM) */
  privateKey: string;
  /** OTP من بوابة المطورين (لبيئة sandbox) */
  otp: string;
  /** السر (secret) الصادر من الهيئة مع CSID — يُستخدم في Basic auth */
  csidSecret?: string;
  /** الرقم المميز للمنشأة (UUID) — إن وُجد */
  sellerUuid: string;
  /** الاسم المسجل في الهيئة */
  sellerName: string;
  /** الرقم الضريبي للمنشأة */
  vatNumber: string;
  /** بيانات عنوان البائع لـ UBL (اختيارية) */
  street?: string;
  building?: string;
  city?: string;
  district?: string;
  postal?: string;
  /** السجل التجاري (CRN) — اختياري */
  crn?: string;
  /** وضع الإرسال: 0 إبلاغ B2C، 1 اعتماد B2B clearance — الافتراضي 0 */
  clearance?: boolean;
  /** معرّف طلب الامتثال (requestID) — لاستبدال CSID الإنتاج لاحقاً */
  complianceRequestId?: string;
}

export type AIProvider = 'off' | 'ollama' | 'openai' | 'claude' | 'openrouter' | 'custom';

/** إعدادات ربط تطبيق الانتظار (Supabase) — بيانات على الجهاز فقط */
export interface IntegrationConfig {
  enabled: boolean;
  url: string;
  anonKey: string;
  email: string;
  password: string;
  pollSeconds: number;
  createOnInvoice: boolean;
  /** استلام الطلبات الجديدة من البرنامج الآخر في الخلفية (حتى خارج تبويب الطلبات) */
  receiveOrders: boolean;
  /** (مهمل) الطباعة يدوية بعد قبول الموظف — لم تعد تلقائية عند الاستلام */
  autoPrint: boolean;
  /** طباعة نسخة الكاشير الصغيرة مع فاتورة الطلب */
  printCashierCopy: boolean;
}

export interface AIConfig {
  provider: AIProvider;
  endpoint: string;
  model: string;
  key: string;
  temperature: number;
  /** حقول إضافية اختيارية تظهر لبعض المزودين (تُستخدم حيث يلزم) */
  orgId?: string;
  region?: string;
  maxTokens?: number;
}

/** أهداف المبيعات (بالهللات، 0 = بلا هدف) */
export interface GoalsConfig {
  daily: number;
  weekly: number;
  monthly: number;
}

export interface Settings {
  ip: string;
  port: number;
  vat: VatMode;
  lang: Lang;
  prefix: string;
  digits: number;
  receipt: ReceiptConfig;
  ai: AIConfig;
  zatca: ZatcaConfig;
  offers: Offer[];
  integration: IntegrationConfig;
  stock: StockConfig;
  goals: GoalsConfig;
}

export const DEFAULT_ZATCA: ZatcaConfig = {
  env: 'off',
  csid: '',
  privateKey: '',
  otp: '',
  sellerUuid: '',
  sellerName: '',
  vatNumber: '',
};

export const DEFAULT_RECEIPT: ReceiptConfig = {
  storeName: 'مقهى القهوة المختصة',
  storeNameEn: 'Specialty Coffee House',
  subtitle: 'قهوة مختصة',
  subtitleEn: 'Specialty Coffee',
  phone: '',
  taxNumber: '',
  address: '',
  logo: '',
  logoWidth: 380,
  showLogo: true,
  headerNote: '',
  footerNote: '',
  showQR: false,
  qrMode: 'invoice',
  qrUrl: '',
  template: 'thermal',
  lang: 'ar',
  fontScale: 1,
  copies: 2,
  showDate: true,
  showPay: true,
  employee: '',
  pos: '1',
};

export const DEFAULT_SETTINGS: Settings = {
  ip: '',
  port: 9100,
  vat: 'none',
  lang: 'ar',
  prefix: 'INV-',
  digits: 6,
  receipt: DEFAULT_RECEIPT,
  ai: { provider: 'off', endpoint: 'http://localhost:11434', model: 'llama3.2', key: '', temperature: 0.4 },
  zatca: DEFAULT_ZATCA,
  offers: [],
  integration: { enabled: false, url: '', anonKey: '', email: '', password: '', pollSeconds: 7, createOnInvoice: false, receiveOrders: true, autoPrint: false, printCashierCopy: true },
  stock: { track: true, allowOversell: false, lowAt: 5 },
  goals: { daily: 0, weekly: 0, monthly: 0 },
};

export const money = (h: number) => `${(h / 100).toFixed(2)} ${CUR}`;
export const setCurrency = (lang: Lang) => {
  CUR = lang === 'en' ? 'SAR' : 'ر.س';
};
export const dayKey = (d = new Date()) => d.toLocaleDateString('en-CA'); // YYYY-MM-DD محلي
export const today = () => dayKey();

/**
 * الوقت بالتوقيت المحلي السعودي (UTC+3، بلا توقيت صيفي).
 * الهيئة تقرأ طابعاً زمنياً بلا لاحقة كوقت سعودي محلي، لذلك نحوّله صراحةً
 * بدل الاعتماد على منطقة الجهاز.
 */
export function saudiStamp(d = new Date()): { date: string; time: string; iso: string } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Riyadh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  const hour = get('hour') === '24' ? '00' : get('hour'); // بعض المحركات تعطي 24 عند منتصف الليل
  const date = `${get('year')}-${get('month')}-${get('day')}`;
  const time = `${hour}:${get('minute')}:${get('second')}`;
  return { date, time, iso: `${date}T${time}` };
}

export async function load<T>(key: string, fallback: T): Promise<T> {
  const { value } = await Preferences.get({ key });
  try {
    return value ? (JSON.parse(value) as T) : fallback;
  } catch {
    return fallback;
  }
}

export const save = (key: string, v: unknown) => Preferences.set({ key, value: JSON.stringify(v) });

export const invKey = (day = today()) => `inv:${day}`;
export const expKey = (day = today()) => `exp:${day}`;
export const counterKey = (day = today()) => `counter:${day}`;

/** ترحيل بيانات الإصدار الأول: name → nameAr/nameEn */
export function migrateProducts(raw: unknown): Product[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((p: Record<string, unknown>) => {
    const name = String(p.nameAr ?? p.name ?? '');
    return {
      id: Number(p.id ?? Date.now()),
      nameAr: name,
      nameEn: String(p.nameEn ?? ''),
      price: Number(p.price ?? 0),
      cost: Number(p.cost ?? 0),
      category: String(p.category ?? ''),
      barcode: String(p.barcode ?? ''),
      active: p.active !== false,
      stock: Math.max(0, Number(p.stock ?? 0)),
    } satisfies Product;
  });
}

/** دمج الإعدادات المحفوظة مع الافتراضيات (آمن مع مفاتيح ناقصة). */
export function mergeSettings(raw: unknown): Settings {
  const r = (raw ?? {}) as Partial<Settings>;
  const oldVat = (r as unknown as Record<string, unknown>).vat;
  const vat: VatMode = typeof oldVat === 'boolean' ? (oldVat ? 'incl' : 'none') : (r.vat ?? 'none');
  return {
    ...DEFAULT_SETTINGS,
    ...r,
    vat,
    lang: r.lang === 'en' ? 'en' : 'ar',
    receipt: { ...DEFAULT_RECEIPT, ...(r.receipt ?? {}) },
    ai: { ...DEFAULT_SETTINGS.ai, ...(r.ai ?? {}) },
    zatca: { ...DEFAULT_ZATCA, ...(r.zatca ?? {}) },
    offers: Array.isArray(r.offers) ? r.offers : [],
    integration: { ...DEFAULT_SETTINGS.integration, ...(r.integration ?? {}) },
    stock: { ...DEFAULT_SETTINGS.stock, ...(r.stock ?? {}) },
    goals: { ...DEFAULT_SETTINGS.goals, ...(r.goals ?? {}) },
  };
}

/** يولّد UUID v4 (الرقم المميز) — للاعتماد على crypto عند توفره */
export function uuid(): string {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  // بديل للمتصفحات/البيئات القديمة
  const b = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40; // version 4
  b[8] = (b[8] & 0x3f) | 0x80; // variant
  const h = [...b].map((x) => x.toString(16).padStart(2, '0'));
  return `${h.slice(0, 4).join('')}-${h.slice(4, 6).join('')}-${h.slice(6, 8).join('')}-${h.slice(8, 10).join('')}-${h.slice(10).join('')}`;
}

/** هل الإعدادات مكتملة للإرسال للهيئة؟ */
export function zatcaReady(z: ZatcaConfig): boolean {
  if (z.env === 'off') return false;
  if (!z.csid.trim() || !z.privateKey.trim()) return false;
  if (z.env === 'sandbox' && !z.otp.trim()) return false;
  // الرقم الضريبي مكوّن أساسي (QR + XML) — لا يُرسل بلاه
  if (!z.vatNumber.trim()) return false;
  return true;
}

export async function loadSettings(): Promise<Settings> {
  return mergeSettings(await load<unknown>('cfg', null));
}

/** اسم المنتج حسب اللغة المطلوبة مع الرجوع للاسم الآخر عند الفراغ. */
export function pName(p: { nameAr: string; nameEn: string }, lang: Lang): string {
  const primary = lang === 'en' ? p.nameEn : p.nameAr;
  const fallback = lang === 'en' ? p.nameAr : p.nameEn;
  return (primary || fallback || '').trim();
}

/** اسم الخط في الفاتورة: ar | en | both */
export function lName(l: { nameAr: string; nameEn: string }, mode: ReceiptLang): string {
  if (mode === 'both') {
    const a = l.nameAr.trim();
    const b = l.nameEn.trim();
    if (a && b) return `${a} / ${b}`;
    return a || b;
  }
  return mode === 'en' ? l.nameEn.trim() || l.nameAr.trim() : l.nameAr.trim() || l.nameEn.trim();
}