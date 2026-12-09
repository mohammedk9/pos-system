// عميل ربط تطبيق الانتظار (Supabase) — الكاشير عميل فقط.
// - يستخدم نفس آلية دخول تطبيق الانتظار: signInWithPassword (حساب موظف موجود مسبقاً).
// - لا ينشئ حساباً، ولا يضيف نظام تسجيل للكاشير.
// - outbox محلي لإرسال تغييرات الحالة/الإنشاء عند عودة الشبكة (idempotent).
import type { SupabaseClient } from '@supabase/supabase-js';
import { load, save, uuid, type IntegrationConfig, type Invoice } from '../store';
import { invoiceBusinessDate, invoiceSerial } from '../counter';

export type OrderStatus = 'preparing' | 'ready' | 'cancelled' | 'delivered';

export type OrderSource = 'external' | 'internal';
export type DeliveryType = 'delivery' | 'pickup' | 'car_pickup';

export interface OrderItemDetail {
  name: string;
  quantity: number;
  /** سعر الوحدة بالهللات (0 = غير معروف/خارجي بلا سعر محفوظ) */
  unitPrice: number;
}

export interface Order {
  /** مفتاح فريد للواجهة: ‏external:<number> أو internal:<invoiceNumber> */
  key: string;
  source: OrderSource;
  /** الرقم الكامل المخفي لطلبات الكاشير الداخلية (INV-YYYYMMDD-XXXXXX)، فارغ للخارجية */
  invoiceNumber: string;
  id: string;
  number: string;
  /** اسم العميل للخارجي؛ للفاتورة الداخلية يبقى فارغاً (الفاتورة بلا عميل مسمى) */
  customerName: string;
  phone: string;
  itemName: string;
  quantity: number;
  items: OrderItemDetail[];
  /** إجمالي الفاتورة/الطلب بالهللات (0 = غير معروف) */
  totalHalalas: number;
  payMethod: 'cash' | 'card';
  /** اسم الكاشير صاحب الفاتورة الداخلية (لأغراض العرض الثانوي فقط) */
  cashierName: string;
  deliveryType: DeliveryType;
  lat: number | null;
  lng: number | null;
  mapsUrl: string;
  address: string;
  notes: string;
  status: OrderStatus;
  createdAt: string;
  updatedAt: string;
}

/** مفتاح طلب فريد يجمع المصدرين دون تصادم أرقام (نفس الرقم القصير قد يتكرر بين الجدولين) */
export const orderKeyOf = (source: OrderSource, number: string, invoiceNumber = ''): string =>
  source === 'internal' ? `internal:${invoiceNumber || number}` : `external:${number}`;

const OUTBOX_KEY = 'orders:outbox';

interface Op {
  id: string;
  kind: 'status' | 'create' | 'internal-create' | 'internal-status';
  number: string;
  invoiceNumber?: string;
  businessDate?: string;
  status?: OrderStatus;
  customerName?: string;
  itemName?: string;
  quantity?: number;
  items?: OrderItemDetail[];
  totalHalalas?: number;
  payMethod?: 'cash' | 'card';
  cashierName?: string;
  notes?: string;
  created: string;
}

/* ------------------------------------------------------------------ العميل */

let cached: { key: string; client: SupabaseClient } | null = null;

async function clientOf(cfg: IntegrationConfig): Promise<SupabaseClient> {
  const key = `${cfg.url}|${cfg.anonKey}`;
  if (cached && cached.key === key) return cached.client;
  // تحميل المكتبة عند الحاجة فقط (chunk منفصل) — لا يثقل التطبيق عند الإقلاع
  const { createClient } = await import('@supabase/supabase-js');
  const client = createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'pos.orders.auth' },
  });
  cached = { key, client };
  return client;
}

/** هل الربط مفعّل ومكتمل بما يكفي للاتصال؟ */
export function integrationReady(cfg: IntegrationConfig): boolean {
  return cfg.enabled && !!cfg.url.trim() && !!cfg.anonKey.trim() && !!cfg.email.trim() && !!cfg.password.trim();
}

