import { state } from './state';
import { t } from './i18n';
import { save } from './store';
import { toast } from './ui/kit';
import { render } from './render';
import { chat, isConfigured } from './ai/provider';
import { buildMessages, lowMargin } from './ai/prompt';
import { idleProducts, rank, recentInvoices, totals, worst } from './reports';

/** يحفظ إعدادات المزوّد من الحقول */
export async function saveAI(): Promise<void> {
  const g = (id: string) => (document.getElementById(id) as HTMLInputElement | null)?.value.trim() ?? '';
  const sel = (id: string) => (document.getElementById(id) as HTMLSelectElement | null)?.value ?? '';
  const a = state.settings.ai;
  a.provider = (sel('ai-provider') as typeof a.provider) || a.provider;
  a.endpoint = g('ai-endpoint') || a.endpoint;
  a.model = g('ai-model') || a.model;
  const keyEl = document.getElementById('ai-key') as HTMLInputElement | null;
  if (keyEl) a.key = keyEl.value;
  const temp = Number((document.getElementById('ai-temp') as HTMLInputElement | null)?.value ?? a.temperature);
  a.temperature = Number.isFinite(temp) ? temp : a.temperature;
  await save('cfg', state.settings);
  toast(t('set.saved'));
}

/** إنشاء تقرير AI من بيانات اليوم */
export async function runAI(): Promise<void> {
  const a = state.settings.ai;
  if (!isConfigured(a)) {
    state.aiError = t('ai.err');
    render(state);
    return;
  }
  await saveAI();
  state.aiBusy = true;
  state.aiError = '';
  render(state);

  try {
    const day = state.day;
    const invoices = state.period === 'today' ? state.invoices : await recentInvoices(state.period === 'week' ? 7 : 30);
    const T = totals(invoices, state.period === 'today' ? state.expenses : []);
    const res = await chat(a, buildMessages({
      day,
      lang: state.settings.lang,
      totals: T,
      top: rank(invoices, 'qty'),
      worst: worst(invoices, 5),
      idle: idleProducts(state.products, invoices),
      lowMargin: lowMargin(state.products),
    }));
    state.aiText = res.text;
    await save('ai:last', { text: res.text, ts: new Date().toISOString() });
  } catch (e) {
    state.aiError = `${t('ai.err')}: ${(e as Error).message}`;
  } finally {
    state.aiBusy = false;
    render(state);
  }
}
