import { App } from '@capacitor/app';
import './styles.css';
import { buildJob } from './escpos';
import { sendToPrinter } from './printer';
import { copyFor, copyLabels, renderCashierReceipt, renderReceipt } from './receipt/render';
import { imageData } from './receipt/canvas';
import { calc } from './vat';
import { Expense, Invoice, Line, ZatcaConfig, ZatcaEnv, load, loadSettings, save, today, uuid, zatcaReady } from './store';
import QRCode from 'qrcode';
import { t } from './i18n';
import { addToCart, decFromCart } from './cart';
import { loadProducts, persistProducts, removeProduct, upsertProduct, deductStock, restoreStock, stockShortage, categories as productCategories, categoryColor } from './products';
import { loadExpenses, loadInvoices, recentInvoices, yearSales, listMonths, loadMonth, activeInvoices, invoicesRange, shiftDay, goalStats, lastChainHead } from './reports';
import { nextNo, resetCounter } from './counter';
import { esc, toast, modal, confirm, closeModal, celebrate } from './ui/kit';
import { state } from './state';
import type { Tab } from './state';
import { applyLang, render as draw } from './render';
import { productForm } from './views/products';
import { doExport, doImport, pickLogo, onFileLogo } from './files';
import { collectReceipt, paintPreview } from './preview';
import { runAI, saveAI, runOffers, toggleOffer, removeOffer, sendChat } from './ai-actions';
import { bestOfferForCart } from './offers';
import {
  createOrderForInvoice,
  createCustomerOrder,
  flush as flushOrders,
  integrationReady,
  listMenu,
  listOrders,
  ordersAfter,
  alertNewOrder,
  setStatus as setOrderStatus,
  signOut as ordersSignOut,
  testConnection,
  type Order,
  type OrderStatus,
} from './integrations/orders';
import { setupInstall } from './install';
import { guideSeen, showTour, showHelp } from './guide';
import { reportInvoice, probeGateway, issueComplianceCsid, issueProductionCsid } from './zatca/client';
import { generateCsr } from './zatca/csr';
import { signInvoice, signedXmlBase64 } from './zatca/ubl';
import { zatcaQr, zatcaQrPlain } from './zatca/qr';

const val = (id: string) => (document.getElementById(id) as HTMLInputElement | null)?.value.trim() ?? '';
const num = (id: string) => Number(val(id)) || 0;
const toHalalas = (v: string) => Math.round(parseFloat(v.replace(',', '.')) * 100) || 0;

const render = () => draw(state);

/** إعادة تحميل بيانات اليوم (عند تغيّر اليوم أو العودة للتطبيق) */
async function loadDay(force = false): Promise<void> {
  const d = today();
  if (!force && state.day === d) return;
  state.day = d;
  [state.invoices, state.expenses] = await Promise.all([loadInvoices(d), loadExpenses(d)]);
  state.cart = new Map();
  if (state.period === 'today' || !state.periodInvoices.length) state.periodInvoices = state.invoices;
}

/** تحميل فواتير الفترة المختارة (أسبوع/شهر) */
async function loadPeriod(): Promise<void> {
  if (state.period === 'today') {
    state.periodInvoices = state.invoices;
    state.prevInvoices = await loadInvoices(shiftDay(state.day, -1));
    return;
  }
  const days = state.period === 'week' ? 7 : 30;
  state.periodInvoices = await recentInvoices(days);
  state.prevInvoices = await invoicesRange(shiftDay(state.day, -days), days);
}

/** تحميل قائمة الأشهر واختيار الشهر الحالي إن لم يُحدَّد */
async function loadMonths(): Promise<void> {
  state.months = await listMonths();
  if (!state.month || !state.months.includes(state.month)) {
    state.month = state.months[0] ?? '';
  }
}

/** تحميل بيانات الشهر المختار (فواتير + مصروفات) */
async function loadMonthData(): Promise<void> {
  if (!state.month) {
    state.monthInvoices = [];
    state.monthExpenses = [];
    return;
  }
  const r = await loadMonth(state.month);
  state.monthInvoices = r.invoices;
  state.monthExpenses = r.expenses;
}

async function checkDay(): Promise<void> {
  if (state.day === today()) return;
  await loadDay(true);
  state.yearSales = await yearSales();
  render();
  toast(state.settings.lang === 'en' ? 'New day started — numbering reset' : 'بدأ يوم جديد — تم تصفير الترقيم');
}

async function init(): Promise<void> {
  state.settings = await loadSettings();
  state.products = await loadProducts();
  state.acceptedOrders = await load<string[]>('orders:accepted', []);
  applyLang(state.settings.lang);
  await loadDay(true);
  state.yearSales = await yearSales();
  render();
  setupInstall();
  startOrdersPolling();
  if (!(await guideSeen()) && state.products.length === 0) showTour();

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      void checkDay();
      if (state.settings.integration.enabled) void refreshOrders();
    }
  });
  App.addListener('resume', () => {
    void checkDay();
    if (state.settings.integration.enabled) void refreshOrders();
  });
}

/* ============ البيع ============ */

/** الطباعة الحرارية عبر TCP:9100 (المسار الأساسي) */
async function printInvoice(inv: Invoice): Promise<void> {
  const cfg = state.settings.receipt;
  const c = copyFor(cfg, t);
  const images = [];
  if (cfg.template === 'thermal') {
    // نسخة العميل الكبيرة + نسخة الكاشير الصغيرة (تفاصيل الطلب فقط)
    images.push(imageData(await renderReceipt(cfg, inv, c, c.copyCustomer, state.settings.zatca)));
    images.push(imageData(await renderCashierReceipt(cfg, inv, c)));
  } else {
    for (const label of copyLabels(c, cfg.copies)) {
      images.push(imageData(await renderReceipt(cfg, inv, c, label, state.settings.zatca)));
    }
  }
  await sendToPrinter(state.settings.ip, state.settings.port, buildJob(images));
}

