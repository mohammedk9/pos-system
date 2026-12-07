import { state } from '../state';
import { saveSettings } from '../store';
import { t } from '../i18n';
import { esc, toast, modal } from '../ui/kit';
import { collectReceipt } from '../preview';
import { render, num, val } from './helpers';
import { readZatcaForm } from './zatca-actions';
import type { ZatcaConfig } from '../store';

/** يبدأ/يوقف استطلاع الطلبات — يُمرَّر من وحدة الطلبات لتجنب الاستيراد الدائري */
export interface OrdersPolling {
  start: () => void;
  stop: () => void;
}

export async function persistSettings(): Promise<void> {
  await saveSettings(state.settings);
}

/** يطبّق إعدادات الهيئة المقروءة ويحفظها ويعيد تشغيل استطلاع الطلبات */
export async function commitSettings(next: ZatcaConfig, polling: OrdersPolling): Promise<void> {
  const s = state.settings;
  s.zatca = next;
  collectReceipt();
  await persistSettings();
  polling.start();
  render();
  toast(t('set.saved'));
}

/** يقرأ حقول ربط تطبيق الانتظار من النموذج (بدون حفظ) */
export function readIntegrationForm() {
  const s = state.settings.integration;
  const chk = (id: string) => (document.getElementById(id) as HTMLInputElement | null)?.checked ?? false;
  return {
    enabled: chk('int-enabled'),
    url: val('int-url') || s.url,
    anonKey: val('int-key') || s.anonKey,
    email: val('int-email') || s.email,
    password: (document.getElementById('int-pass') as HTMLInputElement | null)?.value ?? s.password,
    pollSeconds: Math.min(60, Math.max(3, num('int-poll') || s.pollSeconds)),
    createOnInvoice: chk('int-create'),
    receiveOrders: chk('int-receive'),
    autoPrint: chk('int-autoprint'),
    printCashierCopy: chk('int-cashiercopy'),
  };
}

/** حفظ إعدادات صفحة الإعدادات من النموذج (مع تنبيه الإنتاج بلا شهادة) */
export async function saveSettingsForm(polling: OrdersPolling): Promise<void> {
  const s = state.settings;
  s.ip = val('ip');
  s.port = num('port') || 9100;
  s.vat = (val('vat') as typeof s.vat) || 'none';
  s.prefix = val('prefix');
  s.digits = Math.min(12, Math.max(1, num('digits') || 6));
  s.integration = readIntegrationForm();
  s.stock = {
    track: (document.getElementById('stock-track') as HTMLInputElement | null)?.checked ?? s.stock.track,
    allowOversell: (document.getElementById('stock-oversell') as HTMLInputElement | null)?.checked ?? s.stock.allowOversell,
    lowAt: Math.max(0, Math.min(999, num('stock-low') || s.stock.lowAt)),
  };

  const next = readZatcaForm();
  if (next.env === 'production' && s.zatca.env !== 'production' && !(next.csid.trim() && next.csidSecret?.trim())) {
    modal({
      title: t('zatca.env'),
      body: `<p class="warn">${esc(t('zatca.prodNeedsCert'))}</p>`,
      okLabel: t('common.save'),
      onOk: () => void commitSettings(next, polling),
    });
    return;
  }
  await commitSettings(next, polling);
}
