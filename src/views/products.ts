import { State } from '../state';
import { categories, searchProducts } from '../products';
import { money } from '../store';
import { t } from '../i18n';
import { esc, emptyState, hint } from '../ui/kit';
import { productCard } from './sell';

export function viewProducts(s: State): string {
  const all = s.products;
  const filtered = searchProducts(all, s.query).filter((p) => !s.cat || p.category === s.cat);
  const cats = categories(all);
  const note =
    s.settings.vat === 'incl' ? t('prod.pricesIncl') : s.settings.vat === 'add' ? t('prod.pricesExcl') : '';

  return `<section class="panel">
    <h2>${esc(t('prod.title'))} ${note ? `<span class="badge soft">${esc(note)}</span>` : ''}</h2>
    <div class="toolbar">
      <input id="q" placeholder="${esc(t('prod.searchPh'))}" value="${esc(s.query)}">
      <button class="primary" data-newp>+ ${esc(t('prod.addNew'))}</button>
    </div>
    ${
      cats.length
        ? `<div class="chips">
            <button class="chip ${s.cat ? '' : 'on'}" data-cat="">${esc(t('prod.allCats'))}</button>
            ${cats.map((c) => `<button class="chip ${s.cat === c ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}
           </div>`
        : ''
    }
    ${filtered.map((p) => productCard(p, s.settings.lang)).join('') || emptyState('📦', t('prod.empty'), t('prod.addNew'))}
    <div class="row total"><span>${esc(t('common.total'))}</span><b>${filtered.length}</b></div>
  </section>`;
}

/** نموذج الصنف داخل Modal — يُستخدم للإضافة والتعديل */
export function productForm(p?: { id: number; nameAr: string; nameEn: string; price: number; cost: number; category: string; barcode: string; active: boolean; stock: number }): string {
  const v = p ?? { id: 0, nameAr: '', nameEn: '', price: 0, cost: 0, category: '', barcode: '', active: true, stock: 0 };
  const num = (n: number) => (n ? money(n) : '');
  return `<div class="form">
    <label>${esc(t('prod.nameAr'))}</label>
    <input id="f-ar" value="${esc(v.nameAr)}" autofocus>
    <label>${esc(t('prod.nameEn'))} <span class="muted">(${esc(t('common.optional'))})</span></label>
    <input id="f-en" value="${esc(v.nameEn)}" dir="ltr">
    <div class="grid2">
      <div><label>${esc(t('common.price'))}</label><input id="f-price" inputmode="decimal" dir="ltr" value="${num(v.price)}"></div>
      <div><label>${esc(t('prod.cost'))}</label><input id="f-cost" inputmode="decimal" dir="ltr" value="${num(v.cost)}"></div>
    </div>
    <div class="grid2">
      <div><label>${esc(t('prod.category'))}</label><input id="f-cat" value="${esc(v.category)}"></div>
      <div><label>${esc(t('prod.barcode'))}</label><input id="f-bar" value="${esc(v.barcode)}" dir="ltr"></div>
    </div>
    <label>${esc(t('prod.stock'))}</label>
    <input id="f-stock" inputmode="numeric" dir="ltr" value="${v.stock ? v.stock : ''}" placeholder="0">
    ${hint('help.stock')}
    <label class="check"><input type="checkbox" id="f-active" ${v.active ? 'checked' : ''}> ${esc(t('prod.active'))}</label>
  </div>`;
}