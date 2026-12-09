import { State } from '../state';
import { Order, OrderStatus } from '../integrations/orders';
import { money } from '../store';
import { t } from '../i18n';
import { esc, emptyState } from '../ui/kit';
import { deliveryCard, deliveryLabel, orderDetailRows } from './incoming';

const STATUS_LABEL: Record<OrderStatus, { ar: string; en: string }> = {
  preparing: { ar: 'قيد التحضير', en: 'Preparing' },
  ready: { ar: 'جاهز', en: 'Ready' },
  delivered: { ar: 'تم التسليم', en: 'Delivered' },
  cancelled: { ar: 'ملغي', en: 'Cancelled' },
};

const STATUS_ORDER: OrderStatus[] = ['preparing', 'ready', 'delivered', 'cancelled'];

const statusText = (s: OrderStatus, lang: 'ar' | 'en') => (lang === 'en' ? STATUS_LABEL[s].en : STATUS_LABEL[s].ar);

const fmt = (iso: string): string => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-GB');
};

function orderCard(o: Order, lang: 'ar' | 'en'): string {
  const btns = STATUS_ORDER.map(
    (s) =>
      `<button class="ghost" data-set-status="${s}" data-num="${esc(o.number)}" data-key="${esc(o.key)}" ${s === o.status ? 'disabled' : ''}>${esc(statusText(s, lang))}</button>`,
  ).join('');
  const printBtns = `<button class="ghost" data-print-ext="${esc(o.key)}">🖨 ${lang === 'en' ? 'Print order' : 'طباعة الطلب'}</button>
    <button class="ghost" data-print-paid="${esc(o.key)}">🖨 ${lang === 'en' ? 'Paid' : 'مدفوع'}</button>
    <button class="ghost" data-print-unpaid="${esc(o.key)}">🖨 ${lang === 'en' ? 'Unpaid' : 'غير مدفوع'}</button>`;
  const srcTag =
    o.source === 'internal'
      ? `<span class="badge soft">${esc(t('orders.fromCashier'))}</span>`
      : `<span class="badge soft">${esc(t('orders.fromMenu'))}</span>`;
  const titleName =
    o.source === 'internal'
      ? o.invoiceNumber || `#${o.number}`
      : o.customerName || `#${o.number}`;
  const meta = o.source === 'internal'
    ? `${o.payMethod === 'card' ? (lang === 'en' ? 'Card' : 'شبكة') : lang === 'en' ? 'Cash' : 'نقدي'} · ${esc(fmt(o.createdAt))}`
    : `${esc(deliveryLabel(o, lang))} · ${esc(fmt(o.createdAt))}`;
  const cashierLine = '';
  return `<div class="row" style="flex-direction:column;align-items:stretch;gap:6px">
    <div class="row" style="border:0;padding:0">
      <span class="nm"><b>#${esc(o.number)} · ${esc(titleName)}</b>
        <i>${meta}</i></span>
      <span class="badge" role="status" aria-label="${esc(statusText(o.status, lang))}">${esc(statusText(o.status, lang))}</span>
    </div>
    <div class="chips">${srcTag}</div>
    ${deliveryCard(o, lang)}
    ${orderDetailRows(o, lang)}
    ${o.totalHalalas > 0 ? `<div class="row total"><span>${esc(t('common.total'))}</span><b>${esc(money(o.totalHalalas))}</b></div>` : ''}
    ${cashierLine}
    ${o.notes ? `<p class="muted">📝 ${esc(o.notes)}</p>` : ''}
    <div class="acts">${btns}</div>
    <div class="acts">${printBtns}</div>
  </div>`;
}

export function viewOrders(s: State): string {
  const lang = s.settings.lang;
  const cfg = s.settings.integration;

  if (!cfg.enabled) {
    return `<section class="panel">
      <h2>${esc(t('orders.title'))}</h2>
      <p class="muted">${esc(t('orders.disabled'))}</p>
    </section>`;
  }

  const indicator =
    s.ordersStatus === 'online'
      ? `<span class="badge">${esc(t('orders.online'))}</span>`
      : s.ordersStatus === 'connecting'
        ? `<span class="badge">${esc(t('orders.connecting'))}</span>`
        : `<span class="badge" style="color:var(--err)">${esc(t('orders.offline'))}</span>`;

  const list = s.orders.length
    ? s.orders.map((o) => orderCard(o, lang)).join('')
    : emptyState('📭', t('orders.empty'));

  return `<section class="panel">
    <div class="row" style="border:0">
      <h2 style="margin:0">${esc(t('orders.title'))} ${indicator}</h2>
      <button class="ghost" data-orders-refresh>${esc(t('orders.refresh'))}</button>
    </div>
    ${s.ordersError ? `<p class="warn">${esc(s.ordersError)}</p>` : ''}
    <div class="orders-scroll" id="orders-scroll">${list}</div>
  </section>`;
}