async function ensureSession(cfg: IntegrationConfig): Promise<SupabaseClient> {
  const db = await clientOf(cfg);
  const { data } = await db.auth.getSession();
  if (data.session) return db;
  const { error } = await db.auth.signInWithPassword({ email: cfg.email.trim(), password: cfg.password });
  if (error) throw new Error(error.message);
  return db;
}

/* --------------------------------------------------------------- الطلبات */

export function normalizeOrderRow(row: Record<string, unknown>, source: OrderSource = 'external'): Order {
  const rawItems = Array.isArray(row.items) ? (row.items as Array<Record<string, unknown>>) : [];
  // أسعار حسب المصدر — لا تحويل مزدوج أبداً:
  // - داخلي (فواتير الكاشير): السعر محفوظ أصلاً بالهللات
  //   (unitPriceHalalas، أو unitPrice القديم الذي كان يُرسل بالهللات) ← يُقرأ كما هو.
  // - خارجي (طلبات المنيو): السعر في Supabase بالريال (unit_price) ← يُضرب في 100 مرة واحدة.
  const items: OrderItemDetail[] = rawItems.map((it) => {
    const halalas =
      source === 'internal'
        ? Number(it.unitPriceHalalas ?? it.unitPrice ?? 0)
        : it.unitPriceHalalas != null
          ? Number(it.unitPriceHalalas)
          : Math.round((Number(it.unitPrice ?? 0) || 0) * 100);
    return {
      name: String(it.name ?? ''),
      quantity: Number(it.quantity ?? 1),
      unitPrice: Math.max(0, Math.round(halalas || 0)),
    };
  });
  const number = String(row.number ?? '');
  const invoiceNumber = source === 'internal' ? String(row.invoiceNumber ?? '') : '';
  const totalHalalas = Math.round(
    (row.totalHalalas != null
      ? Number(row.totalHalalas)
      : (Number(row.totalAmount ?? 0) || 0) * 100) || 0,
  );
  return {
    key: orderKeyOf(source, number, invoiceNumber),
    source,
    invoiceNumber,
    id: String(row.id ?? ''),
    number,
    customerName: String(row.customerName ?? ''),
    phone: String(row.phone ?? ''),
    itemName: String(row.itemName ?? ''),
    quantity: Number(row.quantity ?? items.reduce((s, it) => s + it.quantity, 0) ?? 1),
    items,
    totalHalalas,
    payMethod: row.payMethod === 'card' ? 'card' : 'cash',
    cashierName: String(row.cashierName ?? ''),
    deliveryType:
      source === 'internal'
        ? 'pickup'
        : row.deliveryType === 'pickup'
          ? 'pickup'
          : row.deliveryType === 'car_pickup'
            ? 'car_pickup'
            : 'delivery',
    lat: row.lat == null || row.lat === '' ? null : Number(row.lat),
    lng: row.lng == null || row.lng === '' ? null : Number(row.lng),
    mapsUrl: String(row.mapsUrl ?? ''),
    address: String(row.address ?? ''),
    notes: String(row.notes ?? ''),
    status: (row.status ?? 'preparing') as OrderStatus,
    createdAt: String(row.createdAt ?? ''),
    updatedAt: String(row.updatedAt ?? ''),
  };
}

/** دمج طلبات المنيو الخارجية مع طلبات فواتير الكاشير الداخلية في قائمة واحدة مرتبة زمنياً */
export function mergeOrderSources(external: Order[], internal: Order[]): Order[] {
  const seen = new Set<string>();
  const out: Order[] = [];
  for (const o of [...external, ...internal]) {
    if (seen.has(o.key)) continue;
    seen.add(o.key);
    out.push(o);
  }
  out.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  return out;
}

