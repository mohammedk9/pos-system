import { ReceiptConfig, Template, money } from '../store';
import {
  PAD,
  Pen,
  W,
  center,
  centerBlock,
  crop,
  drawLogo,
  gap,
  hr,
  imageData,
  loadImage,
  makePen,
  pair,
  pairAmount,
  pairBi,
  boxCenter,
  readyFonts,
} from './canvas';
import { drawCode128 } from './barcode';
import { loadRiyal } from './riyal';
import QRCode from 'qrcode';
import type { Invoice, ZatcaConfig } from '../store';
import { zatcaQr, zatcaQrPhase2 } from '../zatca/qr';

export interface ReceiptCopy {
  storeName: string;
  subtitle: string;
  invoice: string;
  receipt: string;
  copyCustomer: string;
  copyStore: string;
  no: string;
  date: string;
  cashier: string;
  item: string;
  qty: string;
  total: string;
  totalIncl: string;
  vatLine: string;
  netLine: string;
  beforeTaxLine: string;
  cash: string;
  card: string;
  thanks: string;
  notApproved: string;
  pricesIncl: string;
  pricesExcl: string;
  internal: string;
  taxNo: string;
  order: string;
  orderDate: string;
  printTime: string;
  pos: string;
  products: string;
  subtotal: string;
  note: string;
  promoQr: string;
}

export function copyFor(cfg: ReceiptConfig, t: (k: string) => string): ReceiptCopy {
  const rtl = cfg.lang !== 'en';
  return {
    storeName: (rtl ? cfg.storeName : cfg.storeNameEn) || cfg.storeName || cfg.storeNameEn,
    subtitle: (rtl ? cfg.subtitle : cfg.subtitleEn) || '',
    invoice: t('inv.invoice'),
    receipt: t('inv.receipt'),
    copyCustomer: t('inv.copyCustomer'),
    copyStore: t('inv.copyStore'),
    no: t('inv.no'),
    date: t('inv.date'),
    cashier: t('inv.cashier'),
    item: t('inv.item'),
    qty: t('inv.qty'),
    total: t('inv.total'),
    totalIncl: t('inv.totalIncl'),
    vatLine: t('inv.vat'),
    netLine: t('inv.net'),
    beforeTaxLine: t('inv.beforeTax'),
    cash: t('inv.cash'),
    card: t('inv.card'),
    thanks: t('inv.thanks'),
    notApproved: t('inv.notApproved'),
    pricesIncl: t('inv.pricesIncl'),
    pricesExcl: t('inv.pricesExcl'),
    internal: t('inv.internal'),
    taxNo: t('inv.taxNo'),
    order: t('inv.order'),
    orderDate: t('inv.orderDate'),
    printTime: t('inv.printTime'),
    pos: t('inv.pos'),
    products: t('inv.products'),
    subtotal: t('inv.subtotal'),
    note: t('inv.note'),
    promoQr: t('inv.promoQr'),
  };
}