/** عرض الفاتورة رقمياً على الشاشة (خيار إضافي) */
async function showInvoice(inv: Invoice): Promise<void> {
  const cfg = state.settings.receipt;
  const c = copyFor(cfg, t);
  const canvas = await renderReceipt(cfg, inv, c, c.copyCustomer, state.settings.zatca);
  modal({
    title: inv.no,
    wide: true,
    body: `<div class="inv-view"><img class="inv-img" alt="${esc(inv.no)}" src="${canvas.toDataURL('image/png')}"></div>
      <p class="muted">${esc(inv.uuid)}</p>
      <p class="muted">${esc(t('zatca.status'))}: ${esc(
        inv.zatca === 'sent'
          ? t('zatca.sent')
          : inv.zatca === 'failed'
            ? t('zatca.failed')
            : inv.zatca === 'pending'
              ? t('zatca.pending')
              : t('zatca.none'),
      )}</p>
      ${inv.zatcaMsg ? `<p class="warn">${esc(inv.zatcaMsg.slice(0, 200))}</p>` : ''}`,
    okLabel: t('common.close'),
    onOk: () => closeModal(),
  });
}

async function checkout(pay: 'cash' | 'card'): Promise<void> {
  if (state.busy) return; // قفل ضد النقر المزدوج
  const rows = [...state.cart].map(([id, qty]) => ({ p: state.products.find((x) => x.id === id)!, qty }));
  if (!rows.length) return toast(t('toast.errInput'), true);

  // منع البيع فوق المتاح عند تتبّع المخزون
  const short = stockShortage(state.products, state.cart, state.settings.stock);
  if (short.length) {
    return toast(`${t('sell.shortStock')}: ${short.map((p) => p.nameAr || p.nameEn).join('، ')}`, true);
  }

  const lines: Line[] = rows.map(({ p, qty }) => ({
    id: p.id,
    nameAr: p.nameAr,
    nameEn: p.nameEn,
    qty,
    price: p.price,
    cost: p.cost, // تكلفة snapshot
  }));
  const sum = lines.reduce((s, l) => s + l.qty * l.price, 0);
  const cogs = lines.reduce((s, l) => s + l.qty * l.cost, 0);
  // أفضل عرض مؤهّل (مفعّل + ضمن الجدولة) يُطبَّق تلقائياً
  const priceOf = (id: number) => state.products.find((p) => p.id === id)?.price ?? 0;
  const best = bestOfferForCart(state.settings.offers, state.cart, priceOf, new Date(), state.settings.lang);
  const discount = best ? Math.min(best.discount, sum) : 0;
  const tax = calc(sum - discount, state.settings.vat);

  state.busy = true;
  const inv: Invoice = {
    no: await nextNo(state.settings.prefix, state.settings.digits),
    uuid: uuid(),
    ts: new Date().toISOString(),
    lines,
    pay,
    total: tax.total,
    net: tax.net,
    vat: tax.vat,
    cost: cogs,
    mode: state.settings.vat,
    zatca: 'none',
    discount,
    offerName: best?.name,
  };
  // سلسلة ZATCA: ICV/PIH + توقيع UBL عند اكتمال الإعدادات
  if (zatcaReady(state.settings.zatca)) {
    try {
      const head = await lastChainHead();
      inv.icv = head.icv + 1;
      inv.pih = head.pih;
      const signed = await signInvoice(inv, state.settings.zatca, inv.icv, inv.pih);
      inv.invoiceHash = signed.invoiceHash;
      inv.signature = signed.signature;
      inv.publicKeyDerB64 = btoa(String.fromCharCode(...signed.publicKeyDer));
      inv.signedXml = signedXmlBase64(signed.xml);
    } catch (e) {
      inv.zatcaMsg = (e as Error).message;
      inv.zatca = 'failed';
    }
  }
  state.invoices.push(inv);
  await save(`inv:${state.day}`, state.invoices); // الحفظ قبل الطباعة دائماً
  // خصم المخزون فوراً (الأصناف المتتبعة فقط)
  if (state.settings.stock.track) {
    state.products = deductStock(state.products, lines);
    await persistProducts(state.products);
  }
  state.lastInvoice = inv;
  state.lastCart = new Map(state.cart);
  state.cart = new Map();
  render();

  // إنشاء طلب في تطبيق الانتظار (اختياري) — لا يعطّل البيع إن فشل
  if (state.settings.integration.enabled && state.settings.integration.createOnInvoice) {
    try {
      await createOrderForInvoice(state.settings.integration, inv, state.settings.receipt.employee);
    } catch {
      /* تجاهل: فشل المزامنة لا يوقف البيع */
    }
  }

  // 1) الطباعة الحرارية عبر 9100 (المسار الأساسي)
  try {
    await printInvoice(inv);
    toast(`${t('toast.printed')} ${inv.no}`);
  } catch (e) {
    toast(`${t('toast.printFail')}: ${(e as Error).message}`, true);
  }

  // 2) إرسال تلقائي للهيئة عند تفعيل الربط
  if (zatcaReady(state.settings.zatca)) void sendToZatca(inv);
  state.busy = false;
  render();
  checkGoals();
}

/** كشف تحقيق هدف جديد بعد البيع والاحتفال به (مرة واحدة لكل فترة) */
function checkGoals(): void {
  const g = state.settings.goals;
  if (!g.daily && !g.weekly && !g.monthly) return;
  const st = goalStats(state.invoices, state.day, g);
  const key = (k: string) => `goals:celebrated:${k}:${state.day}`;
  const seen = (k: string) => localStorage.getItem(key(k)) === '1';
  const flash = [
    { k: 'daily', on: st.daily.reached, label: t('goals.dailyDone') },
    { k: 'weekly', on: st.weekly.reached, label: t('goals.weeklyDone') },
    { k: 'monthly', on: st.monthly.reached, label: t('goals.monthlyDone') },
  ].find((x) => x.on && !seen(x.k));
  if (!flash) return;
  localStorage.setItem(key(flash.k), '1');
  celebrate(t('goals.doneTitle'), flash.label);
}

