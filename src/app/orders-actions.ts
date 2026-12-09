import { state } from '../state';
import { Invoice, Line, save } from '../store';
import { t } from '../i18n';
import { esc, toast, modal, closeModal } from '../ui/kit';
import { buildJob } from '../escpos';
import { sendToPrinter } from '../printer';
import { copyFor, renderCashierReceipt, renderReceipt } from '../receipt/render';
import { imageData } from '../receipt/canvas';
import { calc } from '../vat';
import {
  createCustomerOrder,
  flush as flushOrders,
  integrationReady,
  listMenu,
  listOrders,
  ordersAfter,
  alertNewOrder,
  orderKeyOf,
  setInternalOrderStatus,
  setStatus as setOrderStatus,
  signOut as ordersSignOut,
  testConnection,
  type OrderStatus,
} from '../integrations/orders';
import { render, val } from './helpers';
import { persistSettings, readIntegrationForm } from './settings-actions';

let ordersTimer: number | undefined;

/** يجلب الطلبات ويزامن الطابور ويحدّث مؤشر الحالة + يكشف الجديد وينبّه */
export async function refreshOrders(): Promise<void> {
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
    await flushOrders(cfg);
    const fresh = await listOrders(cfg);
    const isFirst = state.ordersSeenAt === '';
    const incoming = ordersAfter(fresh, state.ordersSeenAt);
    state.orders = fresh;
    state.ordersStatus = 'online';
    state.ordersError = '';
    if (!isFirst && incoming.length) {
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

export function startOrdersPolling(): void {
  stopOrdersPolling();
  if (!state.settings.integration.enabled) return;
  void refreshOrders();
  const secs = Math.max(3, state.settings.integration.pollSeconds) * 1000;
  ordersTimer = window.setInterval(() => {
    void refreshOrders();
  }, secs);
}

export function stopOrdersPolling(): void {
  if (ordersTimer !== undefined) {
    clearInterval(ordersTimer);
    ordersTimer = undefined;
  }
}

/** اختبار الاتصال من الحقول الحالية (بدون حفظ) */
export async function testIntegration(): Promise<void> {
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
export async function logoutIntegration(): Promise<void> {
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

/** تغيير حالة طلب (تحديث محلي فوري ثم إرسال) — بالرقم أو بالمفتاح الفريد */
export async function changeOrderStatus(status: OrderStatus, num: string, key?: string): Promise<void> {
  const targetKey = key || num;
  state.orders = state.orders.map((o) =>
    o.key === targetKey || o.number === num ? { ...o, status } : o,
  );
  render();
  try {
    const order = state.orders.find((o) => o.key === targetKey) ??
      state.orders.find((o) => o.number === num);
    if (order?.source === 'internal') {
      await setInternalOrderStatus(state.settings.integration, order.invoiceNumber || num, status);
    } else {
      await setOrderStatus(state.settings.integration, num, status);
    }
    toast(`${t('orders.updated')} #${num}`);
  } catch (e) {
    toast(`${t('orders.updateFail')}: ${(e as Error).message}`, true);
  }
  void refreshOrders();
}

/* ============ صفحة طلب العميل ============ */

export async function loadOrderMenu(): Promise<void> {
  const cfg = state.settings.integration;
  if (!integrationReady(cfg)) return;
  try {
    state.orderMenu = await listMenu(cfg);
  } catch {
    state.orderMenu = [];
  }
}

export function addOrderItem(id: string): void {
  const m = state.orderMenu.find((x) => x.id === id);
  if (!m) return;
  const cart = state.orderCart;
  const found = cart.find((c) => c.id === id);
  if (found) found.qty += 1;
  else cart.push({ id: m.id, name: m.name, price: m.price, qty: 1 });
  render();
}

export function decOrderItem(id: string): void {
  const cart = state.orderCart;
  const found = cart.find((c) => c.id === id);
  if (!found) return;
  found.qty -= 1;
  state.orderCart = cart.filter((c) => c.qty > 0);
  render();
}

export async function submitOrder(): Promise<void> {
  const cfg = state.settings.integration;
  const name = val('o-name');
  const phone = val('o-phone');
  const rawType = val('o-type');
  const type = (rawType === 'pickup' || rawType === 'car_pickup' ? rawType : 'delivery') as
    | 'delivery'
    | 'pickup'
    | 'car_pickup';
  const addr = val('o-addr');
  const carDesc = type === 'car_pickup' ? val('o-car') : '';
  const coordMatch = addr.match(/(-?\d{1,3}(?:\.\d+)?)\s*[,،]\s*(-?\d{1,3}(?:\.\d+)?)/);
  const lat = coordMatch ? Number(coordMatch[1]) : null;
  const lng = coordMatch ? Number(coordMatch[2]) : null;
  const looksCoords = lat != null && lng != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  const notes = carDesc ? `${t('order.carPickup')}: ${carDesc}` : undefined;
  const address = [
    addr && !looksCoords ? addr : '',
    looksCoords ? '' : '',
  ].filter(Boolean).join(' — ') || (type === 'pickup' ? '' : addr);
  if (!phone) return toast(t('order.errPhone'), true);
  if (!state.orderCart.length) return toast(t('toast.errInput'), true);
  if (type === 'delivery' && !addr) return toast(t('order.errAddr'), true);
  try {
    const r = await createCustomerOrder(cfg, {
      name,
      phone,
      items: state.orderCart.map((c) => ({ id: c.id, name: c.name, quantity: c.qty })),
      deliveryType: type,
      address: type === 'pickup' ? '' : address,
      lat: looksCoords ? lat : null,
      lng: looksCoords ? lng : null,
      mapsUrl: looksCoords ? `https://www.google.com/maps?q=${lat},${lng}` : undefined,
      notes,
    });
    state.orderCart = [];
    toast(`${t('order.ok')} #${r.number}`);
    render();
  } catch (e) {
    toast((e as Error).message, true);
  }
}

/** قبول طلب وارد محلياً (قرار الموظف) */
export async function acceptOrder(num: string, key?: string): Promise<void> {
  const id = key || num;
  if (!state.acceptedOrders.includes(id)) state.acceptedOrders = [...state.acceptedOrders, id];
  await save('orders:accepted', state.acceptedOrders);
  toast(`${t('inc.accepted')} #${num}`);
  render();
}

/** رفض طلب وارد: إزالة القبول + إلغاء في البرنامج الآخر */
export async function rejectOrder(num: string, key?: string): Promise<void> {
  const id = key || num;
  state.acceptedOrders = state.acceptedOrders.filter((n) => n !== id && n !== num);
  await save('orders:accepted', state.acceptedOrders);
  await changeOrderStatus('cancelled', num, key);
}

const findOrder = (numOrKey: string) =>
  state.orders.find((o) => o.key === numOrKey) ?? state.orders.find((o) => o.number === numOrKey);

/** طباعة طلب البرنامج الآخر: نسخة كاشير + فاتورة (مدفوع/غير مدفوع) عبر الطابعة الحرارية */
export async function printExternalOrder(num: string, paid: boolean): Promise<void> {
  const o = findOrder(num);
  if (!o) return;
  const cfg = state.settings.receipt;
  const c = copyFor(cfg, t);
  const known = o.items.length ? o.items : [{ name: o.itemName, quantity: o.quantity, unitPrice: 0 }];
  const lines: Line[] = known.map((it, i) => ({
    id: i + 1,
    nameAr: it.name,
    nameEn: it.name,
    qty: it.quantity,
    price: it.unitPrice,
    cost: 0,
  }));
  const sum = lines.reduce((s, l) => s + l.qty * l.price, 0);
  const tax = calc(o.totalHalalas > 0 ? o.totalHalalas : sum, state.settings.vat);
  const inv: Invoice = {
    no: o.source === 'internal' && o.invoiceNumber ? o.invoiceNumber : o.number,
    uuid: o.id || o.number,
    ts: o.createdAt || new Date().toISOString(),
    lines,
    pay: o.payMethod,
    total: o.totalHalalas > 0 ? o.totalHalalas : tax.total,
    net: tax.net,
    vat: tax.vat,
    cost: 0,
    mode: state.settings.vat,
    zatca: 'none',
    discount: 0,
    offerName:
      o.deliveryType === 'delivery'
        ? t('order.delivery')
        : o.deliveryType === 'car_pickup'
          ? t('order.carPickup')
          : t('order.pickup'),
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
export async function printOrderInvoice(num: string, paid: boolean): Promise<void> {
  const cfg = state.settings.integration;
  try {
    const orders = await listOrders(cfg);
    const o = orders.find((x) => x.key === num) ?? orders.find((x) => x.number === num);
    if (!o) return;
    if (o.source === 'internal') {
      await printExternalOrder(o.key, paid);
      return;
    }
    const items = o.items.length
      ? o.items
      : [{ name: o.itemName, quantity: o.quantity, unitPrice: 0 }];
    const lines: Line[] = items.map((it, i) => ({
      id: i + 1,
      nameAr: it.name,
      nameEn: it.name,
      qty: it.quantity,
      price: it.unitPrice,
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