const dateStr = (ts: string, lang: string) =>
  new Date(ts).toLocaleString(lang === 'en' ? 'en-GB' : 'ar-SA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

/** تاريخ/وقت بأرقام إنجليزية دائماً: DD/MM/YYYY HH:MM AM/PM */
function stampStr(ts: string | Date): string {
  const d = typeof ts === 'string' ? new Date(ts) : ts;
  const p = (n: number) => String(n).padStart(2, '0');
  const date = `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
  let h = d.getHours();
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${date} ${p(h)}:${p(d.getMinutes())} ${ampm}`;
}

/** رقم الطلب = الرقم التسلسلي في نهاية رقم الفاتورة (بلا أصفار بادئة) */
function orderNoOf(inv: Invoice): string {
  const m = inv.no.match(/(\d+)\s*$/);
  if (!m) return inv.no;
  const n = parseInt(m[1], 10);
  return Number.isFinite(n) ? String(n) : m[1];
}

/** منسّق المبلغ (رقم فقط) — رمز الريال يُ رسم كصورة بجانبه */
function moneyCur(_lang: string) {
  return { amt: (halalas: number) => (halalas / 100).toFixed(2) };
}

/** باركود تسويقي ثابت لكل الفواتير (لا علاقة له برقم الفاتورة أو ZATCA) — يُرسم إن فُعّل ووُجد رابط. */
async function drawPromoQr(cfg: ReceiptConfig, pen: Pen, c: ReceiptCopy, size: number): Promise<void> {
  const url = cfg.promoQrUrl?.trim();
  if (!cfg.showPromoQR || !url) return;
  gap(pen, 8);
  try {
    const qr = await loadImage(await QRCode.toDataURL(url, { width: size, margin: 0 }));
    pen.ctx.drawImage(qr, (W - size) / 2, pen.y, size, size);
    pen.y += size + 10;
  } catch {
    /* الباركود التسويقي فشل: لا نكسر الفاتورة */
    return;
  }
  center(pen, cfg.promoQrText?.trim() || c.promoQr, 20);
}

/** يرسم الفاتورة على Canvas according to cfg.template — نفس الدالة للمعاينة والطباعة */
export async function renderReceipt(
  cfg: ReceiptConfig,
  inv: Invoice,
  c: ReceiptCopy,
  copyLabel?: string,
  zatca?: ZatcaConfig,
): Promise<HTMLCanvasElement> {
  await readyFonts();
  const rtl = cfg.lang !== 'en';
  const tpl: Template = cfg.template;

  // القالب الحراري الجديد (80mm) — نسخة العميل الكاملة
  if (tpl === 'thermal') return renderThermal(cfg, inv, c, copyLabel, rtl, zatca);

  const tall = document.createElement('canvas');
  tall.width = W;
  tall.height = 2400;
  const ctx = tall.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, tall.height);
  ctx.fillStyle = '#000';
  ctx.direction = rtl ? 'rtl' : 'ltr';

  const pen: Pen = makePen(ctx, rtl, cfg.fontScale);
  pen.y = 0; // بلا فراغ أبيض فوق الشعار
  const vat = (inv.mode ?? 'none') !== 'none';

  // ===== الترويسة =====
  if (tpl === 'modern') {
    ctx.fillRect(0, 0, W, Math.round(8 * cfg.fontScale));
    gap(pen, 6);
  }

  if (cfg.showLogo && cfg.logo) {
    try {
      const img = await loadImage(cfg.logo);
      drawLogo(pen, img, Math.min(cfg.logoWidth, W - PAD * 2), 200);
    } catch {
      /* شعار تالف: نتجاهله */
    }
  }

  if (cfg.storeName) center(pen, c.storeName, 38, true);
  if (cfg.subtitle && cfg.subtitle !== cfg.storeName) center(pen, c.subtitle, 22);
  if (cfg.headerNote) centerBlock(pen, cfg.headerNote, 20);
  if (cfg.phone) center(pen, cfg.phone, 20);
  if (cfg.address) center(pen, cfg.address, 20);
  if (cfg.taxNumber) center(pen, `${c.taxNo}: ${cfg.taxNumber}`, 20);

  gap(pen, 4);
  center(pen, vat ? c.invoice : c.receipt, 24);
  if (copyLabel) center(pen, copyLabel, 26, true);
  hr(pen, tpl !== 'classic');

  // ===== بيانات الفاتورة (مضغوطة) =====
  pair(pen, c.no, inv.no, 22, true);
  if (cfg.showDate) pair(pen, c.date, dateStr(inv.ts, cfg.lang === 'en' ? 'en' : 'ar'), 18);
  if (cfg.showPay) pair(pen, inv.pay === 'card' ? c.card : c.cash, '', 18);
  if (inv.extraNote?.trim()) pair(pen, c.note, inv.extraNote.trim(), 18);
  if (tpl !== 'minimal') hr(pen, true);

  // ===== الأصناف =====
  for (const it of inv.lines) {
    const name = cfg.lang === 'both' ? [it.nameAr, it.nameEn].filter(Boolean).join(' / ') : cfg.lang === 'en' ? it.nameEn || it.nameAr : it.nameAr || it.nameEn;
    pair(pen, `${name}  ×${it.qty}`, money(it.qty * it.price), 26, true);
  }
  hr(pen, tpl === 'modern');

  // ===== الإجماليات =====
  if (vat) {
    pair(pen, c.totalIncl, money(inv.total), 30, true);
    pair(pen, c.vatLine, money(inv.vat), 22);
    pair(pen, c.netLine, money(inv.net), 22);
  } else {
    pair(pen, c.total, money(inv.total), 30, true);
  }

  // ===== QR =====
  if (cfg.showQR) {
    gap(pen, 8);
    // إن وُجد إعداد الهيئة نستخدم ترميز TLV المطابق للمواصفة
    const payload =
      zatca && cfg.qrMode === 'invoice'
        ? inv.signedXml && inv.invoiceHash && inv.signature && inv.publicKeyDerB64
          ? zatcaQrPhase2(
              inv,
              zatca,
              inv.invoiceHash,
              inv.signature,
              Uint8Array.from(atob(inv.publicKeyDerB64), (c) => c.charCodeAt(0)),
            )
          : zatcaQr(inv, zatca)
        : cfg.qrMode === 'url' && cfg.qrUrl
          ? cfg.qrUrl
          : `${inv.no}|${money(inv.total)}`;
    try {
      const qr = await loadImage(await QRCode.toDataURL(payload, { width: 240, margin: 0 }));
      ctx.drawImage(qr, (W - 240) / 2, pen.y, 240, 240);
      pen.y += 250;
    } catch {
      /* QR فشل: لا نكسر الفاتورة */
    }
    if (zatca && cfg.qrMode === 'invoice') center(pen, inv.uuid, 16);
  }
  await drawPromoQr(cfg, pen, c, 200);

  // ===== التذييل =====
  gap(pen, 6);
  if (cfg.footerNote) centerBlock(pen, cfg.footerNote, 22);
  if (cfg.footerNote) gap(pen, 4);
  center(pen, vat ? c.notApproved : c.thanks, 20);
  if (vat) center(pen, inv.mode === 'add' ? c.pricesExcl : c.pricesIncl, 18);

  return crop(tall, pen.y + 8);
}

