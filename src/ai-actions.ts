import { state } from './state';
import { t } from './i18n';
import { Offer, OfferType, presetMatch, providerPreset, save, saveSettings, uuid } from './store';
import { toast } from './ui/kit';
import { render } from './render';
import { chat, configProblem } from './ai/provider';
import { buildMessages, buildOfferMessages, buildProgramContext, lowMargin } from './ai/prompt';
import { idleProducts, rank, recentInvoices, totals, worst } from './reports';

/** نص خطأ مفهوم من رمز الخطأ الصادر عن provider.ts (http-401|تفاصيل، network، timeout…) */
export function aiErrorText(e: unknown): string {
  const msg = (e as Error)?.message ?? String(e);
  const m = msg.match(/^http-(\d+)(?:\|([\s\S]*))?$/);
  if (m) {
    const status = Number(m[1]);
    const detail = (m[2] ?? '').trim();
    const base =
      status === 401 || status === 403
        ? t('ai.errAuth')
        : status === 404
          ? t('ai.errNotFound')
          : t('ai.errHttp', { status });
    return detail ? `${base} — ${detail}` : base;
  }
  if (msg === 'network') return t('ai.errNet');
  if (msg === 'timeout') return t('ai.errTimeout');
  if (msg === 'empty-response') return t('ai.errEmpty');
  if (msg === 'endpoint-empty') return t('ai.errEndpoint');
  return `${t('ai.err')}: ${msg}`;
}

/** نص رسالة «الإعداد غير مكتمل» المميّزة بدل رسالة عامة واحدة */
export function configErrorText(): string {
  const p = configProblem(state.settings.ai);
  if (p === 'off') return t('ai.errOff');
  if (p === 'model') return t('ai.errModel');
  if (p === 'endpoint') return t('ai.errEndpoint');
  if (p === 'key') return t('ai.errKey');
  return t('ai.err');
}

/**
 * يحفظ إعدادات المزوّد من الحقول. عند تبديل المزوّد يُستبدل العنوان/النموذج
 * بافتراضيات المزوّد الجديد فقط إن بقيا على افتراضي أي مزوّد (افتراضي-غير-مخصّص)،
 * أما القيم التي خصّصها المستخدم فتُحترم كما هي.
 */
export async function saveAI(): Promise<void> {
  const g = (id: string) => (document.getElementById(id) as HTMLInputElement | null)?.value.trim() ?? '';
  const sel = (id: string) => (document.getElementById(id) as HTMLSelectElement | null)?.value ?? '';
  const a = state.settings.ai;
  const prevProvider = a.provider;
  const prevEndpoint = a.endpoint;
  const prevModel = a.model;
  a.provider = (sel('ai-provider') as typeof a.provider) || a.provider;
  const nextEndpoint = g('ai-endpoint') || a.endpoint;
  const nextModel = g('ai-model') || a.model;
  const switched = a.provider !== prevProvider;
  const preset = providerPreset(a.provider);
  if (switched) {
    const m = presetMatch(prevEndpoint, prevModel);
    a.endpoint = m.endpoint ? preset.endpoint : nextEndpoint;
    a.model = m.model ? preset.model : nextModel;
  } else {
    a.endpoint = nextEndpoint;
    a.model = nextModel;
  }
  const keyEl = document.getElementById('ai-key') as HTMLInputElement | null;
  if (keyEl) a.key = keyEl.value;
  const orgEl = document.getElementById('ai-org') as HTMLInputElement | null;
  if (orgEl) a.orgId = orgEl.value.trim();
  const regionEl = document.getElementById('ai-region') as HTMLInputElement | null;
  if (regionEl) a.region = regionEl.value;
  const maxT = Number(g('ai-max'));
  if (Number.isFinite(maxT) && maxT > 0) a.maxTokens = Math.round(maxT);
  const temp = Number((document.getElementById('ai-temp') as HTMLInputElement | null)?.value ?? a.temperature);
  a.temperature = Number.isFinite(temp) ? temp : a.temperature;
  await saveSettings(state.settings);
  toast(t('set.saved'));
}

