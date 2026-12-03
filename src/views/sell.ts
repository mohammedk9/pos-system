import { State } from '../state';
import { Product, pName } from '../store';
import { cartQty, cartRows } from '../cart';
import { calc } from '../vat';
import { money } from '../store';
import { t } from '../i18n';
import { esc, emptyState } from '../ui/kit';

export function viewSell(s: State): string {
  const { settings, products, cart } = s;
  const vat = settings.vat;
  const sum = cartQty(cart) ? cartRows(cart, products, settings.lang).reduce((a, r) => a + r.total, 0) : 0;
  const t2 = calc(sum, vat);

  const items = products
    .filter((p) => p.active)
    .map(
      (p) => `<button class="item" data-add="${p.id}" title="${esc(pName(p, 'en'))}">
        <span class="nm">${esc(pName(p, settings.lang))}</span>
        <b>${money(p.price)}</b>
        ${p.category ? `<i>${esc(p.category)}</i>` : ''}
      </button>`,
    )
    .join('');

  const rows = cartRows(cart, products, settings.lang)
    .map(
      (r) => `<div class="row">
        <span class="nm">${esc(r.name)}</span>
        <span class="qty"><button data-dec="${r.id}" aria-label="−">−</button> ${r.qty} <button data-add="${r.id}" aria-label="+">+</button></span>
        <b>${money(r.total)}</b>
      </div>`,
    )
    .join('');

  const recent = [...s.invoices]
    .reverse()
    .slice(0, 8)
    .map((i) => {
      // uuid هو المعرّف الصحيح؛ نرجع للرقم فقط مع بيانات قديمة تفتقده
      const key = i.uuid || i.no;
      const st = i.zatca === 'sent' ? '✓' : i.zatca === 'failed' ? '⚠' : i.zatca === 'pending' ? '⏳' : '';
      const stLabel = i.zatca === 'sent' ? 'ZATCA' : i.zatca === 'failed' ? t('common.error') : i.zatca === 'pending' ? t('common.pending') : '';
      return `<div class="row">
        <span class="mono">${esc(i.no)} <span class="badge soft" aria-label="${esc(stLabel)}">${st}</span></span>
        <span class="muted">${money(i.total)}</span>
        <button class="ghost" data-view="${esc(key)}">${esc(t('sell.view'))}</button>
        <button class="ghost" data-reprint="${esc(key)}">${esc(t('sell.reprint'))}</button>
      </div>`;
    })
    .join('');

  // شريط ملخّص اليوم (عدد الفواتير + الإجمالي)
  const dayCount = s.invoices.length;
  const dayTotal = s.invoices.reduce((a, i) => a + i.total, 0);
  const summary = `<div class="daybar">
    <div class="stat"><span class="k">${esc(t('acct.count'))}</span><b>${dayCount}</b></div>
    <div class="stat"><span class="k">${esc(t('acct.sales'))}</span><b>${money(dayTotal)}</b></div>
    <div class="stat"><span class="k">${esc(t('common.qty'))}</span><b>${cartQty(cart)}</b></div>
  </div>`;

  return `${summary}<div class="cols">
    <section class="grid-wrap">
      <div class="searchbar">
        <input id="q" placeholder="${esc(t('prod.searchPh'))}" value="${esc(s.query)}">
      </div>
      <section class="grid">${items || emptyState('📦', t('prod.empty'), t('prod.addNew'))}</section>
    </section>
    <section class="panel">
      <h2>${esc(t('sell.order'))} <span class="badge">${cartQty(cart)}</span></h2>
      ${rows || emptyState('🧾', t('sell.order'), t('sell.hint'))}
      ${
        vat === 'add'
          ? `<div class="row"><span>${esc(t('sell.beforeTax'))}</span><b>${money(t2.net)}</b></div>
             <div class="row"><span>${esc(t('sell.vat15'))}</span><b>${money(t2.vat)}</b></div>`
          : ''
      }
      <div class="row total"><span>${esc(vat === 'incl' ? t('sell.inclTax') : t('common.total'))}</span><b>${money(t2.total)}</b></div>
      <div class="actions">
        <button class="primary" data-pay="cash">${esc(t('sell.cash'))}</button>
        <button class="primary" data-pay="card">${esc(t('sell.card'))}</button>
      </div>
      <button class="ghost" data-clear>${esc(t('sell.clear'))}</button>
      <h2>${esc(t('sell.last'))}</h2>
      ${recent || emptyState('🕒', t('sell.empty'))}
    </section>
  </div>`;
}

/** قائمة أصناف قابلة لإعادة الاستخدام في تبويب الأصناف */
export function productCard(p: Product, lang: 'ar' | 'en'): string {
  const margin = p.price ? Math.round(((p.price - p.cost) / p.price) * 100) : 0;
  return `<div class="row ${p.active ? '' : 'archived'}">
    <span class="nm">${esc(pName(p, lang))}${p.nameEn && lang === 'ar' ? `<i>${esc(p.nameEn)}</i>` : ''}${p.category ? `<i>${esc(p.category)}</i>` : ''}</span>
    <span class="prices"><b>${money(p.price)}</b><i>${esc(t('prod.cost'))}: ${money(p.cost)}</i><i>${margin}%</i></span>
    <span class="acts">
      <button class="ghost" data-edit="${p.id}">${esc(t('common.edit'))}</button>
      <button class="ghost" data-del="${p.id}">${esc(t('common.delete'))}</button>
    </span>
  </div>`;
}