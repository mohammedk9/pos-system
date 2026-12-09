import { State } from './state';
import type { Tab } from './state';
import { esc } from './ui/kit';
import { setLang, t } from './i18n';
import { setCurrency } from './store';
import { viewSell } from './views/sell';
import { viewProducts } from './views/products';
import { viewAcct } from './views/acct';
import { viewSettings } from './views/settings';
import { viewAI } from './views/ai';
import { viewOrders } from './views/orders';
import { viewIncoming } from './views/incoming';
import { viewOrder } from './views/order';
import { integrationReady } from './integrations/orders';
import { paintPreview } from './preview';

export function applyLang(lang: 'ar' | 'en'): void {
  setLang(lang);
  setCurrency(lang);
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}

const VIEWS: Record<Tab, (s: State) => string> = {
  sell: viewSell,
  products: viewProducts,
  acct: viewAcct,
  ai: viewAI,
  settings: viewSettings,
  orders: viewOrders,
  incoming: viewIncoming,
  order: viewOrder,
};

/**
 * بصمة العرض الأخير: إذا لم يتغيّر ناتج العرض يتخطّى الرسم تماماً (لا استبدال DOM،
 * لا فقدان تركيز) — هذا ما يوقف وميض إعادة الرسم من الاستطلاع الخلفي للطلبات.
 * استخدم `forceRender` عند الحاجة القسرية (تغيير تبويب/حفظ).
 */
let lastFingerprint = '';

export function forceRender(s: State): void {
  lastFingerprint = '';
  render(s);
}

interface FocusSnapshot {
  id: string | null;
  start: number | null;
  end: number | null;
  scrollTop: number;
  ordersScrollTop: number;
}

function snapshotFocus(app: HTMLElement): FocusSnapshot {
  const el = document.activeElement as HTMLElement | null;
  const ordersScroll = document.getElementById('orders-scroll');
  const snap: FocusSnapshot = {
    id: null,
    start: null,
    end: null,
    scrollTop: app.scrollTop,
    ordersScrollTop: ordersScroll?.scrollTop ?? 0,
  };
  if (el && app.contains(el)) {
    snap.id = el.id || null;
    const inp = el as HTMLInputElement;
    if (typeof inp.selectionStart === 'number') {
      snap.start = inp.selectionStart;
      snap.end = inp.selectionEnd;
    }
  }
  return snap;
}

function restoreFocus(app: HTMLElement, snap: FocusSnapshot): void {
  app.scrollTop = snap.scrollTop;
  const ordersScroll = document.getElementById('orders-scroll');
  if (ordersScroll) ordersScroll.scrollTop = snap.ordersScrollTop;
  if (!snap.id) return;
  const el = document.getElementById(snap.id) as HTMLInputElement | null;
  if (!el || !app.contains(el)) return;
  el.focus({ preventScroll: true });
  if (snap.start != null && typeof el.setSelectionRange === 'function') {
    try {
      el.setSelectionRange(snap.start, snap.end ?? snap.start);
    } catch {
      /* بعض الأنواع لا تدعم التحديد */
    }
  }
}

export function render(s: State): void {
  applyLang(s.settings.lang);
  const tabs = document.getElementById('tabs')!;
  const app = document.getElementById('app')!;
  const names: Record<Tab, string> = {
    sell: t('tab.sell'),
    products: t('tab.products'),
    acct: t('tab.acct'),
    ai: 'AI',
    settings: t('tab.settings'),
    orders: t('tab.orders'),
    incoming: t('tab.incoming'),
    order: t('tab.order'),
  };
  // تبويب الطلبات عند التفعيل، وصفحة الطلب عند جاهزية الربط
  const order: Tab[] = ['sell', 'products', 'acct', 'ai', 'settings'];
  if (s.settings.integration.enabled) order.push('incoming', 'orders');
  if (integrationReady(s.settings.integration)) order.push('order');
  if (((s.tab === 'orders' || s.tab === 'incoming') && !s.settings.integration.enabled) || (s.tab === 'order' && !integrationReady(s.settings.integration))) s.tab = 'sell';
  const tabsHtml = order
    .map((k) => {
      const badge = k === 'incoming' && s.ordersNew > 0 ? ` <span class="tab-badge">${s.ordersNew}</span>` : '';
      return `<button data-tab="${k}" class="${k === s.tab ? 'on' : ''}">${esc(names[k])}${badge}</button>`;
    })
    .join('');
  const bodyHtml = VIEWS[s.tab](s);
  const fingerprint = `${s.tab}|${s.settings.lang}|${tabsHtml.length}:${tabsHtml}|${bodyHtml.length}:${bodyHtml}`;
  if (fingerprint === lastFingerprint) return; // لا تغيير بصري — لا نلمس الـ DOM
  lastFingerprint = fingerprint;
  const snap = snapshotFocus(app);
  tabs.innerHTML = tabsHtml;
  app.innerHTML = bodyHtml;
  restoreFocus(app, snap);
  if (s.tab === 'settings') void paintPreview();
}