/** إرسال رسالة محادثة للنموذج مع سياق المبيعات */
export async function sendChat(): Promise<void> {
  const a = state.settings.ai;
  const input = document.getElementById('ai-chat-in') as HTMLInputElement | null;
  const text = (input?.value ?? '').trim();
  if (!text || state.aiChatBusy) return;
  await saveAI();
  if (configProblem(a)) {
    state.aiError = configErrorText();
    render(state);
    return;
  }
  state.aiChat.push({ role: 'user', text });
  state.aiChatBusy = true;
  state.aiError = '';
  render(state);
  try {
    const lang = state.settings.lang;
    const sys = lang === 'en'
      ? 'You are the built-in assistant of Cafe POS. Answer briefly in English using ONLY the program context and sales data below. If asked about prices, give specific halala amounts with margin reasoning.'
      : 'أنت المساعد المدمج في Cafe POS. أجب باختصار بالعربية مستخدماً سياق البرنامج وبيانات المبيعات بالأسفل فقط. وعند سؤال الأسعار اذكر مبالغ محددة بالهللات مع تعليل الهامش.';
    const hist = state.aiChat.slice(-8).map((m) => ({
      role: m.role === 'user' ? ('user' as const) : ('system' as const),
      content: m.text,
    }));
    const invoices = state.period === 'today' ? state.invoices : await recentInvoices(state.period === 'week' ? 7 : 30);
    const T = totals(invoices, state.period === 'today' ? state.expenses : []);
    const programCtx = buildProgramContext({
      day: state.day,
      lang,
      totals: T,
      top: rank(invoices, 'qty'),
      worst: worst(invoices, 5),
      idle: idleProducts(state.products, invoices),
      lowMargin: lowMargin(state.products),
      catalog: state.products.filter((p) => p.active),
      invoices,
      offers: state.settings.offers,
      settings: state.settings,
    });
    const ctxLine = lang === 'en'
      ? `Today: invoices ${T.count}, sales ${(T.sales / 100).toFixed(2)}, profit ${(T.profit / 100).toFixed(2)}`
      : `اليوم: فواتير ${T.count}، مبيعات ${(T.sales / 100).toFixed(2)}، صافي ${(T.profit / 100).toFixed(2)}`;
    const res = await chat(a, [{ role: 'system', content: `${sys}\n\n${programCtx}\n\n${ctxLine}` }, ...hist]);
    state.aiChat.push({ role: 'bot', text: res.text });
  } catch (e) {
    state.aiError = aiErrorText(e);
  } finally {
    state.aiChatBusy = false;
    render(state);
  }
}

/** إنشاء تقرير AI من بيانات اليوم */
export async function runAI(): Promise<void> {
  const a = state.settings.ai;
  await saveAI();
  if (configProblem(a)) {
    state.aiError = configErrorText();
    render(state);
    return;
  }
  state.aiBusy = true;
  state.aiError = '';
  render(state);

  try {
    const day = state.day;
    const invoices = state.period === 'today' ? state.invoices : await recentInvoices(state.period === 'week' ? 7 : 30);
    const T = totals(invoices, state.period === 'today' ? state.expenses : []);
    const ctx = {
      day,
      lang: state.settings.lang,
      totals: T,
      top: rank(invoices, 'qty'),
      worst: worst(invoices, 5),
      idle: idleProducts(state.products, invoices),
      lowMargin: lowMargin(state.products),
      catalog: state.products.filter((p) => p.active),
      invoices,
      offers: state.settings.offers,
      settings: state.settings,
    };
    const res = await chat(a, buildMessages({ ...ctx, programContext: buildProgramContext(ctx) }));
    state.aiText = res.text;
    await save('ai:last', { text: res.text, ts: new Date().toISOString() });
  } catch (e) {
    state.aiError = aiErrorText(e);
  } finally {
    state.aiBusy = false;
    render(state);
  }
}

/* ============ العروض الذكية ============ */

const OFFER_TYPES: OfferType[] = ['percent', 'fixed', 'bundle', 'happyHour'];