/** اختبار الاتصال: رابط/مفتاح/دخول/صلاحية موظف. */
export async function testConnection(cfg: IntegrationConfig): Promise<{ ok: boolean; message: string }> {
  if (!cfg.url.trim() || !cfg.anonKey.trim()) return { ok: false, message: 'أدخل رابط المشروع والمفتاح العام.' };
  if (!cfg.email.trim() || !cfg.password.trim()) return { ok: false, message: 'أدخل إيميل الأدمن وكلمة السر.' };
  try {
    const db = await clientOf(cfg);
    const { error: signErr } = await db.auth.signInWithPassword({ email: cfg.email.trim(), password: cfg.password });
    if (signErr) return { ok: false, message: signErr.message };
    const { error } = await db.rpc('admin_list_external_orders', { p_status: null, p_search: null, p_limit: 1 });
    if (error) return { ok: false, message: error.message.includes('not-staff') ? 'الحساب ليس موظفاً (staff_members).' : error.message };
    return { ok: true, message: 'تم الاتصال بنجاح.' };
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
}

/**
 * قائمة الطلبات الكاملة للكاشير: طلبات المنيو الخارجية + طلبات فواتير الكاشير الداخلية.
 * فشل جلب الداخلية (مثلاً قبل تشغيل هجرة 0024) لا يُسقط الخارجية أبداً.
 */
export async function listOrders(cfg: IntegrationConfig): Promise<Order[]> {
  if (!integrationReady(cfg)) return [];
  const db = await ensureSession(cfg);
  const [ext, int] = await Promise.all([
    db.rpc('admin_list_external_orders', { p_status: null, p_search: null, p_limit: 200 }),
    db.rpc('admin_list_orders', { p_status: null, p_search: null, p_limit: 200 }),
  ]);
  if (ext.error) throw new Error(ext.error.message);
  const external = Array.isArray(ext.data)
    ? (ext.data as Array<Record<string, unknown>>).map((r) => normalizeOrderRow(r, 'external'))
    : [];
  const internal =
    !int.error && Array.isArray(int.data)
      ? (int.data as Array<Record<string, unknown>>).map((r) => normalizeOrderRow(r, 'internal'))
      : [];
  return mergeOrderSources(external, internal);
}

/** هل قبل الموظف هذا الطلب محلياً؟ */
export const isAccepted = (accepted: string[], number: string): boolean => accepted.includes(number);

/** الطلبات الأحدث من وقت معلوم (لاكتشاف الجديد عند الاستلام في الخلفية) */
export function ordersAfter(orders: Order[], sinceIso: string): Order[] {
  if (!sinceIso) return orders;
  return orders.filter((o) => (o.createdAt || '') > sinceIso);
}

/** نغمة قصيرة + اهتزاز عند وصول طلب جديد (بيرفع انتباه الكاشير) */
export function alertNewOrder(): void {
  try {
    navigator.vibrate?.([120, 60, 120]);
  } catch {
    /* غير مدعوم */
  }
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = 880;
    g.gain.value = 0.08;
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.25);
    window.setTimeout(() => void ctx.close().catch(() => undefined), 400);
  } catch {
    /* الصوت اختياري */
  }
}

/** تغيير حالة طلب — يُوضع في الطابور ثم يُرسَل (يعمل offline). */
export async function setStatus(cfg: IntegrationConfig, number: string, status: OrderStatus): Promise<void> {
  await enqueue({ id: uuid(), kind: 'status', number, status, created: new Date().toISOString() });
  await flush(cfg);
}

