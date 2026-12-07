import { copyFor, renderReceipt } from './receipt/render';
import { t } from './i18n';
import { state } from './state';
import { Invoice } from './store';
import { formatNo } from './counter';

/** يقرأ حقول مصمّم الفاتورة من الصفحة إلى الإعدادات */
export function collectReceipt(): void {
  const r = state.settings.receipt;
  const g = (id: string) => (document.getElementById(id) as HTMLInputElement | null)?.value.trim() ?? '';
  const chk = (id: string) => (document.getElementById(id) as HTMLInputElement | null)?.checked ?? false;
  const set = <K extends keyof typeof r>(k: K, v: (typeof r)[K]) => {
    r[k] = v;
  };

  set('storeName', g('r-sname'));
  set('storeNameEn', g('r-snameen'));
  set('subtitle', g('r-sub'));
  set('phone', g('r-phone'));
  set('taxNumber', g('r-tax'));
  set('address', g('r-addr'));
  set('headerNote', g('r-hnote'));
  set('footerNote', g('r-fnote'));
  set('employee', g('r-emp'));
  set('pos', g('r-pos'));
  set('logoWidth', Number(g('r-logoW')) || r.logoWidth);
  set('template', (g('r-tpl') as typeof r.template) || r.template);
  set('lang', (g('r-lang') as typeof r.lang) || r.lang);
  set('copies', g('r-copies') === '1' ? 1 : 2);
  set('showLogo', chk('r-showlogo'));
  set('showQR', chk('r-showqr'));
  set('showPromoQR', chk('r-showpromoqr'));
  set('showDate', chk('r-showdate'));
  set('showPay', chk('r-showpay'));

  const mode = document.getElementById('r-qrMode') as HTMLSelectElement | null;
  if (mode) set('qrMode', mode.value as typeof r.qrMode);
  if (r.qrMode === 'url') set('qrUrl', g('r-qrUrl'));
  // الباركود التسويقي: تُقرأ حقوله فقط عند ظهورها (حتى لا يُمسح الرابط عند إيقاف الخيار مؤقتاً)
  const promoUrl = document.getElementById('r-promoQrUrl') as HTMLInputElement | null;
  if (promoUrl) set('promoQrUrl', promoUrl.value.trim());
  const promoText = document.getElementById('r-promoQrText') as HTMLInputElement | null;
  if (promoText) set('promoQrText', promoText.value.trim());
}

/** فاتورة تجريبية للمعاينة */
function sampleInvoice(): Invoice {
  const p = state.products.filter((x) => x.active).slice(0, 3);
  const lines = (p.length ? p : [{ id: 1, nameAr: 'لاتيه', nameEn: 'Latte', price: 1600, cost: 600 }]).map((x) => ({
    id: x.id,
    nameAr: x.nameAr,
    nameEn: x.nameEn,
    qty: 2,
    price: x.price,
    cost: x.cost,
  }));
  const sum = lines.reduce((s, l) => s + l.qty * l.price, 0);
  const vat = state.settings.vat === 'incl' ? Math.round((sum * 15) / 115) : 0;
  return {
    no: formatNo(state.settings.prefix, state.settings.digits, 1, state.day || new Date().toLocaleDateString('en-CA')),
    uuid: '00000000-0000-4000-8000-000000000000',
    ts: new Date().toISOString(),
    lines,
    pay: 'cash',
    total: sum,
    net: sum - vat,
    vat,
    cost: lines.reduce((s, l) => s + l.qty * l.cost, 0),
    mode: state.settings.vat,
  };
}

/** يرسم المعاينة الحيّة على <canvas id="preview"> */
export async function paintPreview(): Promise<void> {
  const canvas = document.getElementById('preview') as HTMLCanvasElement | null;
  if (!canvas) return;
  const cfg = state.settings.receipt;
  const c = copyFor(cfg, t);
  const img = await renderReceipt(cfg, sampleInvoice(), c, c.copyCustomer, state.settings.zatca);
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0);
}