/** نافذة تحرير الأهداف اليومية/الأسبوعية/الشهرية */
function openGoals(): void {
  const g = state.settings.goals;
  const v = (n: number) => (n ? String(n / 100) : '');
  modal({
    title: t('goals.title'),
    body: `<p class="muted">${esc(t('goals.hint'))}</p>
      <label>${esc(t('goals.daily'))}</label><input id="g-day" value="${v(g.daily)}" inputmode="decimal" dir="ltr">
      <label>${esc(t('goals.weekly'))}</label><input id="g-week" value="${v(g.weekly)}" inputmode="decimal" dir="ltr">
      <label>${esc(t('goals.monthly'))}</label><input id="g-month" value="${v(g.monthly)}" inputmode="decimal" dir="ltr">`,
    okLabel: t('common.save'),
    onOk: async () => {
      state.settings.goals = {
        daily: toHalalas(val('g-day')),
        weekly: toHalalas(val('g-week')),
        monthly: toHalalas(val('g-month')),
      };
      await save('cfg', state.settings);
      closeModal();
      render();
      toast(t('set.saved'));
    },
  });
}

/** تراجع عن آخر بيع: حذف الفاتورة + إعادة المخزون + استعادة السلة */
async function undoCheckout(): Promise<void> {
  const inv = state.lastInvoice;
  if (!inv || state.cart.size > 0) return;
  state.invoices = state.invoices.filter((i) => i.uuid !== inv.uuid);
  await save(`inv:${state.day}`, state.invoices);
  if (state.settings.stock.track) {
    state.products = restoreStock(state.products, inv.lines);
    await persistProducts(state.products);
  }
  state.cart = state.lastCart ? new Map(state.lastCart) : new Map();
  state.lastInvoice = undefined;
  state.lastCart = undefined;
  render();
  toast(t('sell.undone'));
}

/** إلغاء فاتورة (Void) بسبب اختياري: تُعلَّم ملغاة ويُعاد مخزونها وتخرج من التقارير */
async function voidInvoice(key: string): Promise<void> {
  const inv = state.invoices.find((i) => (i.uuid || i.no) === key);
  if (!inv || inv.voided) return;
  confirm(`${t('sell.void')} — ${inv.no}`, async () => {
    inv.voided = true;
    inv.voidAt = new Date().toISOString();
    inv.voidReason = t('sell.void');
    await save(`inv:${state.day}`, state.invoices);
    if (state.settings.stock.track) {
      state.products = restoreStock(state.products, inv.lines);
      await persistProducts(state.products);
    }
    if (state.lastInvoice?.uuid === inv.uuid) {
      state.lastInvoice = undefined;
      state.lastCart = undefined;
    }
    render();
    toast(t('sell.voided'));
  });
}

/** إرسال فاتورة للهيئة وتحديث حالتها */
async function sendToZatca(inv: Invoice): Promise<void> {
  const target = state.invoices.find((i) => i.uuid === inv.uuid) ?? inv;
  target.zatca = 'pending';
  render();
  try {
    const r = await reportInvoice(target, state.settings.zatca);
    // pending = لم تُجرَ محاولة (لا توقيع بعد): ليست فشلاً، ولا نزعج المستخدم برسالة كل مرة
    target.zatca = r.ok ? 'sent' : r.pending ? 'pending' : 'failed';
    target.zatcaMsg = r.message;
    if (r.reference) target.zatcaNo = r.reference;
    await save(`inv:${state.day}`, state.invoices);
    if (!r.pending) toast(r.ok ? `${t('zatca.sent')} ${target.no}` : `${t('zatca.failed')}: ${r.message}`, !r.ok);
  } catch (e) {
    target.zatca = 'failed';
    target.zatcaMsg = (e as Error).message;
    await save(`inv:${state.day}`, state.invoices);
    toast(`${t('zatca.failed')}: ${(e as Error).message}`, true);
  } finally {
    render();
  }
}

/* ============ الأصناف ============ */

/** تحديث معاينة النموذج والهامش الحي أثناء الكتابة */
function updateProductPreview(): void {
  const g = (id: string) => (document.getElementById(id) as HTMLInputElement | null)?.value ?? '';
  const price = Math.round((parseFloat(g('f-price').replace(',', '.')) || 0) * 100);
  const cost = Math.round((parseFloat(g('f-cost').replace(',', '.')) || 0) * 100);
  const margin = price ? Math.round(((price - cost) / price) * 100) : 0;
  const mEl = document.getElementById('f-margin');
  if (mEl) mEl.innerHTML = `${esc(t('prod.margin'))}: <b class="${cost > price && price ? 'margin-bad' : ''}">${margin}%</b>`;
  const nameEl = document.getElementById('f-prev-name');
  if (nameEl) nameEl.textContent = g('f-ar') || g('f-en') || '—';
  const metaEl = document.getElementById('f-prev-meta');
  if (metaEl) metaEl.textContent = `${margin}% · ${(price / 100).toFixed(2)}`;
  const dot = document.getElementById('f-prev-dot') as HTMLElement | null;
  if (dot) dot.style.background = categoryColor(g('f-cat').trim());
}