/** إنشاء طلب داخلي من فاتورة الكاشير — الرقم الكامل مخفيّ في Supabase، والعميل يبحث بالرقم القصير الظاهر على الفاتورة. */
export async function createOrderForInvoice(
  cfg: IntegrationConfig,
  inv: Invoice,
  cashierName = '',
): Promise<void> {
  inv.supabaseNumber = inv.no;
  await enqueue({
    id: uuid(),
    kind: 'internal-create',
    number: invoiceSerial(inv.no),
    invoiceNumber: inv.no,
    businessDate: invoiceBusinessDate(inv.no, inv.ts),
    status: 'preparing',
    items: inv.lines.map((l) => ({
      name: l.nameAr || l.nameEn,
      quantity: l.qty,
      unitPrice: l.price,
    })),
    totalHalalas: inv.total,
    payMethod: inv.pay === 'card' ? 'card' : 'cash',
    cashierName: (cashierName || '').trim(),
    notes: inv.extraNote?.trim() ?? '',
    created: new Date().toISOString(),
  });
  await flush(cfg);
}

/** تغيير حالة طلب داخلي بالرقم الكامل المخفيّ (لتحديث حالة فاتورة كاشير محددة بيومها). */
export async function setInternalOrderStatus(
  cfg: IntegrationConfig,
  invoiceNumber: string,
  status: OrderStatus,
): Promise<void> {
  await enqueue({
    id: uuid(),
    kind: 'internal-status',
    number: invoiceSerial(invoiceNumber),
    invoiceNumber,
    businessDate: invoiceBusinessDate(invoiceNumber),
    status,
    created: new Date().toISOString(),
  });
  await flush(cfg);
}

/* ----------------------------------------------------------------- outbox */

async function readOutbox(): Promise<Op[]> {
  return load<Op[]>(OUTBOX_KEY, []);
}

async function writeOutbox(ops: Op[]): Promise<void> {
  await save(OUTBOX_KEY, ops);
}

async function enqueue(op: Op): Promise<void> {
  const ops = await readOutbox();
  ops.push(op);
  await writeOutbox(ops);
}

/** يرسل الطابور. عند فشل شبكة يترك الباقي ويحاول لاحقاً. */
export async function flush(cfg: IntegrationConfig): Promise<void> {
  if (!integrationReady(cfg)) return;
  const ops = await readOutbox();
  if (!ops.length) return;
  const db = await ensureSession(cfg);
  const remaining: Op[] = [];
  for (const op of ops) {
    try {
      if (op.kind === 'internal-create' || op.kind === 'internal-status') {
        const { data, error } = await db.rpc('pos_upsert_internal_order', {
          p_invoice_number: op.invoiceNumber ?? op.number,
          p_number: op.number,
          p_business_date: op.businessDate ?? null,
          p_status: op.status ?? 'preparing',
          // يُحفظ سعر البند صراحةً بالهللات حتى لا يُعاد تحويله عند القراءة
          p_items: (op.items ?? []).map((it) => ({
            name: it.name,
            quantity: it.quantity,
            unitPriceHalalas: it.unitPrice,
          })),
          p_total_amount: op.totalHalalas != null ? op.totalHalalas / 100 : null,
          p_pay_method: op.payMethod ?? null,
          p_cashier_name: op.cashierName ?? null,
          p_notes: op.notes ?? null,
        });
        if (error) throw error;
        const r = data as { ok?: boolean; reason?: string } | null;
        if (!r?.ok) throw new Error(r?.reason ?? 'internal-order-failed');
      } else if (op.kind === 'status' && op.status) {
        const { data, error } = await db.rpc('admin_set_external_status', { p_number: op.number, p_status: op.status });
        if (error) throw error;
        const r = data as { ok?: boolean; reason?: string } | null;
        if (!r?.ok) throw new Error(r?.reason ?? 'external-order-failed');
      } else if (op.kind === 'create') {
        const { error } = await db.from('external_orders').insert({
          number: op.number,
          customer_name: op.customerName || 'كاشير',
          phone: '',
          item_name: op.itemName || 'فاتورة',
          quantity: op.quantity ?? 1,
          delivery_type: 'pickup',
          status: 'preparing',
        });
        if (error && !/duplicate|unique/i.test(error.message)) throw error; // رقم مكرر = idempotent
      }
    } catch {
      remaining.push(op); // فشل شبكة/مؤقت: أبقِه للمحاولة لاحقاً
    }
  }
  await writeOutbox(remaining);
}

