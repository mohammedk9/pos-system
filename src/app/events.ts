import { state } from '../state';
import type { Tab } from '../state';
import { Expense, save, today } from '../store';
import { t } from '../i18n';
import { toast, confirm } from '../ui/kit';
import { addToCart, decFromCart } from '../cart';
import { resetCounter } from '../counter';
import { mergeImportedProducts, persistProducts } from '../products';
import { loadExpenses, loadInvoices, recentInvoices, yearSales, listMonths, loadMonth, invoicesBetween, previousRange, invoicesRange, shiftDay } from '../reports';
import { doExport, doImport, pickLogo, onFileLogo } from '../files';
import { paintPreview, collectReceipt } from '../preview';
import { runAI, saveAI, runOffers, toggleOffer, removeOffer, sendChat } from '../ai-actions';
import { dismissSetupBar, showHelp, showTour } from '../guide';
import { render, toHalalas, val } from './helpers';
import { checkout, deleteProduct, editInvoice, openGoals, openProduct, printInvoice, showInvoice, updateProductPreview, undoCheckout, voidInvoice } from './checkout';
import { runZatcaCompliance, runZatcaCsr, runZatcaProbe, runZatcaProduction, sendToZatca, showZatcaQr } from './zatca-actions';
import { persistSettings, saveSettingsForm } from './settings-actions';
import {
  acceptOrder, addOrderItem, changeOrderStatus, decOrderItem, loadOrderMenu, logoutIntegration,
  printExternalOrder, printOrderInvoice, refreshOrders, rejectOrder, startOrdersPolling, stopOrdersPolling, submitOrder, testIntegration,
} from './orders-actions';
import type { OrderStatus } from '../integrations/orders';

const polling = { start: startOrdersPolling, stop: stopOrdersPolling };

/** تحميل بيانات اليوم واختيار الفترة الافتراضية */
export async function loadDay(force = false): Promise<void> {
  const d = today();
  if (!force && state.day === d) return;
  state.day = d;
  [state.invoices, state.expenses] = await Promise.all([loadInvoices(d), loadExpenses(d)]);
  state.cart = new Map();
  if (state.period === 'today' || !state.periodInvoices.length) state.periodInvoices = state.invoices;
}

/** تحميل فواتير ومصروفات الفترة المختارة (سريعة/يوم محدد/نطاق مخصص) */
export async function loadPeriod(): Promise<void> {
  if (state.period === 'today') {
    state.periodInvoices = state.invoices;
    state.periodExpenses = state.expenses;
    state.prevInvoices = await loadInvoices(shiftDay(state.day, -1));
    return;
  }
  if (state.period === 'yesterday') {
    const y = shiftDay(state.day, -1);
    const range = await invoicesBetween(y, y);
    state.periodInvoices = range.invoices;
    state.periodExpenses = range.expenses;
    state.prevInvoices = await loadInvoices(shiftDay(y, -1));
    return;
  }
  if (state.period === 'day') {
    const d = state.periodDay || state.day;
    const range = await invoicesBetween(d, d);
    state.periodInvoices = range.invoices;
    state.periodExpenses = range.expenses;
    state.prevInvoices = await loadInvoices(shiftDay(d, -1));
    return;
  }
  if (state.period === 'custom') {
    const from = state.periodFrom;
    const to = state.periodTo;
    if (!from || !to || from > to) {
      state.periodInvoices = [];
      state.periodExpenses = [];
      state.prevInvoices = [];
      return;
    }
    const range = await invoicesBetween(from, to);
    state.periodInvoices = range.invoices;
    state.periodExpenses = range.expenses;
    const prev = previousRange(from, to);
    state.prevInvoices = (await invoicesBetween(prev.from, prev.to)).invoices;
    return;
  }
  const days = state.period === 'week' ? 7 : 30;
  state.periodInvoices = await recentInvoices(days);
  state.prevInvoices = await invoicesRange(shiftDay(state.day, -days), days);
  const from = shiftDay(state.day, -(days - 1));
  state.periodExpenses = (await invoicesBetween(from, state.day)).expenses;
}

/** تحميل قائمة الأشهر واختيار الشهر الحالي إن لم يُحدَّد */
export async function loadMonths(): Promise<void> {
  state.months = await listMonths();
  if (!state.month || !state.months.includes(state.month)) {
    state.month = state.months[0] ?? '';
  }
}

/** تحميل بيانات الشهر المختار (فواتير + مصروفات) */
export async function loadMonthData(): Promise<void> {
  if (!state.month) {
    state.monthInvoices = [];
    state.monthExpenses = [];
    return;
  }
  const r = await loadMonth(state.month);
  state.monthInvoices = r.invoices;
  state.monthExpenses = r.expenses;
}

export async function checkDay(): Promise<void> {
  if (state.day === today()) return;
  await loadDay(true);
  state.yearSales = await yearSales();
  render();
  toast(state.settings.lang === 'en' ? 'New day started — numbering reset' : 'بدأ يوم جديد — تم تصفير الترقيم');
}