/** يحوّل رد JSON الخام إلى قائمة عروض مُتحقَّق منها (يتجاهل العناصر الفاسدة) */
export function parseOffers(raw: string): Offer[] {
  let data: unknown;
  const cleaned = raw.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try {
    data = JSON.parse(cleaned);
  } catch {
    // محاولة التقاط أول كائن JSON في النص
    const s = cleaned.indexOf('{');
    const e = cleaned.lastIndexOf('}');
    if (s >= 0 && e > s) data = JSON.parse(cleaned.slice(s, e + 1));
    else throw new Error('JSON غير صالح');
  }
  const arr = (data as { offers?: unknown }).offers;
  if (!Array.isArray(arr)) throw new Error('لا توجد قائمة offers');
  const out: Offer[] = [];
  for (const item of arr) {
    const o = item as Record<string, unknown>;
    const type = String(o.type ?? '') as OfferType;
    if (!OFFER_TYPES.includes(type)) continue;
    const value = Number(o.value ?? 0);
    if (!Number.isFinite(value)) continue;
    const nameAr = String(o.nameAr ?? o.nameEn ?? '').trim();
    const nameEn = String(o.nameEn ?? o.nameAr ?? '').trim();
    if (!nameAr && !nameEn) continue;
    const productIds = Array.isArray(o.productIds)
      ? o.productIds.map((x) => Number(x)).filter((x) => Number.isFinite(x))
      : [];
    const days = Array.isArray(o.days) ? o.days.map((x) => Number(x)).filter((x) => x >= 0 && x <= 6) : [];
    const from = o.from ? String(o.from) : undefined;
    const to = o.to ? String(o.to) : undefined;
    const bundleId = o.bundleId != null ? Number(o.bundleId) : undefined;
    out.push({
      id: uuid(),
      nameAr: nameAr || nameEn,
      nameEn: nameEn || nameAr,
      type,
      value,
      productIds,
      days,
      from,
      to,
      bundleId: Number.isFinite(bundleId) ? bundleId : undefined,
      active: true,
      createdAt: new Date().toISOString(),
    });
  }
  if (!out.length) throw new Error('لم تُنتج عروضاً صالحة');
  return out;
}

/** توليد عروض بالذكاء الاصطناعي وحفظها */
export async function runOffers(): Promise<void> {
  const a = state.settings.ai;
  await saveAI();
  if (configProblem(a)) {
    state.aiError = configErrorText();
    render(state);
    return;
  }
  state.aiBusy = true;
  state.aiError = '';
  render(state);

  try {
    const day = state.day;
    const invoices = state.period === 'today' ? state.invoices : await recentInvoices(state.period === 'week' ? 7 : 30);
    const T = totals(invoices, state.period === 'today' ? state.expenses : []);
    const octx = {
      day,
      lang: state.settings.lang,
      totals: T,
      top: rank(invoices, 'qty'),
      worst: worst(invoices, 5),
      idle: idleProducts(state.products, invoices),
      lowMargin: lowMargin(state.products),
      catalog: state.products.filter((p) => p.active),
      invoices,
      offers: state.settings.offers,
      settings: state.settings,
    };
    const res = await chat(a, buildOfferMessages({ ...octx, programContext: buildProgramContext(octx) }), true);
    const offers = parseOffers(res.text);
    state.settings.offers = offers;
    await saveSettings(state.settings);
    toast(state.settings.lang === 'en' ? `Generated ${offers.length} offers` : `تم توليد ${offers.length} عرضاً`);
  } catch (e) {
    state.aiError = aiErrorText(e);
  } finally {
    state.aiBusy = false;
    render(state);
  }
}

/** تفعيل/تعطيل عرض */
export async function toggleOffer(id: string, active: boolean): Promise<void> {
  state.settings.offers = state.settings.offers.map((o) => (o.id === id ? { ...o, active } : o));
  await saveSettings(state.settings);
  render(state);
}

/** حذف عرض */
export async function removeOffer(id: string): Promise<void> {
  state.settings.offers = state.settings.offers.filter((o) => o.id !== id);
  await saveSettings(state.settings);
  toast(t('toast.removed'));
  render(state);
}