/** اسم الصنف حسب لغة الفاتورة */
function lineName(cfg: ReceiptConfig, it: { nameAr: string; nameEn: string }): string {
  if (cfg.lang === 'both') return [it.nameAr, it.nameEn].filter(Boolean).join(' / ');
  return cfg.lang === 'en' ? it.nameEn || it.nameAr : it.nameAr || it.nameEn;
}

/** القالب الحراري الجديد (80mm) — نسخة العميل الكاملة بالمواصفات المطلوبة. */
async function renderThermal(
  cfg: ReceiptConfig,
  inv: Invoice,
  c: ReceiptCopy,
  copyLabel: string | undefined,
  rtl: boolean,
  zatca?: ZatcaConfig,
): Promise<HTMLCanvasElement> {
  const tall = document.createElement('canvas');
  tall.width = W;
  tall.height = 8000; // مرتفع بما يكفي لعدد غير محدود من المنتجات (يُقصّ لاحقاً)
  const ctx = tall.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, tall.height);
  ctx.fillStyle = '#000';
  ctx.direction = rtl ? 'rtl' : 'ltr';

  const pen: Pen = makePen(ctx, rtl, cfg.fontScale);
  pen.y = 0; // بلا فراغ أبيض فوق الشعار
  try {
    pen.riyal = await loadRiyal();
  } catch {
    /* فشل تحميل الرمز: نعرض الرقم فقط */
  }
  const { amt } = moneyCur(cfg.lang);
  const vat = (inv.mode ?? 'none') !== 'none';
  const subtotal = inv.lines.reduce((s, l) => s + l.qty * l.price, 0);

  // ===== الترويسة (مضغوطة: شعار بلا فراغ قبله، اسم سطر واحد) =====
  if (cfg.showLogo && cfg.logo) {
    try {
      const img = await loadImage(cfg.logo);
      drawLogo(pen, img, Math.min(cfg.logoWidth, W - PAD * 2), 200);
    } catch {
      /* شعار تالف: نتجاهله */
    }
  }
  const nameLine = [cfg.storeNameEn, cfg.storeName].filter(Boolean).join(' | ');
  if (nameLine) center(pen, nameLine, 20);
  center(pen, vat ? c.invoice : c.receipt, 28, true);
  if (copyLabel) center(pen, copyLabel, 20, true);
  if (cfg.headerNote) centerBlock(pen, cfg.headerNote, 16);
  hr(pen, false);

  // ===== بيانات الفاتورة (مضغوطة: صفوف قصيرة بلا وقت طباعة) =====
  if (cfg.showDate) pair(pen, c.orderDate, stampStr(inv.ts), 18);
  pair(pen, c.no, inv.no, 20, true);
  pair(pen, c.cashier, cfg.employee || '-', 18);
  pair(pen, c.pos, cfg.pos || '-', 18);
  if (inv.extraNote?.trim()) pair(pen, c.note, inv.extraNote.trim(), 18);
  hr(pen, false);

  // ===== رقم الطلب =====
  boxCenter(pen, `${c.order}#${orderNoOf(inv)}`, 40);

  // ===== جدول المنتجات (بارز للعميل) =====
  pair(pen, c.products, c.total, 26, true);
  hr(pen, false);
  for (const it of inv.lines) {
    pairAmount(pen, lineName(cfg, it), amt(it.qty * it.price), 26, true);
    pair(pen, `${c.qty} ${it.qty}X (${amt(it.price)})`, '', 18);
    hr(pen, false);
  }

  // ===== الدفع والمجاميع =====
  hr(pen, true); // خط منقّط
  const payLabel = inv.pay === 'card' ? `${c.card} - Card` : `${c.cash} - Cash`;
  pairAmount(pen, payLabel, amt(inv.total), 24);
  hr(pen, false); // خط متصل
  pairAmount(pen, c.subtotal, amt(subtotal), 24);
  if (inv.discount && inv.discount > 0) {
    const dl = `${cfg.lang === 'en' ? 'Discount' : 'خصم'}${inv.offerName ? ` (${inv.offerName})` : ''}`;
    pairAmount(pen, dl, `- ${amt(inv.discount)}`, 22);
  }
  pairAmount(pen, c.total, amt(inv.total), 32, true);
  hr(pen, true); // خط منقّط

  // ===== التذييل: QR اختياري ثم باركود Code128 + الرقم =====
  if (cfg.showQR) {
    gap(pen, 6);
    const payload =
      zatca && cfg.qrMode === 'invoice'
        ? inv.signedXml && inv.invoiceHash && inv.signature && inv.publicKeyDerB64
          ? zatcaQrPhase2(
              inv,
              zatca,
              inv.invoiceHash,
              inv.signature,
              Uint8Array.from(atob(inv.publicKeyDerB64), (c) => c.charCodeAt(0)),
            )
          : zatcaQr(inv, zatca)
        : cfg.qrMode === 'url' && cfg.qrUrl
          ? cfg.qrUrl
          : `${inv.no}|${amt(inv.total)}`;
    try {
      const qr = await loadImage(await QRCode.toDataURL(payload, { width: 220, margin: 0 }));
      ctx.drawImage(qr, (W - 220) / 2, pen.y, 220, 220);
      pen.y += 230;
    } catch {
      /* QR فشل: لا نكسر الفاتورة */
    }
  }
  await drawPromoQr(cfg, pen, c, 180);
  gap(pen, 6);
  drawCode128(ctx, inv.no, W / 2, Math.round(pen.y), W - PAD * 4, 120);
  pen.y += 132;
  center(pen, inv.no, 22, true);

  // ===== عبارات التذييل =====
  gap(pen, 4);
  if (cfg.footerNote) centerBlock(pen, cfg.footerNote, 18);
  if (vat) center(pen, inv.mode === 'add' ? c.pricesExcl : c.pricesIncl, 16);

  return crop(tall, pen.y + 8);
}