/** تسجيل الخروج ومسح الجلسة (لا يمسح بيانات الربط المحفوظة). */
export async function signOut(cfg: IntegrationConfig): Promise<void> {
  try {
    const db = await clientOf(cfg);
    await db.auth.signOut();
  } catch {
    /* تجاهل */
  }
}

/* ============ واجهة العميل (المنيو + الطلب) ============ */

export interface MenuItem {
  id: string;
  name: string;
  imageUrl: string;
  allergens: string[];
  price: number; // بالهللات (من المنيو)
  description: string;
}

/** قائمة المنيو (للعميل). معطّل = قائمة فارغة. */
export async function listMenu(cfg: IntegrationConfig): Promise<MenuItem[]> {
  if (!integrationReady(cfg)) return [];
  const db = await ensureSession(cfg);
  const { data, error } = await db.rpc('list_menu', {});
  if (error) throw new Error(error.message);
  return Array.isArray(data)
    ? (data as Array<Record<string, unknown>>).map((m) => ({
        id: String(m.id ?? ''),
        name: String(m.name ?? ''),
        imageUrl: String(m.imageUrl ?? ''),
        allergens: Array.isArray(m.allergens) ? (m.allergens as unknown[]).map(String) : [],
        price: Math.round(Number(m.price ?? 0) * 100), // المنيو بالريال → هللات
        description: String(m.description ?? ''),
      }))
    : [];
}

export interface CustomerOrderInput {
  name: string;
  phone: string;
  items: Array<{ id: string | null; name: string; quantity: number }>;
  deliveryType: DeliveryType;
  address?: string;
  lat?: number | null;
  lng?: number | null;
  mapsUrl?: string;
  notes?: string;
}

const SPAM_MS = 10 * 60 * 1000; // 10 دقائق

/** إنشاء طلب العميل مع منع التكرار (نفس الجوال خلال 10 دقائق). */
export async function createCustomerOrder(cfg: IntegrationConfig, input: CustomerOrderInput): Promise<{ number: string }> {
  if (!integrationReady(cfg)) throw new Error('الربط غير مفعّل.');
  const db = await ensureSession(cfg);
  const phone = input.phone.trim();

  // منع السبام: آخر طلب لنفس الجوال خلال 10 دقائق
  const { data: recent, error: listErr } = await db.rpc('admin_list_external_orders', {
    p_status: null,
    p_search: phone,
    p_limit: 50,
  });
  if (!listErr && Array.isArray(recent)) {
    const now = Date.now();
    const tooSoon = (recent as Array<Record<string, unknown>>).some((o) => {
      if (String(o.phone ?? '') !== phone) return false;
      const t = new Date(String(o.createdAt ?? '')).getTime();
      return Number.isFinite(t) && now - t < SPAM_MS;
    });
    if (tooSoon) throw new Error('طلبك الأخير قريب جداً — انتظر 10 دقائق قبل طلب جديد.');
  }

  const first = input.items[0];
  const extra = input.items.slice(1).map((it) => ({ id: it.id, name: it.name, quantity: it.quantity }));
  const { data, error } = await db.rpc('create_external_order', {
    p_customer_name: input.name.trim() || 'عميل',
    p_phone: phone,
    p_item_id: first?.id ?? null,
    p_item_name: first?.name ?? '',
    p_quantity: first?.quantity ?? 1,
    p_extra_items: extra,
    p_delivery_type: input.deliveryType,
    p_address: input.address ?? null,
    p_lat: input.lat ?? null,
    p_lng: input.lng ?? null,
    p_maps_url: input.mapsUrl ?? null,
    p_notes: input.notes ?? null,
  });
  if (error) throw new Error(error.message);
  const r = data as { ok?: boolean; number?: string; reason?: string };
  if (!r?.ok || !r.number) throw new Error(r?.reason ?? 'تعذّر إنشاء الطلب.');
  return { number: r.number };
}