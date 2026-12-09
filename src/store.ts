import { Preferences } from '@capacitor/preferences';
import type { VatMode } from './vat';
import { EMPTY_SECRETS, loadSecrets, saveSecrets, type SecretFields } from './secrets';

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
  /** ملاحظة إضافية حرة تظهر على الفاتورة عند الحاجة (اسم زبون/طلب خاص…) */
  extraNote?: string;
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
  /** باركود تسويقي ثابت لكل الفواتير (لا علاقة له ببيانات الفاتورة) */
  showPromoQR: boolean;
  promoQrUrl: string; // محتوى الباركود التسويقي (رابط/نص ثابت)
  promoQrText: string; // نص اختياري تحت الباركود التسويقي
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

/** افتراضيات كل مزوّد: قاعدة الاتصال ونموذج مثال — تُستخدم عند التبديل وترحيل الإعدادات القديمة */
export const PROVIDER_PRESETS: Record<Exclude<AIProvider, 'off'>, { endpoint: string; model: string }> = {
  ollama: { endpoint: 'http://localhost:11434', model: 'llama3.2' },
  openai: { endpoint: 'https://api.openai.com', model: 'gpt-4o-mini' },
  claude: { endpoint: 'https://api.anthropic.com', model: 'claude-sonnet-4-5' },
  openrouter: { endpoint: 'https://openrouter.ai', model: 'openai/gpt-4o-mini' },
  custom: { endpoint: '', model: '' },
};

/** افتراضيات مزوّد (off → افتراضيات Ollama، أي الحالة الافتراضية) */
export function providerPreset(p: AIProvider): { endpoint: string; model: string } {
  return p === 'off' ? PROVIDER_PRESETS.ollama : PROVIDER_PRESETS[p];
}

const normEp = (e?: string): string => (e ?? '').trim().replace(/\/+$/, '').toLowerCase();

/** هل العنوان/النموذج ما يزالان افتراضيَّي أي مزوّد (لم يخصّصهما المستخدم)؟ */
export function presetMatch(endpoint?: string, model?: string): { endpoint: boolean; model: boolean } {
  const ep = normEp(endpoint);
  const md = (model ?? '').trim().toLowerCase();
  const all = Object.values(PROVIDER_PRESETS);
  return {
    endpoint: !!ep && all.some((p) => normEp(p.endpoint) === ep),
    model: !!md && all.some((p) => !!p.model && p.model.trim().toLowerCase() === md),
  };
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
  showPromoQR: false,
  promoQrUrl: '',
  promoQrText: '',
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

/** تنسيق موحّد لكل المبالغ في التقارير: ريال بفاصل آلاف وخانتين عشريتين + العملة */
export const money = (h: number): string => {
  const v = (Number.isFinite(h) ? h : 0) / 100;
  const sign = v < 0 ? '-' : '';
  const abs = Math.abs(v);
  const grouped = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs);
  return `${sign}${grouped} ${CUR}`;
};
/** قيمة مالية صريحة وصفية للمخططات/العناوين — نفس منطق money دون أي التباس */
export const riyals = (h: number): string => money(h);

/**
 * صيغة مختصرة فوق أعمدة المخططات: ريال بلا خانات عشرية زائدة وفاصل آلاف،
 * مثال: 12000 هللة ← «120 ر.س». القيمة الكاملة تبقى في تلميح المخطط عبر money().
 */
export const moneyShort = (h: number): string => {
  const v = (Number.isFinite(h) ? h : 0) / 100;
  const sign = v < 0 ? '-' : '';
  const grouped = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: Number.isInteger(Math.abs(v)) ? 0 : 2,
  }).format(Math.abs(v));
  return `${sign}${grouped} ${CUR}`;
};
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
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

/** مفاتيح التخزين كلها (للتصدير/الترحيل) */
export async function allKeys(): Promise<string[]> {
  const { keys } = await Preferences.keys();
  return keys;
}

/** حذف مفتاح من التخزين (للترحيل: إزالة مصفوفة اليوم القديمة بعد نقلها) */
export async function removeKey(key: string): Promise<void> {
  const remove = (Preferences as unknown as { remove?: (o: { key: string }) => Promise<void> }).remove;
  if (typeof remove === 'function') await remove.call(Preferences, { key });
}

export const save = (key: string, v: unknown) => Preferences.set({ key, value: JSON.stringify(v) });

export const invKey = (day = today()) => `inv:${day}`;
export const expKey = (day = today()) => `exp:${day}`;
export const counterKey = (day = today()) => `counter:${day}`;

/* ============ تخزين الفواتير (وثيقة لكل فاتورة + فهرس أيام) ============ */

/** مفتاح وثيقة الفاتورة الواحدة */
export const invDocKey = (uuid: string) => `invd:${uuid}`;
/** مفتاح فهرس يوم: قائمة uuids فواتير ذلك اليوم (مرتبة زمنياً) */
export const invIndexKey = (day: string) => `invidx:${day}`;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** يوم الفاتورة من طابعها الزمني (YYYY-MM-DD محلي) */
export function invoiceDay(inv: Invoice): string {
  const d = inv.ts ? new Date(inv.ts) : new Date();
  return Number.isFinite(d.getTime()) ? dayKey(d) : inv.ts?.slice(0, 10) || today();
}

/** قراءة مصفوفة اليوم القديمة (قبل الترحيل) إن وُجدت */
async function readLegacyDay(day: string): Promise<Invoice[]> {
  const raw = await load<unknown>(invKey(day), null);
  return Array.isArray(raw) ? (raw as Invoice[]) : [];
}

/**
 * ترحيل يوم قديم (مصفوفة واحدة `inv:<day>`) إلى وثائق منفصلة + فهرس، مرة واحدة.
 * آمن لإعادة التشغيل: عند اكتمال الفهرس لا يفعل شيئاً.
 */
