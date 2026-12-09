import { state } from '../state';
import { Invoice, Line, deleteInvoice, saveInvoice, saveSettings, uuid, zatcaReady } from '../store';
import { t } from '../i18n';
import { esc, toast, modal, confirm, closeModal, celebrate } from '../ui/kit';
import { buildJob } from '../escpos';
import { sendToPrinter } from '../printer';
import { copyFor, copyLabels, renderCashierReceipt, renderReceipt } from '../receipt/render';
import { imageData } from '../receipt/canvas';
import { calc } from '../vat';
import { nextNo } from '../counter';
import { persistProducts, removeProduct, upsertProduct, deductStock, restoreStock, stockShortage, categories as productCategories, categoryColor } from '../products';
import { goalStats } from '../reports';
import { bestOfferForCart } from '../offers';
import { createOrderForInvoice } from '../integrations/orders';
import { productForm } from '../views/products';
import { render, toHalalas, val } from './helpers';
import { sendToZatca, signInvoiceForZatca } from './zatca-actions';

/** الطباعة الحرارية عبر TCP:9100 (المسار الأساسي) */
export async function printInvoice(inv: Invoice): Promise<void> {
  const cfg = state.settings.receipt;
  const c = copyFor(cfg, t);
  const images = [];
  if (cfg.template === 'thermal') {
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
export async function showInvoice(inv: Invoice): Promise<void> {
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

export async function checkout(pay: 'cash' | 'card'): Promise<void> {
  if (state.busy) return;
  const rows = [...state.cart].map(([id, qty]) => ({ p: state.products.find((x) => x.id === id)!, qty }));
  if (!rows.length) return toast(t('toast.errInput'), true);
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
    cost: p.cost,
  }));
  const sum = lines.reduce((s, l) => s + l.qty * l.price, 0);
  const cogs = lines.reduce((s, l) => s + l.qty * l.cost, 0);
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
  const signed = await signInvoiceForZatca(inv);
  state.invoices.push(inv);
  await saveInvoice(inv);
  if (state.settings.stock.track) {
    state.products = deductStock(state.products, lines);
    await persistProducts(state.products);
  }
  state.lastInvoice = inv;
  state.lastCart = new Map(state.cart);
  state.cart = new Map();
  render();

  if (state.settings.integration.enabled && state.settings.integration.createOnInvoice) {
    try {
      await createOrderForInvoice(
        state.settings.integration,
        inv,
        state.settings.receipt.employee,
      );
      await saveInvoice(inv); // حفظ ربط الرقم الكامل فور إضافته للفاتورة
    } catch (e) {
      toast(`${t('orders.createFail')}: ${(e as Error).message}`, true);
    }
  }

  try {
    await printInvoice(inv);
    toast(`${t('toast.printed')} ${inv.no}`);
  } catch (e) {
    toast(`${t('toast.printFail')}: ${(e as Error).message}`, true);
  }

  if (signed && zatcaReady(state.settings.zatca)) void sendToZatca(inv);
  state.busy = false;
  render();
  checkGoals();
}

/** كشف تحقيق هدف جديد بعد البيع والاحتفال به (مرة واحدة لكل فترة) */
export function checkGoals(): void {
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
export function openGoals(): void {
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
      await saveSettings(state.settings);
      closeModal();
      render();
      toast(t('set.saved'));
    },
  });
}

/** تراجع عن آخر بيع: حذف الفاتورة + إعادة المخزون + استعادة السلة */
export async function undoCheckout(): Promise<void> {
  const inv = state.lastInvoice;
  if (!inv || state.cart.size > 0) return;
  state.invoices = state.invoices.filter((i) => i.uuid !== inv.uuid);
  await deleteInvoice(inv);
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
export async function voidInvoice(key: string): Promise<void> {
  const inv = state.invoices.find((i) => (i.uuid || i.no) === key);
  if (!inv || inv.voided) return;
  confirm(`${t('sell.void')} — ${inv.no}`, async () => {
    inv.voided = true;
    inv.voidAt = new Date().toISOString();
    inv.voidReason = t('sell.void');
    await saveInvoice(inv);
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

/** تحديث معاينة نموذج المنتج والهامش الحي أثناء الكتابة */
export function updateProductPreview(): void {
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

/** فتح نموذج إضافة/تعديل منتج */
export function openProduct(id?: number): void {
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

/** تعديل رقم فاتورة و/أو ملاحظة إضافية عليها (لا يغيّر المستند الموقّع) */
export function editInvoice(inv: Invoice): void {
  modal({
    title: `${t('inv.edit')} — ${inv.no}`,
    body: `<p class="muted">${esc(t('inv.editHint'))}</p>
      <label>${esc(t('inv.editNo'))}</label><input id="ei-no" value="${esc(inv.no)}" dir="ltr">
      <label>${esc(t('inv.editNote'))}</label><input id="ei-note" value="${esc(inv.extraNote ?? '')}">`,
    okLabel: t('common.save'),
    onOk: async () => {
      const no = val('ei-no').trim();
      const note = val('ei-note').trim();
      if (!no) return toast(t('toast.errInput'), true);
      inv.no = no;
      inv.extraNote = note || undefined;
      await saveInvoice(inv);
      closeModal();
      render();
      toast(t('inv.edited'));
    },
  });
}

/** حذف ناعم/كامل لمنتج (يُستدعى من معالج الأحداث بعد تأكيد المستخدم) */
export async function deleteProduct(id: number): Promise<void> {
  const p = state.products.find((x) => x.id === id);
  if (!p) return;
  state.products = p.active
    ? state.products.map((x) => (x.id === id ? { ...x, active: false } : x))
    : removeProduct(state.products, id);
  await persistProducts(state.products);
  toast(t('toast.removed'));
  render();
}