function openProduct(id?: number): void {
  const p = state.products.find((x) => x.id === id);
  modal({
    title: p ? t('common.edit') : t('prod.addNew'),
    body: productForm(p, productCategories(state.products)),
    okLabel: t('common.save'),
    onOk: async () => {
      const nameAr = val('f-ar');
      const nameEn = val('f-en');
      if (!nameAr && !nameEn) return toast(t('prod.errName'), true);
      const price = toHalalas(val('f-price'));
      if (!(price > 0)) return toast(t('prod.errPrice'), true);
      const next = upsertProduct(state.products, {
        id: p?.id ?? Date.now(),
        nameAr: nameAr || nameEn,
        nameEn,
        price,
        cost: toHalalas(val('f-cost')),
        category: val('f-cat'),
        barcode: val('f-bar'),
        stock: Math.max(0, parseInt(val('f-stock'), 10) || 0),
        active: (document.getElementById('f-active') as HTMLInputElement).checked,
      });
      state.products = next;
      await persistProducts(next);
      closeModal();
      toast(t('prod.saved'));
      render();
    },
  });
}

/* ============ الإعدادات ============ */

async function persistSettings(): Promise<void> {
  await save('cfg', state.settings);
}

/** يقرأ حقول الهيئة من النموذج إلى إعدادات (بدون حفظ) */
function readZatcaForm(): ZatcaConfig {
  return {
    env: (val('z-env') as ZatcaEnv) || 'off',
    sellerName: val('z-name'),
    vatNumber: val('z-vat'),
    sellerUuid: val('z-uuid'),
    otp: val('z-otp'),
    csid: (document.getElementById('z-csid') as HTMLTextAreaElement)?.value.trim() ?? '',
    csidSecret: val('z-secret'),
    privateKey: (document.getElementById('z-key') as HTMLTextAreaElement)?.value.trim() ?? '',
    street: val('z-street'),
    building: val('z-building'),
    city: val('z-city'),
    district: val('z-district'),
    postal: val('z-postal'),
    crn: val('z-crn'),
    clearance: (document.getElementById('z-clearance') as HTMLInputElement | null)?.checked ?? false,
    complianceRequestId: val('z-compid'),
  };
}

/** يطبّق الإعدادات المقروءة من النموذج ويحفظها */
async function commitSettings(next: ZatcaConfig): Promise<void> {
  const s = state.settings;
  s.zatca = next;
  collectReceipt();
  await persistSettings();
  startOrdersPolling();
  render();
  toast(t('set.saved'));
}

