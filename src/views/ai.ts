import { State } from '../state';
import { Offer } from '../store';
import { t } from '../i18n';
import { esc, hint, skeleton } from '../ui/kit';
import { providerOptions } from './settings';

/** وصف مختصر لنوع العرض */
function offerDesc(o: Offer, lang: 'ar' | 'en'): string {
  const cur = lang === 'en' ? 'SR' : 'ر.س';
  switch (o.type) {
    case 'percent':
      return lang === 'en' ? `${o.value}% off` : `خصم ${o.value}%`;
    case 'fixed':
      return lang === 'en' ? `${(o.value / 100).toFixed(2)} ${cur} off` : `خصم ${(o.value / 100).toFixed(2)} ${cur}`;
    case 'happyHour':
      return lang === 'en' ? `Happy hour ${o.value}% off` : `ساعة سعيدة خصم ${o.value}%`;
    case 'bundle':
      return lang === 'en' ? `Bundle ${(o.value / 100).toFixed(2)} ${cur}` : `حزمة ${(o.value / 100).toFixed(2)} ${cur}`;
    default:
      return '';
  }
}

/** قسم إدارة العروض */
function offersSection(s: State): string {
  const lang = s.settings.lang;
  const offers = s.settings.offers;
  const cards = offers
    .map((o) => {
      const name = lang === 'en' ? o.nameEn || o.nameAr : o.nameAr || o.nameEn;
      return `<div class="row ${o.active ? '' : 'archived'}">
        <span class="nm"><b>${esc(name)}</b><i>${esc(offerDesc(o, lang))}</i></span>
        <span class="acts">
          <button class="ghost" data-toggle-offer="${esc(o.id)}" data-active="${o.active ? '0' : '1'}">${esc(o.active ? t('common.off') : t('common.on'))}</button>
          <button class="ghost" data-del-offer="${esc(o.id)}">${esc(t('common.delete'))}</button>
        </span>
      </div>`;
    })
    .join('');

  return `<h2>${esc(t('offers.title'))}</h2>
    ${hint('help.offers')}
    <div class="actions">
      <button class="primary" data-ai-offers ${s.aiBusy ? 'disabled' : ''}>${esc(s.aiBusy ? t('ai.running') : t('offers.generate'))}</button>
    </div>
    ${cards || `<p class="muted">${esc(t('offers.empty'))}</p>`}`;
}

export function viewAI(s: State): string {
  const a = s.settings.ai;
  const needsKey = a.provider !== 'ollama' && a.provider !== 'off';
  const body = s.aiBusy
    ? `<div class="ai-out">${skeleton(true)}${skeleton()}${skeleton()}${skeleton(true)}${skeleton()}</div>`
    : s.aiText
      ? `<div class="ai-out">${esc(s.aiText).replace(/\n/g, '<br>')}</div>`
      : `<p class="muted">${esc(t('ai.empty'))}</p>`;

  return `<section class="panel">
    <h2>${esc(t('ai.title'))}</h2>
    <label>${esc(t('ai.enable'))}</label>
    <select id="ai-provider">${providerOptions(a.provider)}</select>
    ${hint('help.aiProvider')}
    <div class="grid2">
      <div><label>${esc(t('ai.endpoint'))}</label><input id="ai-endpoint" value="${esc(a.endpoint)}" dir="ltr"></div>
      <div><label>${esc(t('ai.model'))}</label><input id="ai-model" value="${esc(a.model)}" dir="ltr" placeholder="llama3.2"></div>
    </div>
    ${hint('help.aiEndpoint')}
    ${hint('help.aiModel')}
    ${needsKey ? `<label>${esc(t('ai.key'))}</label><input id="ai-key" type="password" value="${esc(a.key)}" dir="ltr" autocomplete="off">${hint('help.aiKey')}` : ''}
    <label>${esc(t('ai.temp'))} <span class="muted" id="ai-temp-v">${a.temperature.toFixed(2)}</span></label>
    <input type="range" id="ai-temp" min="0" max="1" step="0.05" value="${a.temperature}">
    ${hint('help.aiTemp')}
    <p class="warn">${esc(t('ai.warn'))}</p>
    <p class="muted">${esc(t('ai.hint'))}</p>

    <div class="actions">
      <button class="primary" data-ai-run ${s.aiBusy ? 'disabled' : ''}>${esc(s.aiBusy ? t('ai.running') : t('ai.run'))}</button>
      <button data-ai-save>${esc(t('common.save'))}</button>
    </div>
    ${s.aiError ? `<p class="warn">${esc(s.aiError)}</p>` : ''}
    ${s.aiText ? `<p class="muted">${esc(t('ai.cached'))}</p>` : ''}
    ${body}

    ${offersSection(s)}
  </section>`;
}