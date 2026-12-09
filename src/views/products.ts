import { State } from '../state';
import { categories, searchProducts, sortProducts, filterProducts, type ProductSort, type ProductFilter } from '../products';
import { money } from '../store';
import { t } from '../i18n';
import { esc, emptyState, hint } from '../ui/kit';
import { productCard } from './sell';

export function viewProducts(s: State): string {
  const all = s.products;
  const cats = categories(all);
  const lowAt = s.settings.stock.lowAt;
  let filtered = searchProducts(all, s.query).filter((p) => !s.cat || p.category === s.cat);
  filtered = filterProducts(filtered, s.prodFilter, lowAt);
  filtered = sortProducts(filtered, s.prodSort, s.settings.lang);
  const note =
    s.settings.vat === 'incl' ? t('prod.pricesIncl') : s.settings.vat === 'add' ? t('prod.pricesExcl') : '';

  const sortOpts: { v: ProductSort; key: string }[] = [
    { v: 'name', key: 'prod.sortName' },
    { v: 'price-asc', key: 'prod.sortPriceAsc' },
    { v: 'price-desc', key: 'prod.sortPriceDesc' },
    { v: 'stock', key: 'prod.sortStock' },
    { v: 'margin', key: 'prod.sortMargin' },
  ];
  const filterOpts: { v: ProductFilter; key: string }[] = [
    { v: 'all', key: 'common.all' },
    { v: 'active', key: 'prod.filterActive' },
    { v: 'archived', key: 'prod.filterArchived' },
    { v: 'low', key: 'prod.filterLow' },
  ];

  return `<section class="panel">
    <h2>${esc(t('prod.title'))} ${note ? `<span class="badge soft">${esc(note)}</span>` : ''}</h2>
    <div class="toolbar">
      <input id="q" placeholder="${esc(t('prod.searchPh'))}" value="${esc(s.query)}">
      <select id="prod-sort" aria-label="${esc(t('prod.sort'))}">
        ${sortOpts.map((o) => `<option value="${o.v}" ${o.v === s.prodSort ? 'selected' : ''}>${esc(t(o.key))}</option>`).join('')}
      </select>
      <button class="primary" data-newp>+ ${esc(t('prod.addNew'))}</button>
    </div>
    <div class="chips">
      ${filterOpts.map((o) => `<button class="chip ${s.prodFilter === o.v ? 'on' : ''}" data-pfilter="${o.v}">${esc(t(o.key))}</button>`).join('')}
    </div>
    ${
      cats.length
        ? `<div class="chips">
            <button class="chip ${s.cat ? '' : 'on'}" data-cat="">${esc(t('prod.allCats'))}</button>
            ${cats.map((c) => `<button class="chip ${s.cat === c ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}
           </div>`
        : ''
    }
    ${filtered.map((p) => productCard(p, s.settings.lang, lowAt)).join('') || emptyState('📦', t('prod.empty'), t('prod.addNew'))}
    <div class="row total"><span>${esc(t('common.total'))}</span><b>${filtered.length}</b></div>
    <div class="actions">
      <button data-exp-products>${esc(t('prod.exportCsv'))}</button>
      <button data-imp-products>${esc(t('prod.importCsv'))}</button>
    </div>
    <input type="file" id="products-csv" accept=".csv,text/csv" hidden>
    <p class="hint">${esc(t('prod.importCsvHint'))}</p>
  </section>`;
}

/** نموذج الصنف داخل Modal — يُستخدم للإضافة والتعديل */
export function productForm(
  p?: { id: number; nameAr: string; nameEn: string; price: number; cost: number; category: string; barcode: string; active: boolean; stock: number },
  cats: string[] = [],
): string {
  const v = p ?? { id: 0, nameAr: '', nameEn: '', price: 0, cost: 0, category: '', barcode: '', active: true, stock: 0 };
  const num = (n: number) => (n ? money(n) : '');
  const marginPct = v.price ? Math.round(((v.price - v.cost) / v.price) * 100) : 0;
  return `<div class="form">
    <label>${esc(t('prod.nameAr'))}</label>
    <input id="f-ar" value="${esc(v.nameAr)}" autofocus placeholder="${esc(t('prod.nameEx'))}">
    ${hint('help.prodName')}
    <label>${esc(t('prod.nameEn'))} <span class="muted">(${esc(t('common.optional'))})</span></label>
    <input id="f-en" value="${esc(v.nameEn)}" dir="ltr">
    <div class="grid2">
      <div><label>${esc(t('common.price'))}</label><input id="f-price" inputmode="decimal" dir="ltr" value="${num(v.price)}">${hint('help.prodPrice')}</div>
      <div><label>${esc(t('prod.cost'))}</label><input id="f-cost" inputmode="decimal" dir="ltr" value="${num(v.cost)}">${hint('help.prodCost')}</div>
    </div>
    <p class="muted" id="f-margin">${esc(t('prod.margin'))}: <b class="${v.cost > v.price && v.price ? 'margin-bad' : ''}">${marginPct}%</b></p>
    <div class="grid2">
      <div><label>${esc(t('prod.category'))}</label><input id="f-cat" list="cat-list" value="${esc(v.category)}" placeholder="${esc(t('prod.allCats'))}">
        <datalist id="cat-list">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>${hint('help.prodCat')}</div>
      <div><label>${esc(t('prod.barcode'))}</label><input id="f-bar" value="${esc(v.barcode)}" dir="ltr">${hint('help.prodBarcode')}</div>
    </div>
    <label>${esc(t('prod.stock'))}</label>
    <input id="f-stock" inputmode="numeric" dir="ltr" value="${v.stock ? v.stock : ''}" placeholder="0">
    ${hint('help.stock')}
    <label class="check"><input type="checkbox" id="f-active" ${v.active ? 'checked' : ''}> ${esc(t('prod.active'))}</label>
    ${hint('help.prodActive')}
    <div class="prod-preview" id="f-preview">
      <span class="catdot" id="f-prev-dot"></span>
      <span><span class="nm" id="f-prev-name">${esc(v.nameAr || v.nameEn || '—')}</span><br><span class="meta" id="f-prev-meta">${marginPct}% · ${money(v.price)}</span></span>
    </div>
  </div>`;
}