import { load, save } from './store';
import { t } from './i18n';
import { esc, modal, closeModal } from './ui/kit';
import { state } from './state';
import type { State } from './state';

const SEEN_KEY = 'guide:seen';
const SETUP_DISMISSED_KEY = 'guide:setup-dismissed';

/** هل عُرضت الجولة من قبل؟ */
export async function guideSeen(): Promise<boolean> {
  return (await load<boolean>(SEEN_KEY, false)) === true;
}

/** تحميل حالة إخفاء شريط تقدّم الإعداد المحفوظة على الجهاز */
export async function loadSetupBarDismissed(): Promise<boolean> {
  return (await load<boolean>(SETUP_DISMISSED_KEY, false)) === true;
}

/** حفظ إخفاء شريط تقدّم الإعداد على الجهاز */
export async function dismissSetupBar(): Promise<void> {
  state.setupBarDismissed = true;
  await save(SETUP_DISMISSED_KEY, true);
}

/** نسبة اكتمال الإعداد الأساسي (أصناف ← طابعة ← QR ← ZATCA) */
export function setupProgress(s: State): { pct: number; steps: { key: string; done: boolean }[] } {
  const steps = [
    { key: 'guide.stepProducts', done: s.products.length > 0 },
    { key: 'guide.stepPrinter', done: !!s.settings.ip.trim() },
    { key: 'guide.stepQr', done: s.settings.receipt.showQR },
    { key: 'guide.stepZatca', done: s.settings.zatca.env !== 'off' },
  ];
  const done = steps.filter((x) => x.done).length;
  return { pct: Math.round((done / steps.length) * 100), steps };
}

/** شريط تقدّم الإعداد (يظهر في صفحة البيع حتى اكتماله أو إغلاقه بزر ×) */
export function setupBar(s: State): string {
  if (s.setupBarDismissed) return '';
  const { pct, steps } = setupProgress(s);
  if (pct >= 100) return '';
  return `<div class="setupbar">
    <div class="row setupbar-head">
      <span>${esc(t('guide.setupTitle'))} — ${pct}%</span>
      <span class="setupbar-actions">
        <button class="ghost" data-help>${esc(t('guide.help'))}</button>
        <button class="ghost setup-close" data-setup-dismiss aria-label="${esc(t('guide.dismissSetup'))}" title="${esc(t('guide.dismissSetup'))}">×</button>
      </span>
    </div>
    <div class="track"><div class="fill" style="width:${pct}%"></div></div>
    <p class="muted">${esc(steps.filter((x) => !x.done).map((x) => t(x.key)).join(' · '))}</p>
  </div>`;
}

/** جولة تعريفية من ٤ خطوات — تُعرض أول مرة أو عند طلب المساعدة */
export function showTour(): void {
  const steps = ['tour.s1', 'tour.s2', 'tour.s3', 'tour.s4'].map((k, i) => ({ n: i + 1, key: k }));
  modal({
    title: t('tour.title'),
    body: `<div class="tour-steps">${steps
      .map((s) => `<div class="tour-step"><span class="n">${s.n}</span><span>${esc(t(s.key))}</span></div>`)
      .join('')}</div>`,
    okLabel: t('tour.start'),
    cancelLabel: t('tour.skip'),
    onOk: () => {
      void markSeen();
      closeModal();
      state.tab = 'products';
    },
    onCancel: () => void markSeen(),
  });
}

/** تعليم أن الجولة عُرضت */
async function markSeen(): Promise<void> {
  await save(SEEN_KEY, true);
}

/** فتح صفحة المساعدة (أسئلة شائعة قابلة للطي) */
export function showHelp(): void {
  const qa: [string, string][] = [
    ['faq.addProductQ', 'faq.addProductA'],
    ['faq.sellQ', 'faq.sellA'],
    ['faq.reprintQ', 'faq.reprintA'],
    ['faq.exportQ', 'faq.exportA'],
    ['faq.voidQ', 'faq.voidA'],
    ['faq.zatcaQ', 'faq.zatcaA'],
  ];
  modal({
    title: t('guide.help'),
    wide: true,
    body: qa
      .map(([q, a], i) => `<details class="faq" ${i === 0 ? 'open' : ''}><summary>${esc(t(q))}</summary><div class="faq-body">${esc(t(a))}</div></details>`)
      .join(''),
    okLabel: t('common.close'),
    onOk: () => closeModal(),
  });
}