function bindClick(): void {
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
    if (d.setupDismiss !== undefined) {
      await dismissSetupBar();
      render();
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
    if (d.editinv) {
      const inv =
        state.invoices.find((i) => i.uuid === d.editinv || i.no === d.editinv) ??
        state.periodInvoices.find((i) => i.uuid === d.editinv || i.no === d.editinv) ??
        state.monthInvoices.find((i) => i.uuid === d.editinv || i.no === d.editinv);
      if (inv) editInvoice(inv);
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
      confirm(`${t('common.delete')} — ${p.nameAr}`, () => void deleteProduct(id));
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
      const { exportProductsCsv } = await import('../exports');
      exportProductsCsv(state.products);
      return;
    }
    if (d.impProducts !== undefined) {
      (document.getElementById('products-csv') as HTMLInputElement | null)?.click();
      return;
    }
    if (d.expInv !== undefined) {
      const { exportInvoicesCsv } = await import('../exports');
      const src = state.period === 'today' ? state.invoices : state.periodInvoices;
      exportInvoicesCsv(src, state.period);
      return;
    }
    if (d.shareDay !== undefined || d.copyDay !== undefined) {
      const { daySummaryText, shareWhatsApp, copyText } = await import('../exports');
      const { totals } = await import('../reports');
      const src = state.period === 'today' ? state.invoices : state.periodInvoices;
      const txt = daySummaryText(state.day, totals(src, state.period === 'today' ? state.expenses : []), src, state.settings.lang);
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
      state.period = d.period as typeof state.period;
      if (state.period === 'day' && !state.periodDay) state.periodDay = state.day;
      if (state.period === 'custom') {
        if (!state.periodFrom) state.periodFrom = shiftDay(state.day, -6);
        if (!state.periodTo) state.periodTo = state.day;
        if (state.periodFrom > state.periodTo) state.periodFrom = state.periodTo;
      }
      await loadPeriod();
      render();
      return;
    }
    if (d.periodPrev !== undefined) {
      state.periodDay = shiftDay(state.periodDay || state.day, -1);
      await loadPeriod();
      render();
      return;
    }
    if (d.periodNext !== undefined) {
      const next = shiftDay(state.periodDay || state.day, 1);
      if (next <= state.day) state.periodDay = next;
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
    await handleSettingsClick(d);
  });
}


async function handleSettingsClick(d: DOMStringMap): Promise<void> {
  if (d.save !== undefined) return void (await saveSettingsForm(polling));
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
  if (d.setStatus && d.num) return void (await changeOrderStatus(d.setStatus as OrderStatus, d.num, d.key));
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
  if (d.acceptOrder) return void (await acceptOrder(d.num || d.acceptOrder, d.acceptOrder));
  if (d.rejectOrder) return void (await rejectOrder(d.num || d.rejectOrder, d.rejectOrder));
  if (d.oadd) return void addOrderItem(d.oadd);
  if (d.odec) return void decOrderItem(d.odec);
  if (d.oclear !== undefined) {
    state.orderCart = [];
    render();
    return;
  }
  if (d.osubmit !== undefined) return void (await submitOrder());
}

function bindInputs(): void {
  document.addEventListener('keydown', (ev) => {
    const el = ev.target as HTMLInputElement;
    if (el.id === 'ai-chat-in' && ev.key === 'Enter') {
      ev.preventDefault();
      void sendChat();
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
    if (el.id === 'ai-provider') {
      await saveAI();
      render();
      return;
    }
    if (el.id === 'logo' && el.files?.[0]) {
      await onFileLogo(el.files[0]);
      render();
      return;
    }
    if (el.id === 'file' && el.files?.[0]) {
      await doImport(el.files[0]);
      return;
    }
    if (el.id === 'products-csv' && el.files?.[0]) {
      try {
        const { parseCsv, csvRowsToProducts } = await import('../exports');
        const imported = csvRowsToProducts(parseCsv(await el.files[0].text()));
        if (!imported.length) {
          toast(t('prod.importCsvEmpty'), true);
          return;
        }
        const merged = mergeImportedProducts(state.products, imported);
        state.products = merged.list;
        await persistProducts(state.products);
        toast(`${t('prod.importCsvDone')} (${merged.added} + ${merged.updated})`);
        render();
      } catch {
        toast(t('prod.importCsvEmpty'), true);
      } finally {
        el.value = '';
      }
      return;
    }
    if (el.id === 'period-day' && el.value) {
      state.period = 'day';
      state.periodDay = el.value > state.day ? state.day : el.value;
      await loadPeriod();
      render();
      return;
    }
    if ((el.id === 'period-from' || el.id === 'period-to') && el.value) {
      state.period = 'custom';
      if (el.id === 'period-from') state.periodFrom = el.value;
      else state.periodTo = el.value;
      if (state.periodFrom && state.periodTo && state.periodFrom > state.periodTo) {
        if (el.id === 'period-from') state.periodTo = state.periodFrom;
        else state.periodFrom = state.periodTo;
      }
      await loadPeriod();
      render();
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
      const car = document.getElementById('o-car-wrap') as HTMLElement | null;
      if (w) w.style.display = el.value === 'pickup' ? 'none' : 'block';
      if (car) car.hidden = el.value !== 'car_pickup';
      return;
    }
    if (el.id.startsWith('r-')) {
      collectReceipt();
      void paintPreview();
    }
  });
}

/** تسجيل كل معالجات أحداث الواجهة */
export function bindEvents(): void {
  bindClick();
  bindInputs();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      void checkDay();
      if (state.settings.integration.enabled) void refreshOrders();
    }
  });
}
