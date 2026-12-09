import { State } from '../state';
import { Order, isAccepted } from '../integrations/orders';
import { money } from '../store';
import { t } from '../i18n';
import { esc, emptyState } from '../ui/kit';

const fmt = (iso: string): string => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-GB');
};

/** نص نوع الاستلام بالواجهة الحالية (توصيل/استلام محل/استلام سيارة) */
export function deliveryLabel(o: Order, lang: 'ar' | 'en'): string {
  if (lang === 'en') {
    return o.deliveryType === 'car_pickup'
      ? 'Car pickup 🚗'
      : o.deliveryType === 'pickup'
        ? 'Pickup in store'
        : 'Delivery';
  }
  return o.deliveryType === 'car_pickup'
    ? 'استلام من السيارة 🚗'
    : o.deliveryType === 'pickup'
      ? 'استلام من المحل'
      : 'توصيل';
}

/** استخراج وصف السيارة من ملاحظات الطلب إن وُجد (التطبيق يخزنه بصيغة «الاستلام من السيارة: …») */
function carDescription(o: Order): string {
  const m = o.notes.match(/الاستلام من السيارة\s*:\s*(.+)/);
  return m ? m[1].trim() : '';
}

/** بطاقة تنبيه بارزة بمكان الاستلام الذي حدده العميل — تظهر للكاشير في الوارد والطلبات */
export function deliveryCard(o: Order, lang: 'ar' | 'en'): string {
  if (o.source === 'internal') return '';
  const label = deliveryLabel(o, lang);
  const coords =
    o.lat != null && o.lng != null && Number.isFinite(o.lat) && Number.isFinite(o.lng)
      ? `${o.lat.toFixed(6)}, ${o.lng.toFixed(6)}`
      : '';
  const mapHref = o.mapsUrl || (coords ? `https://www.google.com/maps?q=${coords}` : '');
  const mapLink = mapHref
    ? `<a class="map-link" href="${esc(mapHref)}" target="_blank" rel="noopener">🗺️ ${esc(lang === 'en' ? 'فتح الموقع' : 'فتح الموقع')}</a>`
    : '';
  const locLine = coords
    ? `<p class="muted" dir="ltr" style="text-align:right">📍 ${esc(coords)} ${mapLink}</p>`
    : o.mapsUrl
      ? `<p class="muted">${mapLink}</p>`
      : '';
  const carDesc = o.deliveryType === 'car_pickup' ? carDescription(o) : '';
  const addrLine = o.address ? `<p>📍 ${esc(o.address)}</p>` : '';
  const carLine = carDesc ? `<p>🚗 ${esc(carDesc)}</p>` : '';
  const where =
    lang === 'en'
      ? `Pickup place: ${label}${o.deliveryType === 'pickup' ? ' — customer will collect inside the store' : ''}`
      : `مكان الاستلام: ${label}${o.deliveryType === 'pickup' ? ' — العميل سيستلم من داخل المحل' : o.deliveryType === 'car_pickup' ? ' — العميل ينتظر في سيارته، سلّم له فيها' : ' — أوصل الطلب إلى عنوان العميل'}`;
  return `<div class="delivery-alert ${o.deliveryType === 'car_pickup' ? 'car' : ''}">
    <b>${esc(where)}</b>
    ${addrLine}
    ${carLine}
    ${locLine}
  </div>`;
}

export function orderDetailRows(o: Order, lang: 'ar' | 'en'): string {
  const rows = o.items.length
    ? o.items
    : o.itemName
      ? [{ name: o.itemName, quantity: o.quantity, unitPrice: 0 }]
      : [];
  if (!rows.length) return `<p class="muted">${esc(t('orders.noItems'))}</p>`;
  return rows
    .map((it) => {
      const lineTotal = it.quantity * it.unitPrice;
      const price = it.unitPrice > 0
        ? `<span class="muted">(${it.quantity} × ${esc(money(it.unitPrice))})</span> <b>${esc(money(lineTotal))}</b>`
        : '';
      return `<div class="row"><span>${esc(it.name)}</span><span>${price}</span></div>`;
    })
    .join('');
}

function incomingCard(o: Order, lang: 'ar' | 'en', accepted: string[]): string {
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
  const titleName =
    o.source === 'internal'
      ? o.invoiceNumber || `#${o.number}`
      : o.customerName || `#${o.number}`;
  const meta = o.source === 'internal'
    ? `${o.payMethod === 'card' ? (lang === 'en' ? 'Card' : 'شبكة') : lang === 'en' ? 'Cash' : 'نقدي'} · ${esc(fmt(o.createdAt))}`
    : `${esc(o.phone)} · ${esc(deliveryLabel(o, lang))} · ${esc(fmt(o.createdAt))}`;
  const cashierLine = '';
  return `<div class="row" style="flex-direction:column;align-items:stretch;gap:6px">
    <div class="row" style="border:0;padding:0">
      <span class="nm"><b>#${esc(o.number)} · ${esc(titleName)}</b>
        <i>${meta}</i></span>
      <span class="badge" role="status">${esc(t('inc.pendingReview'))}</span>
    </div>
    <div class="chips">${srcTag}</div>
    ${deliveryCard(o, lang)}
    ${orderDetailRows(o, lang)}
    ${o.totalHalalas > 0 ? `<div class="row total"><span>${esc(t('common.total'))}</span><b>${esc(money(o.totalHalalas))}</b></div>` : ''}
    ${cashierLine}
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
