import { State } from '../state';
import { Order, isAccepted } from '../integrations/orders';
import { t } from '../i18n';
import { esc, emptyState } from '../ui/kit';

const fmt = (iso: string): string => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-GB');
};

function incomingCard(o: Order, lang: 'ar' | 'en', accepted: string[]): string {
  const items = o.items.length ? o.items : [{ name: o.itemName, quantity: o.quantity }];
  const itemsHtml = items.map((it) => `<span class="chip">${esc(it.name)} ×${it.quantity}</span>`).join(' ');
  const isAcc = isAccepted(accepted, o.key) || isAccepted(accepted, o.number);
  const srcTag =
    o.source === 'internal'
      ? `<span class="badge soft">${esc(t('orders.fromCashier'))}</span>`
      : `<span class="badge soft">${esc(t('orders.fromMenu'))}</span>`;
  const actions = isAcc
    ? `<span class="badge soft">✓ ${esc(t('inc.accepted'))}</span>
       <button class="ghost" data-print-ext="${esc(o.key)}">🖨 ${lang === 'en' ? 'Print' : 'طباعة'}</button>
       <button class="ghost" data-reject-order="${esc(o.key)}" data-num="${esc(o.number)}">${esc(t('inc.reject'))}</button>`
    : `<button class="primary" data-accept-order="${esc(o.key)}" data-num="${esc(o.number)}">✓ ${esc(t('inc.accept'))}</button>
       <button class="ghost" data-reject-order="${esc(o.key)}" data-num="${esc(o.number)}">${esc(t('inc.reject'))}</button>`;
  const meta = o.source === 'internal'
    ? `${esc(o.invoiceNumber)} · ${esc(fmt(o.createdAt))}`
    : `${esc(o.phone)} · ${o.deliveryType === 'pickup' ? (lang === 'en' ? 'Pickup' : 'استلام') : lang === 'en' ? 'Delivery' : 'توصيل'} · ${esc(fmt(o.createdAt))}`;
  return `<div class="row" style="flex-direction:column;align-items:stretch;gap:6px">
    <div class="row" style="border:0;padding:0">
      <span class="nm"><b>#${esc(o.number)} · ${esc(o.customerName)}</b>
        <i>${meta}</i></span>
      <span class="badge" role="status">${esc(t('inc.pendingReview'))}</span>
    </div>
    <div class="chips">${srcTag} ${itemsHtml}</div>
    ${o.address ? `<p class="muted">📍 ${esc(o.address)}</p>` : ''}
    ${o.notes ? `<p class="muted">📝 ${esc(o.notes)}</p>` : ''}
    <div class="acts">${actions}</div>
  </div>`;
}

/** صفحة منفصلة: الطلبات القادمة من Supabase بانتظار قرار الموظف (قبول/رفض) */
export function viewIncoming(s: State): string {
  const lang = s.settings.lang;
  const cfg = s.settings.integration;

  if (!cfg.enabled) {
    return `<section class="panel"><h2>${esc(t('inc.title'))}</h2><p class="muted">${esc(t('orders.disabled'))}</p></section>`;
  }

  const pending = s.orders.filter((o) => o.status === 'preparing');
  const list = pending.length
    ? pending.map((o) => incomingCard(o, lang, s.acceptedOrders)).join('')
    : emptyState('📭', t('inc.empty'), t('inc.emptyHint'));

  return `<section class="panel">
    <div class="row" style="border:0">
      <h2 style="margin:0">${esc(t('inc.title'))} <span class="badge">${pending.length}</span></h2>
      <button class="ghost" data-orders-refresh>${esc(t('orders.refresh'))}</button>
    </div>
    <p class="muted">${esc(t('inc.hint'))}</p>
    ${s.ordersError ? `<p class="warn">${esc(s.ordersError)}</p>` : ''}
    <div class="orders-scroll" id="orders-scroll">${list}</div>
  </section>`;
}