export async function migrateDayInvoices(day: string): Promise<void> {
  if (!DAY_RE.test(day)) return;
  const idx = await load<string[]>(invIndexKey(day), []);
  const legacy = await readLegacyDay(day);
  if (!legacy.length) return;
  const have = new Set(idx);
  for (const inv of legacy) {
    if (!inv?.uuid) continue;
    await save(invDocKey(inv.uuid), inv);
    if (!have.has(inv.uuid)) {
      idx.push(inv.uuid);
      have.add(inv.uuid);
    }
  }
  idx.sort();
  await save(invIndexKey(day), [...new Set(idx)]);
  await removeKey(invKey(day));
}

/** حفظ فاتورة واحدة (وثيقة + تحديث فهرس يومها) — كتابة واحدة صغيرة بدل إعادة كتابة اليوم كله */
export async function saveInvoice(inv: Invoice): Promise<void> {
  const day = invoiceDay(inv);
  await save(invDocKey(inv.uuid), inv);
  const idx = await load<string[]>(invIndexKey(day), []);
  if (!idx.includes(inv.uuid)) {
    idx.push(inv.uuid);
    idx.sort();
    await save(invIndexKey(day), idx);
  }
}

/** حذف فاتورة واحدة من التخزين (التراجع عن البيع) */
export async function deleteInvoice(inv: Invoice): Promise<void> {
  const day = invoiceDay(inv);
  const idx = (await load<string[]>(invIndexKey(day), [])).filter((u) => u !== inv.uuid);
  await save(invIndexKey(day), idx);
  await removeKey(invDocKey(inv.uuid));
}

/** تحميل فواتير يوم واحد من الفهرس الجديد (مع ترحيل تلقائي للقديم عند أول قراءة) */
export async function loadDayInvoices(day: string): Promise<Invoice[]> {
  await migrateDayInvoices(day);
  const idx = await load<string[]>(invIndexKey(day), []);
  const out: Invoice[] = [];
  for (const u of idx) {
    const inv = await load<Invoice | null>(invDocKey(u), null);
    if (inv) out.push(inv);
  }
  return out;
}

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

/**
 * ترحيل إعدادات AI المحفوظة: مزوّد سحابي عالق بقاعدة Ollama الافتراضية (أو نموذج llama3.2)
 * يُصحَّح إلى افتراضيات مزوّده، مع بقاء المفتاح وبقية القيم كما هي.
 */
export function migrateAI(raw: Partial<AIConfig> | undefined): AIConfig {
  const ai: AIConfig = { ...DEFAULT_SETTINGS.ai, ...(raw ?? {}) };
  const preset = PROVIDER_PRESETS[ai.provider === 'off' ? 'ollama' : ai.provider];
  const m = presetMatch(ai.endpoint, ai.model);
  if (m.endpoint && preset.endpoint) ai.endpoint = preset.endpoint;
  if (m.model && preset.model) ai.model = preset.model;
  return ai;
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
    ai: migrateAI(r.ai),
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

/** استخراج الأسرار من الإعدادات (تُحفظ منفصلة مشفّرة، لا داخل وثيقة cfg) */
export function extractSecrets(s: Settings): SecretFields {
  return {
    aiKey: s.ai.key ?? '',
    zatcaCsid: s.zatca.csid ?? '',
    zatcaPrivateKey: s.zatca.privateKey ?? '',
    zatcaOtp: s.zatca.otp ?? '',
    zatcaCsidSecret: s.zatca.csidSecret ?? '',
    supabasePassword: s.integration.password ?? '',
  };
}

/** حقن الأسرار في الإعدادات وتفريغ أي بقايا نصية داخل cfg */
export function applySecrets(s: Settings, sec: SecretFields): Settings {
  s.ai.key = sec.aiKey ?? '';
  s.zatca.csid = sec.zatcaCsid ?? '';
  s.zatca.privateKey = sec.zatcaPrivateKey ?? '';
  s.zatca.otp = sec.zatcaOtp ?? '';
  s.zatca.csidSecret = sec.zatcaCsidSecret ?? '';
  s.integration.password = sec.supabasePassword ?? '';
  return s;
}

/** نسخة آمنة من الإعدادات بلا أي أسرار — تُستخدم في النسخ الاحتياطية */
export function stripSecrets(s: Settings): Settings {
  const copy: Settings = JSON.parse(JSON.stringify(s)) as Settings;
  applySecrets(copy, EMPTY_SECRETS);
  return copy;
}

/**
 * حفظ الإعدادات: الأسرار تُخزّن مشفّرة منفصلة (`secrets:v1:data`)،
 * ووثيقة `cfg` تحفظ بقية الإعدادات فقط (بلا مفتاح ذكاء/شهادة/كلمة سر).
 */
export async function saveSettings(s: Settings): Promise<void> {
  await saveSecrets(extractSecrets(s));
  await save('cfg', stripSecrets(s));
}

export async function loadSettings(): Promise<Settings> {
  const merged = mergeSettings(await load<unknown>('cfg', null));
  const sec = await loadSecrets();
  // ترحيل: أسرار قديمة نصية داخل cfg (إن وُجدت ولم توجد في المخزن المشفّر) تُنقل إليه
  const hasStored = Object.values(sec).some((v) => !!v);
  const inline = extractSecrets(merged);
  const hasInline = Object.values(inline).some((v) => !!v);
  if (!hasStored && hasInline) {
    applySecrets(merged, inline);
    await saveSettings(merged);
    return merged;
  }
  // المخزن المشفّر هو المرجع؛ الأسرار النصية داخل cfg تُتجاهل بعد الترحيل
  applySecrets(merged, sec);
  return merged;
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