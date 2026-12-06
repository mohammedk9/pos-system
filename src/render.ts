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

export function render(s: State): void {
  applyLang(s.settings.lang);
  const tabs = document.getElementById('tabs')!;
  const app = document.getElementById('app')!;
  const names: Record<Tab, string> = {
    sell: t('tab.sell'),
    products: t('tab.products'),
    acct: t('tab.acct'),
    ai: t('tab.ai'),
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
  tabs.innerHTML = order
    .map((k) => {
      const badge = k === 'incoming' && s.ordersNew > 0 ? ` <span class="tab-badge">${s.ordersNew}</span>` : '';
      return `<button data-tab="${k}" class="${k === s.tab ? 'on' : ''}">${esc(names[k])}${badge}</button>`;
    })
    .join('');
  app.innerHTML = VIEWS[s.tab](s);
  if (s.tab === 'settings') void paintPreview();
}