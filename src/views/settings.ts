import { State } from '../state';
import { AIProvider } from '../store';
import { t } from '../i18n';
import { esc, hint } from '../ui/kit';
import { receiptPanel } from './receipt-panel';

export const opt = <T extends string>(list: { v: T; label: string }[], cur: T) =>
  list.map((o) => `<option value="${o.v}" ${o.v === cur ? 'selected' : ''}>${esc(o.label)}</option>`).join('');

export const providerOptions = (cur: AIProvider) =>
  opt(
    [
      { v: 'off', label: t('ai.pOff') },
      { v: 'ollama', label: t('ai.pOllama') },
      { v: 'openai', label: t('ai.pOpenai') },
      { v: 'claude', label: t('ai.pClaude') },
      { v: 'openrouter', label: t('ai.pOpenrouter') },
      { v: 'custom', label: t('ai.pCustom') },
    ],
    cur,
  );

export function viewSettings(s: State): string {
  const c = s.settings;
  return `<div class="cols2">
  <section class="panel">
    <h2>${esc(t('set.printer'))}</h2>
    <label>${esc(t('set.ip'))}</label>
    <input id="ip" value="${esc(c.ip)}" inputmode="decimal" dir="ltr" placeholder="192.168.1.50">
    ${hint('help.ip')}
    <label>${esc(t('set.port'))}</label>
    <input id="port" value="${c.port}" inputmode="numeric" dir="ltr">
    ${hint('help.port')}

    <h2>${esc(t('set.vatQ'))}</h2>
    <select id="vat">
      ${opt(
        [
          { v: 'none', label: t('set.vatNone') },
          { v: 'incl', label: t('set.vatIncl') },
          { v: 'add', label: t('set.vatAdd') },
        ],
        c.vat,
      )}
    </select>
    ${hint('help.vat')}

    <h2>${esc(t('set.counter'))}</h2>
    <div class="grid2">
      <div><label>${esc(t('set.prefix'))}</label><input id="prefix" value="${esc(c.prefix)}" dir="ltr"></div>
      <div><label>${esc(t('set.digits'))}</label><input id="digits" value="${c.digits}" inputmode="numeric" dir="ltr"></div>
    </div>
    ${hint('help.prefix')}
    ${hint('help.digits')}
    <p class="muted">${esc(c.lang === 'en' ? 'Resets to 1 every day at midnight.' : 'يبدأ من 1 تلقائياً كل يوم عند منتصف الليل.')}</p>

    <h2>${esc(t('set.lang'))}</h2>
    <select id="lang">${opt([{ v: 'ar', label: t('set.langAr') }, { v: 'en', label: t('set.langEn') }], c.lang)}</select>
    ${hint('help.lang')}

    <h2>${esc(t('zatca.title'))}</h2>
    ${hint('help.zatca')}
    <label>${esc(t('zatca.env'))}</label>
    <select id="z-env">${opt(
      [
        { v: 'off', label: t('zatca.off') },
        { v: 'sandbox', label: t('zatca.sandbox') },
        { v: 'production', label: t('zatca.production') },
      ],
      c.zatca.env,
    )}</select>
    <p class="${c.zatca.env === 'off' ? 'muted' : 'warn'}">${esc(t('zatca.active'))}: ${esc(
      c.zatca.env === 'off' ? t('zatca.off') : t('common.on'),
    )}</p>
    <div class="grid2">
      <div><label>${esc(t('zatca.sellerName'))}</label><input id="z-name" value="${esc(c.zatca.sellerName)}"></div>
      <div><label>${esc(t('zatca.vatNumber'))}</label><input id="z-vat" value="${esc(c.zatca.vatNumber)}" dir="ltr"></div>
    </div>
    <label>${esc(t('zatca.sellerUuid'))}</label>
    <input id="z-uuid" value="${esc(c.zatca.sellerUuid)}" dir="ltr">
    ${c.zatca.env === 'sandbox' ? `<label>${esc(t('zatca.otp'))}</label><input id="z-otp" value="${esc(c.zatca.otp)}" dir="ltr">` : ''}
    <label>${esc(t('zatca.csid'))}</label>
    <textarea id="z-csid" dir="ltr" rows="4">${esc(c.zatca.csid)}</textarea>
    <label>${esc(t('zatca.secret'))}</label>
    <input id="z-secret" value="${esc(c.zatca.csidSecret ?? '')}" dir="ltr">
    <label>${esc(t('zatca.key'))}</label>
    <textarea id="z-key" dir="ltr" rows="4">${esc(c.zatca.privateKey)}</textarea>
    <p class="warn">${esc(t('zatca.warn'))}</p>
    <p class="muted">${esc(t('zatca.hint'))}</p>
    <div class="actions">
      <button data-zprobe>${esc(t('zatca.probe'))}</button>
      <button data-zqr>${esc(t('zatca.qrPreview'))}</button>
    </div>
    <p class="muted">${esc(t('zatca.probeHint'))}</p>

    <h2>${esc(t('set.integration'))}</h2>
    ${hint('help.integration')}
    <label class="check"><input type="checkbox" id="int-enabled" ${c.integration.enabled ? 'checked' : ''}> ${esc(t('set.intEnable'))}</label>
    <label>${esc(t('set.intUrl'))}</label>
    <input id="int-url" value="${esc(c.integration.url)}" dir="ltr" placeholder="https://xxxx.supabase.co">
    <label>${esc(t('set.intKey'))}</label>
    <input id="int-key" value="${esc(c.integration.anonKey)}" dir="ltr" placeholder="sb_publishable_...">
    <div class="grid2">
      <div><label>${esc(t('set.intEmail'))}</label><input id="int-email" value="${esc(c.integration.email)}" dir="ltr"></div>
      <div><label>${esc(t('set.intPass'))}</label><input id="int-pass" type="password" value="${esc(c.integration.password)}" dir="ltr" autocomplete="off"></div>
    </div>
    <div class="grid2">
      <div><label>${esc(t('set.intPoll'))}</label><input id="int-poll" value="${c.integration.pollSeconds}" inputmode="numeric" dir="ltr"></div>
      <div class="checks">
        <label class="check"><input type="checkbox" id="int-create" ${c.integration.createOnInvoice ? 'checked' : ''}> ${esc(t('set.intCreate'))}</label>
      </div>
    </div>
    <div class="actions">
      <button data-int-test>${esc(t('set.intTest'))}</button>
      <button data-int-logout>${esc(t('set.intLogout'))}</button>
    </div>

    <h2>${esc(t('set.data'))}</h2>
    ${hint('help.data')}
    <div class="actions">
      <button data-export>${esc(t('set.export'))}</button>
      <button data-import>${esc(t('set.import'))}</button>
      <button data-resetday>${esc(t('set.resetDay'))}</button>
    </div>
    <input type="file" id="file" accept="application/json" hidden>
  </section>
  ${receiptPanel(s)}
  </div>`;
}