/** نسخة الكاشير الصغيرة — تفاصيل الطلب فقط (الأصناف + الإجمالي). */
export async function renderCashierReceipt(cfg: ReceiptConfig, inv: Invoice, c: ReceiptCopy): Promise<HTMLCanvasElement> {
  await readyFonts();
  const rtl = cfg.lang !== 'en';
  const tall = document.createElement('canvas');
  tall.width = W;
  tall.height = 5000;
  const ctx = tall.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, tall.height);
  ctx.fillStyle = '#000';
  ctx.direction = rtl ? 'rtl' : 'ltr';

  const pen: Pen = makePen(ctx, rtl, cfg.fontScale);
  pen.y = 0;
  try {
    pen.riyal = await loadRiyal();
  } catch {
    /* فشل تحميل الرمز: نعرض الرقم فقط */
  }
  const { amt } = moneyCur(cfg.lang);

  const nameLine = [cfg.storeNameEn, cfg.storeName].filter(Boolean).join(' | ');
  center(pen, nameLine || c.storeName, 24, true);
  center(pen, c.copyStore, 18);
  hr(pen, true);

  boxCenter(pen, `${c.order}#${orderNoOf(inv)}`, 34);
  pair(pen, c.no, inv.no, 20);
  hr(pen, false);

  pair(pen, c.products, c.total, 22, true);
  hr(pen, false);
  for (const it of inv.lines) {
    pairAmount(pen, lineName(cfg, it), amt(it.qty * it.price), 22);
    pair(pen, `${c.qty} ${it.qty}X (${amt(it.price)})`, '', 16);
    hr(pen, false);
  }

  hr(pen, true);
  if (inv.discount && inv.discount > 0) {
    const dl = `${cfg.lang === 'en' ? 'Discount' : 'خصم'}${inv.offerName ? ` (${inv.offerName})` : ''}`;
    pairAmount(pen, dl, `- ${amt(inv.discount)}`, 20);
  }
  pairAmount(pen, c.total, amt(inv.total), 28, true);

  return crop(tall, pen.y + 8);
}

/** قائمة النسخ المطلوبة (نسخة العميل / نسخة المحل) */
export function copyLabels(c: ReceiptCopy, copies: 1 | 2): string[] {
  return copies === 2 ? [c.copyCustomer, c.copyStore] : [c.copyCustomer];
}

export { imageData };
