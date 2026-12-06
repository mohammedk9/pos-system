import { State } from '../state';
import { Product, pName } from '../store';
import { cartQty, cartRows } from '../cart';
import { calc } from '../vat';
import { money } from '../store';
import { t } from '../i18n';
import { esc, emptyState, emptyAction } from '../ui/kit';
import { activeInvoices, goalStats } from '../reports';
import { setupBar } from '../guide';
import { categories, searchProducts, categoryColor, isTracked } from '../products';

export function viewSell(s: State): string {
  const { settings, products, cart } = s;
  const vat = settings.vat;
  const sum = cartQty(cart) ? cartRows(cart, products, settings.lang).reduce((a, r) => a + r.total, 0) : 0;
  const t2 = calc(sum, vat);

  const track = settings.stock.track;
  const lowAt = settings.stock.lowAt;
  const sellCats = categories(products.filter((p) => p.active));
  const inStock = (p: Product) => !track || !isTracked(p) || (p.stock ?? 0) > 0;
  const shown = searchProducts(products.filter((p) => p.active), s.query).filter((p) => !s.cat || p.category === s.cat);
  const items = shown
    .map((p) => {
      const out = !inStock(p);
      const low = track && isTracked(p) && (p.stock ?? 0) > 0 && (p.stock ?? 0) <= lowAt;
      const cartQty = cart.get(p.id) ?? 0;
      const tag = out
        ? `<span class="qtytag out">${esc(t('inv.outTag'))}</span>`
        : low
          ? `<span class="qtytag low">⚠ ${p.stock ?? 0}</span>`
          : track && isTracked(p)
            ? `<span class="qtytag">${p.stock ?? 0}</span>`
            : '';
      return `<button class="item ${out ? 'out' : ''}" data-add="${p.id}" ${out ? 'disabled' : ''} title="${esc(pName(p, 'en'))}">
        <span class="top"><span class="catdot" style="background:${p.category ? categoryColor(p.category) : 'var(--acc)'}"></span>${tag}</span>
        <span class="nm">${esc(pName(p, settings.lang))}</span>
        <span class="price">${money(p.price)}</span>
        ${p.category ? `<i>${esc(p.category)}${cartQty ? ` · ×${cartQty}` : ''}</i>` : cartQty ? `<i>×${cartQty}</i>` : ''}
      </button>`;
    })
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
      return `<div class="row ${i.voided ? 'archived' : ''}">
        <span class="mono">${esc(i.no)} ${i.voided ? `<span class="badge soft">${esc(t('sell.voidedBadge'))}</span>` : `<span class="badge soft" aria-label="${esc(stLabel)}">${st}</span>`}</span>
        <span class="muted">${money(i.total)}</span>
        <button class="ghost" data-view="${esc(key)}">${esc(t('sell.view'))}</button>
        <button class="ghost" data-reprint="${esc(key)}" ${i.voided ? 'disabled' : ''}>${esc(t('sell.reprint'))}</button>
        ${i.voided ? '' : `<button class="ghost" data-void="${esc(key)}">${esc(t('sell.void'))}</button>`}
      </div>`;
    })
    .join('');

  // شريط ملخّص اليوم (عدد الفواتير + الإجمالي) — الملغاة مستثناة
  const dayCount = activeInvoices(s.invoices).length;
  const dayTotal = activeInvoices(s.invoices).reduce((a, i) => a + i.total, 0);
  const gs = goalStats(s.invoices, s.day, s.settings.goals);
  const goalBar = (label: string, g: (typeof gs)['daily']) =>
    g.goal > 0
      ? `<div class="goal-row"><span>${esc(label)}</span><div class="track"><div class="fill ${g.reached ? 'ok' : ''}" style="width:${g.pct}%"></div></div><b>${g.reached ? '🎉' : `${g.pct}%`}</b></div>`
      : '';
  const goalsHtml =
    s.settings.goals.daily > 0 || s.settings.goals.weekly > 0 || s.settings.goals.monthly > 0
      ? `<div class="panel goals-panel"><h2>${esc(t('goals.title'))}</h2>
          ${goalBar(t('goals.daily'), gs.daily)}${goalBar(t('goals.weekly'), gs.weekly)}${goalBar(t('goals.monthly'), gs.monthly)}
          <button class="ghost" data-goals>${esc(t('goals.edit'))}</button></div>`
      : `<button class="ghost" data-goals>🎯 ${esc(t('goals.set'))}</button>`;
  const summary = `${goalsHtml}<div class="daybar">
    <div class="stat"><span class="k">${esc(t('acct.count'))}</span><b>${dayCount}</b></div>
    <div class="stat"><span class="k">${esc(t('acct.sales'))}</span><b>${money(dayTotal)}</b></div>
    <div class="stat"><span class="k">${esc(t('common.qty'))}</span><b>${cartQty(cart)}</b></div>
  </div>`;

  const catChips = sellCats.length
    ? `<div class="chips">
        <button class="chip ${s.cat ? '' : 'on'}" data-cat="">${esc(t('prod.allCats'))}</button>
        ${sellCats.map((c) => `<button class="chip ${s.cat === c ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}
      </div>`
    : '';

  return `${setupBar(s)}${summary}<div class="cols">
    <section class="grid-wrap">
      <div class="searchbar">
        <input id="q" placeholder="${esc(t('sell.scanPh'))}" value="${esc(s.query)}">
      </div>
      ${catChips}
      <section class="grid">${items || emptyAction('📦', t('prod.empty'), t('guide.emptyProducts'), t('prod.addNew'), 'data-newp')}</section>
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
        <button class="primary" data-pay="cash" ${s.busy ? 'disabled' : ''}>${esc(s.busy ? t('sell.processing') : t('sell.cash'))}</button>
        <button class="primary" data-pay="card" ${s.busy ? 'disabled' : ''}>${esc(s.busy ? t('sell.processing') : t('sell.card'))}</button>
      </div>
      ${s.lastInvoice && s.cart.size === 0 ? `<button class="ghost" data-undo>↩ ${esc(t('sell.undo'))} — ${esc(s.lastInvoice.no)}</button>` : ''}
      <button class="ghost" data-clear>${esc(t('sell.clear'))}</button>
      <h2>${esc(t('sell.last'))}</h2>
      ${recent || emptyState('🕒', t('sell.empty'))}
    </section>
  </div>`;
}

/** قائمة أصناف قابلة لإعادة الاستخدام في تبويب الأصناف */
export function productCard(p: Product, lang: 'ar' | 'en', lowAt = 5): string {
  const margin = p.price ? Math.round(((p.price - p.cost) / p.price) * 100) : 0;
  const tracked = isTracked(p);
  const pill = !p.active
    ? `<span class="pill out">${esc(t('prod.archived'))}</span>`
    : tracked && (p.stock ?? 0) === 0
      ? `<span class="pill out">${esc(t('inv.outTag'))}</span>`
      : tracked && (p.stock ?? 0) <= lowAt
        ? `<span class="pill low">${esc(t('inv.lowTag'))} · ${p.stock ?? 0}</span>`
        : tracked
          ? `<span class="pill low">${esc(t('prod.stock'))}: ${p.stock ?? 0}</span>`
          : '';
  return `<div class="row ${p.active ? '' : 'archived'}">
    <span class="nm">${esc(pName(p, lang))}${p.nameEn && lang === 'ar' ? `<i>${esc(p.nameEn)}</i>` : ''}${p.category ? `<i>${esc(p.category)}</i>` : ''}</span>
    <span class="prices"><b>${money(p.price)}</b><i>${esc(t('prod.cost'))}: ${money(p.cost)}</i><i class="${p.cost > p.price && p.price ? 'margin-bad' : ''}">${margin}%</i>${pill}</span>
    <span class="acts">
      <button class="ghost" data-edit="${p.id}">${esc(t('common.edit'))}</button>
      <button class="ghost" data-del="${p.id}">${esc(t('common.delete'))}</button>
    </span>
  </div>`;
}