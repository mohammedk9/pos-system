import { State } from '../state';
import { money } from '../store';
import { t } from '../i18n';
import { esc, emptyState } from '../ui/kit';
import { integrationReady } from '../integrations/orders';

export function viewOrder(s: State): string {
  const cfg = s.settings.integration;
  if (!integrationReady(cfg)) {
    return `<section class="panel">
      <h2>${esc(t('order.title'))}</h2>
      <p class="muted">${esc(t('order.disabled'))}</p>
    </section>`;
  }

  const menu = s.orderMenu
    .map(
      (m) => `<button class="item" data-oadd="${esc(m.id)}" title="${esc(m.name)}">
        ${m.imageUrl ? `<img src="${esc(m.imageUrl)}" alt="" class="menu-thumb">` : ''}
        <span class="nm">${esc(m.name)}</span>
        <b>${money(m.price)}</b>
        ${m.allergens.length ? `<i>⚠️ ${esc(m.allergens.join('، '))}</i>` : ''}
      </button>`,
    )
    .join('');

  const cart = s.orderCart;
  const total = cart.reduce((a, c) => a + c.price * c.qty, 0);
  const rows = cart
    .map(
      (c) => `<div class="row">
        <span class="nm">${esc(c.name)}</span>
        <span class="qty"><button data-odec="${esc(c.id)}" aria-label="−">−</button> ${c.qty} <button data-oadd="${esc(c.id)}" aria-label="+">+</button></span>
        <b>${money(c.price * c.qty)}</b>
      </div>`,
    )
    .join('');

  return `<div class="cols">
    <section class="grid-wrap">
      <h2>${esc(t('order.menu'))}</h2>
      <section class="grid">${menu || emptyState('🍽️', t('order.empty'))}</section>
    </section>
    <section class="panel">
      <h2>${esc(t('order.cart'))} <span class="badge">${cart.reduce((a, c) => a + c.qty, 0)}</span></h2>
      ${rows || `<p class="muted">${esc(t('order.hint'))}</p>`}
      <div class="row total"><span>${esc(t('common.total'))}</span><b>${money(total)}</b></div>
      <label>${esc(t('order.name'))}</label>
      <input id="o-name" dir="rtl">
      <label>${esc(t('order.phone'))}</label>
      <input id="o-phone" inputmode="tel" dir="ltr" placeholder="05xxxxxxxx">
      <label>${esc(t('order.type'))}</label>
      <select id="o-type">
        <option value="delivery">${esc(t('order.delivery'))}</option>
        <option value="pickup">${esc(t('order.pickup'))}</option>
        <option value="car_pickup">${esc(t('order.carPickup'))}</option>
      </select>
      <div id="o-addr-wrap">
        <label>${esc(t('order.address'))}</label>
        <input id="o-addr" dir="rtl">
      </div>
      <div id="o-car-wrap" hidden>
        <label>${esc(t('order.carDesc'))}</label>
        <input id="o-car" dir="rtl" placeholder="${esc(t('order.carDescPh'))}">
      </div>
      <p class="hint">${esc(t('order.spam'))}</p>
      <div class="actions">
        <button class="primary" data-osubmit>${esc(t('order.submit'))}</button>
      </div>
      <button class="ghost" data-oclear>${esc(t('sell.clear'))}</button>
    </section>
  </div>`;
}