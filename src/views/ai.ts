import { State } from '../state';
import { Offer, providerPreset } from '../store';
import { t } from '../i18n';
import { esc, hint, skeleton } from '../ui/kit';
import { providerOptions } from './settings';

/** تلميح العنوان الخاص بكل مزوّد (القاعدة الافتراضية والمسار المُضاف تلقائياً) */
function endpointHintKey(provider: string): string {
  switch (provider) {
    case 'ollama': return 'help.aiEpOllama';
    case 'openai': return 'help.aiEpOpenai';
    case 'claude': return 'help.aiEpClaude';
    case 'openrouter': return 'help.aiEpOpenrouter';
    case 'custom': return 'help.aiEpCustom';
    default: return 'help.aiEpOff';
  }
}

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

/** الحقول الخاصة المطلوبة لكل مزوّد على حدة */
type ExtraField = { id: string; labelKey: string; hintKey: string; placeholder?: string; dir?: string };
function providerFields(provider: string): ExtraField[] {
  switch (provider) {
    case 'openai':
      return [{ id: 'ai-key', labelKey: 'ai.key', hintKey: 'help.aiKeyOpenAI', placeholder: 'sk-...' }];
    case 'claude':
      return [
        { id: 'ai-key', labelKey: 'ai.key', hintKey: 'help.aiKeyClaude', placeholder: 'sk-ant-...' },
        { id: 'ai-org', labelKey: 'ai.org', hintKey: 'help.aiOrg' },
      ];
    case 'openrouter':
      return [{ id: 'ai-key', labelKey: 'ai.key', hintKey: 'help.aiKeyOpenRouter', placeholder: 'sk-or-...' }];
    case 'custom':
      return [
        { id: 'ai-key', labelKey: 'ai.key', hintKey: 'help.aiKeyCustom', placeholder: 'اختياري لبعض الخوادم', dir: 'ltr' },
        { id: 'ai-region', labelKey: 'ai.region', hintKey: 'help.aiRegion', placeholder: 'us-east-1' },
      ];
    case 'ollama':
      return [{ id: 'ai-max', labelKey: 'ai.maxTokens', hintKey: 'help.aiMax', placeholder: '1024', dir: 'ltr' }];
    default:
      return [];
  }
}

export function viewAI(s: State): string {
  const a = s.settings.ai;
  const needsKey = a.provider !== 'ollama' && a.provider !== 'off';
  const body = s.aiBusy
    ? `<div class="ai-out">${skeleton(true)}${skeleton()}${skeleton()}${skeleton(true)}${skeleton()}</div>`
    : s.aiText
      ? `<div class="ai-out">${esc(s.aiText).replace(/\n/g, '<br>')}</div>`
      : `<p class="muted">${esc(t('ai.empty'))}</p>`;
  const extras = providerFields(a.provider)
    .map((f) => {
      const cur = f.id === 'ai-org' ? (a.orgId ?? '') : f.id === 'ai-region' ? (a.region ?? '') : f.id === 'ai-max' ? (a.maxTokens ? String(a.maxTokens) : '') : a.key;
      return `<label>${esc(t(f.labelKey))}</label>
        <input id="${f.id}" type="${f.id === 'ai-key' ? 'password' : 'text'}" value="${esc(cur)}" dir="${f.dir ?? 'ltr'}" placeholder="${esc(f.placeholder ?? '')}" autocomplete="off">
        ${hint(f.hintKey)}`;
    })
    .join('');

  const chatHtml = s.aiChat.length
    ? `<div class="chat">${s.aiChat.map((m) => `<div class="msg ${m.role}">${esc(m.text)}</div>`).join('')}</div>`
    : `<p class="muted">${esc(t('ai.chatEmpty'))}</p>`;

  return `<section class="panel">
    <h2>AI</h2>
    <label>${esc(t('ai.enable'))}</label>
    <select id="ai-provider">${providerOptions(a.provider)}</select>
    ${hint('help.aiProvider')}
    <div class="grid2">
      <div><label>${esc(t('ai.endpoint'))}</label><input id="ai-endpoint" value="${esc(a.endpoint)}" dir="ltr" placeholder="${esc(providerPreset(a.provider).endpoint)}"></div>
      <div><label>${esc(t('ai.model'))}</label><input id="ai-model" value="${esc(a.model)}" dir="ltr" placeholder="${esc(providerPreset(a.provider).model || 'llama3.2')}"></div>
    </div>
    ${hint('help.aiEndpoint')}
    ${hint(endpointHintKey(a.provider))}
    ${hint('help.aiModel')}
    ${extras}
    ${needsKey && !extras.includes('ai-key') ? `<label>${esc(t('ai.key'))}</label><input id="ai-key" type="password" value="${esc(a.key)}" dir="ltr" autocomplete="off">${hint('help.aiKey')}` : ''}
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

    <h2>${esc(t('ai.chatTitle'))}</h2>
    ${hint('help.aiChat')}
    ${chatHtml}
    <div class="chat-form">
      <input id="ai-chat-in" placeholder="${esc(t('ai.chatPh'))}" ${s.aiChatBusy ? 'disabled' : ''}>
      <button class="primary" data-ai-chat ${s.aiChatBusy ? 'disabled' : ''}>${esc(s.aiChatBusy ? t('ai.running') : t('ai.send'))}</button>
    </div>

    ${offersSection(s)}
  </section>`;
}