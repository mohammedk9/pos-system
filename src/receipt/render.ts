import { ReceiptConfig, Template, money } from '../store';
import {
  PAD,
  Pen,
  W,
  center,
  centerBlock,
  crop,
  gap,
  hr,
  imageData,
  loadImage,
  makePen,
  pair,
  readyFonts,
} from './canvas';
import QRCode from 'qrcode';
import type { Invoice, ZatcaConfig } from '../store';
import { zatcaQr } from '../zatca/qr';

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
  const tall = document.createElement('canvas');
  tall.width = W;
  tall.height = 2400;
  const ctx = tall.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, tall.height);
  ctx.fillStyle = '#000';
  ctx.direction = rtl ? 'rtl' : 'ltr';

  const pen: Pen = makePen(ctx, rtl, cfg.fontScale);
  const vat = (inv.mode ?? 'none') !== 'none';
  const tpl: Template = cfg.template;

  // ===== الترويسة =====
  if (tpl === 'modern') {
    ctx.fillRect(0, 0, W, Math.round(8 * cfg.fontScale));
    gap(pen, 14);
  }

  if (cfg.showLogo && cfg.logo) {
    try {
      const img = await loadImage(cfg.logo);
      const w = Math.min(cfg.logoWidth, W - PAD * 4);
      const h = Math.round((img.height / img.width) * w);
      ctx.drawImage(img, (W - w) / 2, pen.y, w, Math.min(h, 320));
      pen.y += Math.min(h, 320) + 8;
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

  // ===== بيانات الفاتورة =====
  pair(pen, c.no, inv.no, 26, true);
  if (cfg.showDate) pair(pen, c.date, dateStr(inv.ts, cfg.lang === 'en' ? 'en' : 'ar'));
  if (cfg.showPay) pair(pen, inv.pay === 'card' ? c.card : c.cash, '', 22);
  if (tpl !== 'minimal') hr(pen, true);

  // ===== الأصناف =====
  for (const it of inv.lines) {
    const name = cfg.lang === 'both' ? [it.nameAr, it.nameEn].filter(Boolean).join(' / ') : cfg.lang === 'en' ? it.nameEn || it.nameAr : it.nameAr || it.nameEn;
    pair(pen, `${name}  ×${it.qty}`, money(it.qty * it.price), 24);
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
        ? zatcaQr(inv, zatca)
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

  // ===== التذييل =====
  gap(pen, 6);
  if (cfg.footerNote) centerBlock(pen, cfg.footerNote, 22);
  if (cfg.footerNote) gap(pen, 4);
  center(pen, vat ? c.notApproved : c.thanks, 20);
  if (vat) center(pen, inv.mode === 'add' ? c.pricesExcl : c.pricesIncl, 18);

  return crop(tall, pen.y + 8);
}

/** قائمة النسخ المطلوبة (نسخة العميل / نسخة المحل) */
export function copyLabels(c: ReceiptCopy, copies: 1 | 2): string[] {
  return copies === 2 ? [c.copyCustomer, c.copyStore] : [c.copyCustomer];
}

export { imageData };