/** يقرأ حقول ربط تطبيق الانتظار من النموذج (بدون حفظ) */
function readIntegrationForm() {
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

async function saveSettings(): Promise<void> {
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
  // التبديل إلى الإنتاج بلا شهادة = لا إرسال ممكن؛ ننبّه بدل الحفظ الصامت
  if (next.env === 'production' && s.zatca.env !== 'production' && !(next.csid.trim() && next.csidSecret?.trim())) {
    modal({
      title: t('zatca.env'),
      body: `<p class="warn">${esc(t('zatca.prodNeedsCert'))}</p>`,
      okLabel: t('common.save'),
      onOk: () => void commitSettings(next),
    });
    return;
  }
  await commitSettings(next);
}

/** فحص اتصال البوابة بالإعدادات المدخلة في النموذج (بدون حفظ) */
async function runZatcaProbe(): Promise<void> {
  const z = readZatcaForm();
  toast(state.settings.lang === 'en' ? 'Testing connection…' : 'جارٍ فحص الاتصال…');
  const r = await probeGateway(z);
  modal({
    title: t('zatca.probe'),
    body: `<p class="${r.ok ? '' : 'warn'}">${esc(r.message)}</p>`,
    okLabel: t('common.close'),
    onOk: () => closeModal(),
  });
}

/** توليد مفتاح + CSR محلياً وتعبئة الحقول */
async function runZatcaCsr(): Promise<void> {
  const z = readZatcaForm();
  if (!z.vatNumber.trim() || !z.sellerName.trim()) {
    return toast(state.settings.lang === 'en' ? 'Enter seller name and VAT number first' : 'أدخل اسم المنشأة والرقم الضريبي أولاً', true);
  }
  try {
    const r = await generateCsr(
      {
        commonName: z.sellerName.trim(),
        serialNumber: `1-CafePOS|2-POS|3-${z.sellerUuid || uuid()}`,
        organizationIdentifier: z.vatNumber.trim(),
        organizationUnitName: state.settings.receipt.pos || '1',
        organizationName: z.sellerName.trim(),
        countryName: 'SA',
        invoiceType: z.clearance ? '1100' : '0100',
        locationAddress: [z.street, z.building, z.city].filter(Boolean).join(' ') || 'Riyadh',
        industryBusinessCategory: 'Cafe',
      },
      z.env === 'production' ? 'production' : 'sandbox',
    );
    const keyEl = document.getElementById('z-key') as HTMLTextAreaElement | null;
    if (keyEl) keyEl.value = r.privateKeyPem;
    await save('zatca:csr', r.csrBase64);
    toast(t('zatca.csrDone'));
  } catch (e) {
    toast((e as Error).message, true);
  }
}

/** إصدار شهادة امتثال من CSR محفوظ + OTP */
async function runZatcaCompliance(): Promise<void> {
  const z = readZatcaForm();
  const csr = await load<string>('zatca:csr', '');
  if (!csr) return toast(t('zatca.needCsr'), true);
  if (!z.otp.trim()) return toast(t('zatca.needOtp'), true);
  const r = await issueComplianceCsid(z, csr);
  if (!r.ok || !r.binarySecurityToken) {
    return toast(`${t('zatca.failed')}: ${r.message}`, true);
  }
  const csidEl = document.getElementById('z-csid') as HTMLTextAreaElement | null;
  if (csidEl) csidEl.value = r.binarySecurityToken;
  const secEl = document.getElementById('z-secret') as HTMLInputElement | null;
  if (secEl && r.secret) secEl.value = r.secret;
  const idEl = document.getElementById('z-compid') as HTMLInputElement | null;
  if (idEl && r.requestID) idEl.value = r.requestID;
  toast(t('zatca.complianceDone'));
}

/** إصدار شهادة إنتاج من طلب امتثال ناجح */
async function runZatcaProduction(): Promise<void> {
  const z = readZatcaForm();
  const compId = (z.complianceRequestId || '').trim();
  if (!compId) return toast(t('zatca.needCompId'), true);
  if (!z.csid.trim() || !z.csidSecret?.trim()) return toast(t('zatca.needComplianceCreds'), true);
  const r = await issueProductionCsid(z, compId, z.csid, z.csidSecret);
  if (!r.ok || !r.binarySecurityToken) {
    return toast(`${t('zatca.failed')}: ${r.message}`, true);
  }
  const csidEl = document.getElementById('z-csid') as HTMLTextAreaElement | null;
  if (csidEl) csidEl.value = r.binarySecurityToken;
  const secEl = document.getElementById('z-secret') as HTMLInputElement | null;
  if (secEl && r.secret) secEl.value = r.secret;
  toast(t('zatca.productionDone'));
}

/** معاينة رمز QR لفاتورة تجريبية — للتحقق قبل الطباعة */
async function showZatcaQr(): Promise<void> {
  const z = readZatcaForm();
  if (!z.vatNumber.trim() || !z.sellerName.trim()) {
    return toast(state.settings.lang === 'en' ? 'Enter seller name and VAT number first' : 'أدخل اسم المنشأة والرقم الضريبي أولاً', true);
  }
  const { formatNo } = await import('./counter');
  const day = today();
  const sample: Invoice = {
    no: formatNo(state.settings.prefix, state.settings.digits, 1, day),
    uuid: '00000000-0000-4000-8000-000000000000',
    ts: new Date().toISOString(),
    lines: [],
    pay: 'cash',
    total: 3200,
    net: 2783,
    vat: 417,
    cost: 0,
    mode: 'incl',
  };
  const payload = zatcaQr(sample, z);
  const img = await QRCode.toDataURL(payload, { width: 220, margin: 1 });
  modal({
    title: t('zatca.qrPreview'),
    body: `<div style="text-align:center"><img alt="QR" src="${img}" style="width:220px;height:220px;image-rendering:pixelated"></div>
      <p class="muted" style="direction:ltr;text-align:left">${esc(zatcaQrPlain(sample, z))}</p>
      <p class="muted">${esc(t('zatca.qrHint'))}</p>`,
    okLabel: t('common.close'),
    onOk: () => closeModal(),
  });
}

/* ============ ربط تطبيق الانتظار ============ */

let ordersTimer: number | undefined;

/** يجلب الطلبات ويزامن الطابور ويحدّث مؤشر الحالة + يكشف الجديد وينبّه */
async function refreshOrders(): Promise<void> {
  const cfg = state.settings.integration;
  if (!cfg.enabled) {
    state.ordersStatus = 'off';
    return;
  }
  if (!integrationReady(cfg)) {
    state.ordersStatus = 'error';
    state.ordersError = t('orders.incomplete');
    render();
    return;
  }
  state.ordersStatus = 'connecting';
  try {
    await flushOrders(cfg); // إرسال أي تغييرات معلّقة أولاً
    const fresh = await listOrders(cfg);
    const isFirst = state.ordersSeenAt === '';
    const incoming = ordersAfter(fresh, state.ordersSeenAt);
    state.orders = fresh;
    state.ordersStatus = 'online';
    state.ordersError = '';
    if (!isFirst && incoming.length) {
      // لا قبول ولا طباعة تلقائياً: القرار يدوي في صفحة «الطلبات الواردة»
      state.ordersNew += incoming.length;
      alertNewOrder();
      toast(`${t('inc.newArrived')} (${incoming.length})`);
    }
    const newest = fresh.reduce((m, o) => (o.createdAt > m ? o.createdAt : m), state.ordersSeenAt);
    state.ordersSeenAt = newest;
    if (state.tab === 'incoming') state.ordersNew = 0;
  } catch (e) {
    state.ordersStatus = 'error';
    state.ordersError = (e as Error).message;
  }
  render();
}

function startOrdersPolling(): void {
  stopOrdersPolling();
  if (!state.settings.integration.enabled) return;
  void refreshOrders();
  const secs = Math.max(3, state.settings.integration.pollSeconds) * 1000;
  // استلام من البرنامج الآخر في الخلفية مهما كان التبويب الحالي
  ordersTimer = window.setInterval(() => {
    void refreshOrders();
  }, secs);
}

function stopOrdersPolling(): void {
  if (ordersTimer !== undefined) {
    clearInterval(ordersTimer);
    ordersTimer = undefined;
  }
}

/** اختبار الاتصال من الحقول الحالية (بدون حفظ) */
async function testIntegration(): Promise<void> {
  const cfg = { ...state.settings.integration, ...readIntegrationForm() };
  toast(state.settings.lang === 'en' ? 'Testing connection…' : 'جارٍ اختبار الاتصال…');
  const r = await testConnection(cfg);
  modal({
    title: t('set.intTest'),
    body: `<p class="${r.ok ? '' : 'warn'}">${esc(r.message)}</p>`,
    okLabel: t('common.close'),
    onOk: () => closeModal(),
  });
}

/** خروج ومسح بيانات الربط */
async function logoutIntegration(): Promise<void> {
  await ordersSignOut(state.settings.integration);
  state.settings.integration = {
    ...state.settings.integration,
    enabled: false,
    password: '',
  };
  state.orders = [];
  state.ordersStatus = 'off';
  await persistSettings();
  stopOrdersPolling();
  render();
  toast(t('set.intCleared'));
}

/** تغيير حالة طلب (تحديث محلي فوري ثم إرسال) */
async function changeOrderStatus(status: OrderStatus, num: string): Promise<void> {
  state.orders = state.orders.map((o) => (o.number === num ? { ...o, status } : o));
  render();
  try {
    await setOrderStatus(state.settings.integration, num, status);
    toast(`${t('orders.updated')} #${num}`);
  } catch (e) {
    toast(`${t('orders.updateFail')}: ${(e as Error).message}`, true);
  }
  void refreshOrders();
}

/* ============ صفحة طلب العميل ============ */

async function loadOrderMenu(): Promise<void> {
  const cfg = state.settings.integration;
  if (!integrationReady(cfg)) return;
  try {
    state.orderMenu = await listMenu(cfg);
  } catch {
    state.orderMenu = [];
  }
}

function addOrderItem(id: string): void {
  const m = state.orderMenu.find((x) => x.id === id);
  if (!m) return;
  const cart = state.orderCart;
  const found = cart.find((c) => c.id === id);
  if (found) found.qty += 1;
  else cart.push({ id: m.id, name: m.name, price: m.price, qty: 1 });
  render();
}

function decOrderItem(id: string): void {
  const cart = state.orderCart;
  const found = cart.find((c) => c.id === id);
  if (!found) return;
  found.qty -= 1;
  state.orderCart = cart.filter((c) => c.qty > 0);
  render();
}

async function submitOrder(): Promise<void> {
  const cfg = state.settings.integration;
  const name = val('o-name');
  const phone = val('o-phone');
  const type = (val('o-type') as 'pickup' | 'delivery') || 'pickup';
  const addr = val('o-addr');
  if (!phone) return toast(t('order.errPhone'), true);
  if (!state.orderCart.length) return toast(t('toast.errInput'), true);
  if (type === 'delivery' && !addr) return toast(t('order.errAddr'), true);
  try {
    const r = await createCustomerOrder(cfg, {
      name,
      phone,
      items: state.orderCart.map((c) => ({ id: c.id, name: c.name, quantity: c.qty })),
      deliveryType: type,
      address: addr,
    });
    state.orderCart = [];
    toast(`${t('order.ok')} #${r.number}`);
    render();
  } catch (e) {
    toast((e as Error).message, true);
  }
}

/** طباعة طلب البرنامج الآخر: نسخة كاشير + فاتورة (مدفوع/غير مدفوع) عبر الطابعة الحرارية */
async function printExternalOrder(num: string, paid: boolean): Promise<void> {
  const o = state.orders.find((x) => x.number === num);
  if (!o) return;
  const cfg = state.settings.receipt;
  const c = copyFor(cfg, t);
  const items = o.items.length ? o.items : [{ name: o.itemName, quantity: o.quantity }];
  const lines: Line[] = items.map((it, i) => ({
    id: i + 1,
    nameAr: it.name,
    nameEn: it.name,
    qty: it.quantity,
    price: 0,
    cost: 0,
  }));
  const inv: Invoice = {
    no: o.number,
    uuid: o.id || o.number,
    ts: o.createdAt || new Date().toISOString(),
    lines,
    pay: 'cash',
    total: 0,
    net: 0,
    vat: 0,
    cost: 0,
    mode: state.settings.vat,
    zatca: 'none',
    discount: 0,
    offerName: o.deliveryType === 'delivery' ? t('order.delivery') : t('order.pickup'),
  };
  const label = paid ? t('order.paid') : t('order.unpaid');
  const images: Parameters<typeof buildJob>[0] = [];
  if (cfg.template === 'thermal' && state.settings.integration.printCashierCopy) {
    images.push(imageData(await renderCashierReceipt(cfg, inv, c)));
  }
  images.push(imageData(await renderReceipt(cfg, inv, c, `${label} · ${c.order}#${o.number}`, state.settings.zatca)));
  await sendToPrinter(state.settings.ip, state.settings.port, buildJob(images));
  toast(t('toast.printed'));
}

/** طباعة فاتورة طلب العميل (مدفوعة/غير مدفوعة) */
async function printOrderInvoice(num: string, paid: boolean): Promise<void> {
  const cfg = state.settings.integration;
  try {
    const orders = await listOrders(cfg);
    const o = orders.find((x) => x.number === num);
    if (!o) return;
    const menu = await listMenu(cfg);
    const priceOfName = (nm: string) => menu.find((m) => m.name === nm)?.price ?? 0;
    const items = o.items.length ? o.items : [{ name: o.itemName, quantity: o.quantity }];
    const lines: Line[] = items.map((it, i) => ({
      id: i + 1,
      nameAr: it.name,
      nameEn: it.name,
      qty: it.quantity,
      price: priceOfName(it.name),
      cost: 0,
    }));
    const sum = lines.reduce((s, l) => s + l.qty * l.price, 0);
    const tax = calc(sum, state.settings.vat);
    const inv: Invoice = {
      no: o.number,
      uuid: o.id || o.number,
      ts: o.createdAt || new Date().toISOString(),
      lines,
      pay: 'cash',
      total: tax.total,
      net: tax.net,
      vat: tax.vat,
      cost: 0,
      mode: state.settings.vat,
      zatca: 'none',
    };
    const c = copyFor(state.settings.receipt, t);
    const label = paid ? t('order.paid') : t('order.unpaid');
    const img = await renderReceipt(state.settings.receipt, inv, c, label, state.settings.zatca);
    await sendToPrinter(state.settings.ip, state.settings.port, buildJob([imageData(img)]));
    toast(t('toast.printed'));
  } catch (e) {
    toast(`${t('toast.printFail')}: ${(e as Error).message}`, true);
  }
}

/* ============ الأحداث ============ */

document.addEventListener('click', async (ev) => {
  const el = (ev.target as HTMLElement).closest<HTMLElement>('button');
  if (!el) return;
  const d = el.dataset;

  if (d.tab) {
    state.tab = d.tab as Tab;
    if (state.tab === 'incoming') state.ordersNew = 0;
    if (state.tab === 'acct') {
      state.yearSales = await yearSales();
      await loadPeriod();
      await loadMonths();
      await loadMonthData();
    }
    if (state.tab === 'order') await loadOrderMenu();
    render();
    return;
  }
  if (d.add) {
    state.cart = addToCart(state.cart, +d.add);
    state.lastInvoice = undefined;
    state.lastCart = undefined;
    render();
    return;
  }
  if (d.dec) {
    state.cart = decFromCart(state.cart, +d.dec);
    render();
    return;
  }
  if (d.clear !== undefined) {
    if (state.cart.size > 0) {
      confirm(t('sell.clear'), () => {
        state.cart = new Map();
        state.lastInvoice = undefined;
        state.lastCart = undefined;
        render();
      });
    }
    return;
  }
  if (d.pay) {
    await checkout(d.pay as 'cash' | 'card');
    return;
  }
  if (d.undo !== undefined) {
    await undoCheckout();
    return;
  }
  if (d.void) {
    await voidInvoice(d.void);
    return;
  }
  if (d.help !== undefined) {
    showHelp();
    return;
  }
  if (d.goals !== undefined) {
    openGoals();
    return;
  }
  if (d.tour !== undefined) {
    showTour();
    return;
  }
  if (d.reprint) {
    // نعرّف بالـ uuid لا بالرقم: ترقيم الأيام السابقة كان يعيد INV-000001 فصار الرقم مكرراً
    const inv = state.invoices.find((i) => i.uuid === d.reprint);
    if (!inv) return;
    try {
      await printInvoice(inv);
      toast(t('toast.reprintOk'));
    } catch (e) {
      toast(`${t('toast.reprintFail')}: ${(e as Error).message}`, true);
    }
    return;
  }
  if (d.view) {
    const inv =
      state.invoices.find((i) => i.uuid === d.view) ??
      state.periodInvoices.find((i) => i.uuid === d.view || i.no === d.view) ??
      state.monthInvoices.find((i) => i.uuid === d.view || i.no === d.view);
    if (inv) await showInvoice(inv);
    return;
  }
  if (d.resend) {
    const inv = state.invoices.find((i) => i.uuid === d.resend);
    if (inv && !inv.voided) void sendToZatca(inv);
    return;
  }
  if (d.invfilter) {
    state.invFilter = d.invfilter as typeof state.invFilter;
    render();
    return;
  }
  if (d.newp !== undefined) return openProduct();
  if (d.edit) return openProduct(+d.edit);
  if (d.del) {
    const id = +d.del;
    const p = state.products.find((x) => x.id === id)!;
    confirm(`${t('common.delete')} — ${p.nameAr}`, async () => {
      // حذف ناعم: الاسم يبقى في الفواتير التاريخية
      state.products = p.active
        ? state.products.map((x) => (x.id === id ? { ...x, active: false } : x))
        : removeProduct(state.products, id);
      await persistProducts(state.products);
      toast(t('toast.removed'));
      render();
    });
    return;
  }
  if (d.cat !== undefined) {
    state.cat = d.cat;
    render();
    return;
  }
  if (d.pfilter) {
    state.prodFilter = d.pfilter as typeof state.prodFilter;
    render();
    return;
  }
  if (d.expProducts !== undefined) {
    const { exportProductsCsv } = await import('./exports');
    exportProductsCsv(state.products);
    return;
  }
  if (d.expInv !== undefined) {
    const { exportInvoicesCsv } = await import('./exports');
    const src = state.period === 'today' ? state.invoices : state.periodInvoices;
    exportInvoicesCsv(src, state.period);
    return;
  }
  if (d.shareDay !== undefined || d.copyDay !== undefined) {
    const { daySummaryText, shareWhatsApp, copyText } = await import('./exports');
    const { totals } = await import('./reports');
    const src = state.period === 'today' ? state.invoices : state.periodInvoices;
    const txt = daySummaryText(
      state.day,
      totals(src, state.period === 'today' ? state.expenses : []),
      src,
      state.settings.lang,
    );
    if (d.shareDay !== undefined) shareWhatsApp(txt);
    else await copyText(txt, t('rep.copied'));
    return;
  }
  if (d.rank) {
    state.rankKey = d.rank as 'qty' | 'profit';
    render();
    return;
  }
  if (d.period) {
    state.period = d.period as 'today' | 'week' | 'month';
    await loadPeriod();
    render();
    return;
  }
  if (d.month) {
    state.month = d.month;
    await loadMonthData();
    render();
    return;
  }
  if (d.adde !== undefined) {
    const amount = toHalalas(val('ea'));
    if (!val('en') || !(amount > 0)) return toast(t('toast.errInput'), true);
    const e: Expense = { id: Date.now(), ts: new Date().toISOString(), note: val('en'), amount };
    state.expenses = [...state.expenses, e];
    await save(`exp:${state.day}`, state.expenses);
    render();
    return;
  }
  if (d.dele) {
    state.expenses = state.expenses.filter((e) => e.id !== +d.dele!);
    await save(`exp:${state.day}`, state.expenses);
    render();
    return;
  }
  if (d.save !== undefined) return void (await saveSettings());
  if (d.logopick !== undefined) return pickLogo();
  if (d.logodel !== undefined) {
    state.settings.receipt.logo = '';
    await persistSettings();
    render();
    return;
  }
  if (d.preview !== undefined) return void (await paintPreview());
  if (d.export !== undefined) return void (await doExport());
  if (d.import !== undefined) return void (document.getElementById('file') as HTMLInputElement).click();
  if (d.resetday !== undefined) {
    await resetCounter();
    toast(t('set.resetDone'));
    return;
  }
  if (d.zprobe !== undefined) return void (await runZatcaProbe());
  if (d.zqr !== undefined) return void (await showZatcaQr());
  if (d.zcsr !== undefined) return void (await runZatcaCsr());
  if (d.zcompliance !== undefined) return void (await runZatcaCompliance());
  if (d.zproduction !== undefined) return void (await runZatcaProduction());
  if (d.aiRun !== undefined) return void (await runAI());
  if (d.aiSave !== undefined) return void (await saveAI());
  if (d.aiChat !== undefined) return void (await sendChat());
  if (d.aiOffers !== undefined) return void (await runOffers());
  if (d.toggleOffer) return void (await toggleOffer(d.toggleOffer, d.active === '1'));
  if (d.delOffer) return void (await removeOffer(d.delOffer));
  if (d.intTest !== undefined) return void (await testIntegration());
  if (d.intLogout !== undefined) return void (await logoutIntegration());
  if (d.ordersRefresh !== undefined) return void (await refreshOrders());
  if (d.setStatus && d.num) return void (await changeOrderStatus(d.setStatus as OrderStatus, d.num));
  if (d.printPaid) return void (await printOrderInvoice(d.printPaid, true));
  if (d.printUnpaid) return void (await printOrderInvoice(d.printUnpaid, false));
  if (d.printExt) {
    try {
      await printExternalOrder(d.printExt, true);
    } catch (e) {
      toast(`${t('toast.printFail')}: ${(e as Error).message}`, true);
    }
    return;
  }
  if (d.acceptOrder) {
    const num = d.acceptOrder;
    if (!state.acceptedOrders.includes(num)) state.acceptedOrders = [...state.acceptedOrders, num];
    await save('orders:accepted', state.acceptedOrders);
    toast(`${t('inc.accepted')} #${num}`);
    render();
    return;
  }
  if (d.rejectOrder) {
    const num = d.rejectOrder;
    state.acceptedOrders = state.acceptedOrders.filter((n) => n !== num);
    await save('orders:accepted', state.acceptedOrders);
    await changeOrderStatus('cancelled', num);
    return;
  }
  if (d.oadd) return void addOrderItem(d.oadd);
  if (d.odec) return void decOrderItem(d.odec);
  if (d.oclear !== undefined) {
    state.orderCart = [];
    render();
    return;
  }
  if (d.osubmit !== undefined) return void (await submitOrder());
});

document.addEventListener('keydown', (ev) => {
  const el = ev.target as HTMLInputElement;
  if (el.id === 'ai-chat-in' && ev.key === 'Enter') {
    ev.preventDefault();
    void sendChat();
  }
});

document.addEventListener('change', (ev) => {
  const el = ev.target as HTMLInputElement;
  if (el.id === 'ai-provider') {
    void (async () => {
      await saveAI();
      render();
    })();
  }
});

document.addEventListener('input', (ev) => {
  const el = ev.target as HTMLInputElement;
  if (el.id === 'prod-sort') {
    state.prodSort = el.value as typeof state.prodSort;
    render();
    return;
  }
  if (el.id.startsWith('f-')) {
    updateProductPreview();
    return;
  }
  if (el.id === 'inv-q') {
    state.invQuery = el.value;
    const pos = el.selectionStart;
    render();
    const again = document.getElementById('inv-q') as HTMLInputElement | null;
    again?.focus();
    again?.setSelectionRange(pos ?? 0, pos ?? 0);
    return;
  }
  // بحث باركود فوري في شاشة البيع: مطابقة دقيقة للباركود تضيف للسلة مباشرة
  if (el.id === 'q' && state.tab === 'sell') {
    const code = el.value.trim();
    const hit = code ? state.products.find((x) => x.active && x.barcode && x.barcode === code) : undefined;
    if (hit) {
      state.cart = addToCart(state.cart, hit.id);
      state.lastInvoice = undefined;
      state.lastCart = undefined;
      state.query = '';
      render();
      document.getElementById('q')?.focus();
      return;
    }
  }
  if (el.id === 'q') {
    state.query = el.value;
    const pos = el.selectionStart;
    render();
    const again = document.getElementById('q') as HTMLInputElement | null;
    again?.focus();
    again?.setSelectionRange(pos ?? 0, pos ?? 0);
    return;
  }
  if (el.id === 'r-scale') {
    const v = Number(el.value);
    state.settings.receipt.fontScale = v;
    const lbl = document.getElementById('fs-v');
    if (lbl) lbl.textContent = v.toFixed(2);
    void paintPreview();
    return;
  }
  if (el.id === 'ai-temp') {
    const lbl = document.getElementById('ai-temp-v');
    if (lbl) lbl.textContent = Number(el.value).toFixed(2);
    return;
  }
  if (el.id.startsWith('r-')) {
    collectReceipt();
    void paintPreview();
  }
});

document.addEventListener('change', async (ev) => {
  const el = ev.target as HTMLInputElement;
  if (el.id === 'logo' && el.files?.[0]) {
    await onFileLogo(el.files[0]);
    render();
    return;
  }
  if (el.id === 'file' && el.files?.[0]) {
    await doImport(el.files[0]);
    return;
  }
  if (el.id === 'lang') {
    state.settings.lang = el.value === 'en' ? 'en' : 'ar';
    await persistSettings();
    render();
    return;
  }
  if (el.id === 'o-type') {
    const w = document.getElementById('o-addr-wrap') as HTMLElement | null;
    if (w) w.style.display = el.value === 'delivery' ? 'block' : 'none';
    return;
  }
  if (el.id.startsWith('r-')) {
    collectReceipt();
    void paintPreview();
  }
});

init();
