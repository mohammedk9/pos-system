import { State } from '../state';
import { t } from '../i18n';
import { esc } from '../ui/kit';
import { opt } from './settings';

/** لوحة مصمّم الفاتورة — كل الحقول + المعاينة الحيّة */
export function receiptPanel(s: State): string {
  const r = s.settings.receipt;
  return `<section class="panel">
    <h2>${esc(t('set.receipt'))}</h2>

    <div class="grid2">
      <div><label>${esc(t('set.storeName'))}</label><input id="r-sname" value="${esc(r.storeName)}"></div>
      <div><label>${esc(t('set.storeNameEn'))}</label><input id="r-snameen" value="${esc(r.storeNameEn)}" dir="ltr"></div>
    </div>
    <div class="grid2">
      <div><label>${esc(t('set.subtitle'))}</label><input id="r-sub" value="${esc(r.subtitle)}"></div>
      <div><label>${esc(t('set.phone'))}</label><input id="r-phone" value="${esc(r.phone)}" dir="ltr"></div>
    </div>
    <div class="grid2">
      <div><label>${esc(t('set.taxNo'))}</label><input id="r-tax" value="${esc(r.taxNumber)}" dir="ltr"></div>
      <div><label>${esc(t('set.address'))}</label><input id="r-addr" value="${esc(r.address)}"></div>
    </div>

    <label>${esc(t('set.logo'))}</label>
    ${
      r.logo
        ? `<div class="logo-prev"><img src="${r.logo}" alt="logo"><button class="ghost" data-logodel>${esc(t('set.removeLogo'))}</button></div>`
        : `<p class="muted">${esc(t('set.logoHint'))}</p>`
    }
    <input type="file" id="logo" accept="image/*" hidden>
    <button data-logopick>${esc(t('set.upload'))}</button>

    <div class="grid2">
      <div><label>${esc(t('set.headerNote'))}</label><input id="r-hnote" value="${esc(r.headerNote)}"></div>
      <div><label>${esc(t('set.footerNote'))}</label><input id="r-fnote" value="${esc(r.footerNote)}"></div>
    </div>

    <div class="grid2">
      <div><label>${esc(t('set.template'))}</label>
        <select id="r-tpl">${opt(
          [
            { v: 'classic', label: t('set.tplClassic') },
            { v: 'modern', label: t('set.tplModern') },
            { v: 'minimal', label: t('set.tplMinimal') },
          ],
          r.template,
        )}</select></div>
      <div><label>${esc(t('set.receiptLang'))}</label>
        <select id="r-lang">${opt(
          [
            { v: 'ar', label: t('set.rlAr') },
            { v: 'en', label: t('set.rlEn') },
            { v: 'both', label: t('set.rlBoth') },
          ],
          r.lang,
        )}</select></div>
    </div>

    <div class="grid2">
      <div><label>${esc(t('set.fontScale'))} <span class="muted" id="fs-v">${r.fontScale.toFixed(2)}</span></label>
        <input type="range" id="r-scale" min="0.8" max="1.4" step="0.05" value="${r.fontScale}"></div>
      <div><label>${esc(t('set.copies'))}</label>
        <select id="r-copies">${opt(
          [
            { v: '1', label: '1' },
            { v: '2', label: '2' },
          ],
          String(r.copies) as '1' | '2',
        )}</select></div>
    </div>

    <div class="grid2">
      <div><label>${esc(t('set.logo'))} — ${esc(t('common.preview'))}</label>
        <input type="range" id="r-logoW" min="120" max="420" step="10" value="${r.logoWidth}"></div>
      <div class="checks">
        <label class="check"><input type="checkbox" id="r-showlogo" ${r.showLogo ? 'checked' : ''}> ${esc(t('set.logo'))}</label>
        <label class="check"><input type="checkbox" id="r-showqr" ${r.showQR ? 'checked' : ''}> ${esc(t('set.showQR'))}</label>
        <label class="check"><input type="checkbox" id="r-showdate" ${r.showDate ? 'checked' : ''}> ${esc(t('set.showDate'))}</label>
        <label class="check"><input type="checkbox" id="r-showpay" ${r.showPay ? 'checked' : ''}> ${esc(t('set.showPay'))}</label>
      </div>
    </div>

    ${
      r.showQR
        ? `<div class="grid2">
             <div><label>${esc(t('set.showQR'))}</label>
               <select id="r-qrMode">${opt(
                 [
                   { v: 'invoice', label: t('set.qrInvoice') },
                   { v: 'url', label: t('set.qrUrl') },
                 ],
                 r.qrMode,
               )}</select></div>
             ${
               r.qrMode === 'url'
                 ? `<div><label>${esc(t('set.qrUrl'))}</label><input id="r-qrUrl" value="${esc(r.qrUrl)}" dir="ltr" placeholder="https://..."></div>`
                 : ''
             }
           </div>`
        : ''
    }

    <div class="actions">
      <button class="primary" data-save>${esc(t('common.save'))}</button>
      <button data-preview>${esc(t('common.preview'))}</button>
    </div>

    <canvas id="preview" class="preview"></canvas>
    <p class="muted">${esc(t('set.disclaimer'))}</p>
  </section>`;
}