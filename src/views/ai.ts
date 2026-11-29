import { State } from '../state';
import { t } from '../i18n';
import { esc } from '../ui/kit';
import { providerOptions } from './settings';

export function viewAI(s: State): string {
  const a = s.settings.ai;
  const needsKey = a.provider !== 'ollama' && a.provider !== 'off';
  const body = s.aiText
    ? `<div class="ai-out">${esc(s.aiText).replace(/\n/g, '<br>')}</div>`
    : `<p class="muted">${esc(t('ai.empty'))}</p>`;

  return `<section class="panel">
    <h2>${esc(t('ai.title'))}</h2>
    <label>${esc(t('ai.enable'))}</label>
    <select id="ai-provider">${providerOptions(a.provider)}</select>
    <div class="grid2">
      <div><label>${esc(t('ai.endpoint'))}</label><input id="ai-endpoint" value="${esc(a.endpoint)}" dir="ltr"></div>
      <div><label>${esc(t('ai.model'))}</label><input id="ai-model" value="${esc(a.model)}" dir="ltr" placeholder="llama3.2"></div>
    </div>
    ${needsKey ? `<label>${esc(t('ai.key'))}</label><input id="ai-key" type="password" value="${esc(a.key)}" dir="ltr" autocomplete="off">` : ''}
    <label>${esc(t('ai.temp'))} <span class="muted" id="ai-temp-v">${a.temperature.toFixed(2)}</span></label>
    <input type="range" id="ai-temp" min="0" max="1" step="0.05" value="${a.temperature}">
    <p class="warn">${esc(t('ai.warn'))}</p>
    <p class="muted">${esc(t('ai.hint'))}</p>

    <div class="actions">
      <button class="primary" data-ai-run ${s.aiBusy ? 'disabled' : ''}>${esc(s.aiBusy ? t('ai.running') : t('ai.run'))}</button>
      <button data-ai-save>${esc(t('common.save'))}</button>
    </div>
    ${s.aiError ? `<p class="warn">${esc(s.aiError)}</p>` : ''}
    ${s.aiText ? `<p class="muted">${esc(t('ai.cached'))}</p>` : ''}
    ${body}
  </section>`;
}