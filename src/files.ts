import { state } from './state';
import { Product, load, saveSettings, stripSecrets, allKeys, mergeSettings, save } from './store';
import { migrateProducts } from './store';
import { toast } from './ui/kit';
import { t } from './i18n';

/** اختيار شعار وتصغيره إلى dataURL مناسب لذاكرة الجهاز */
export function pickLogo(): void {
  (document.getElementById('logo') as HTMLInputElement | null)?.click();
}

export async function onFileLogo(file: File): Promise<void> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = reject;
    fr.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = reject;
    i.src = dataUrl;
  });
  // تصغير الشعار إلى عرض ≤ 300px لتجنّب امتلاء التخزين
  const maxW = 300;
  const scale = Math.min(1, maxW / img.width);
  const w = Math.round(img.width * scale);
  const h = Math.round(img.height * scale);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d')!.drawImage(img, 0, 0, w, h);
  state.settings.receipt.logo = c.toDataURL('image/png');
  await saveSettings(state.settings);
  toast(t('set.saved'));
}

/** تصدير كل البيانات كنسخة JSON (بلا أسرار ولا طابور مزامنة ولا مفتاح تشفير) */
export async function doExport(): Promise<void> {
  const keys = await allKeys();
  const dump: Record<string, unknown> = {};
  for (const k of keys) {
    if (k === 'orders:outbox') continue; // لا نُصدّر طابور المزامنة
    if (k.startsWith('secrets:')) continue; // لا نُصدّر الأسرار المشفّرة ولا مفتاح الجهاز
    const v = await load<unknown>(k, null);
    if (k === 'cfg' && v && typeof v === 'object') {
      // استبعاد كل الأسرار وبيانات ربط Supabase من النسخة الاحتياطية
      const clean = stripSecrets(mergeSettings(v));
      clean.integration = {
        enabled: false, url: '', anonKey: '', email: '', password: '', pollSeconds: 7, createOnInvoice: false, receiveOrders: true, autoPrint: false, printCashierCopy: true,
      };
      dump[k] = clean;
      continue;
    }
    dump[k] = v;
  }
  const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `pos-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  toast(t('toast.exported'));
}

/** استيراد نسخة احتياطية (مع الحفاظ على بيانات الربط المحلية) */
export async function doImport(file: File): Promise<void> {
  try {
    const text = await file.text();
    const dump = JSON.parse(text) as Record<string, unknown>;
    const keepIntegration = state.settings.integration;
    const keepSecrets = {
      aiKey: state.settings.ai.key,
      zatcaCsid: state.settings.zatca.csid,
      zatcaPrivateKey: state.settings.zatca.privateKey,
      zatcaOtp: state.settings.zatca.otp,
      zatcaCsidSecret: state.settings.zatca.csidSecret ?? '',
      supabasePassword: state.settings.integration.password,
    };
    for (const [k, v] of Object.entries(dump)) {
      if (k === 'orders:outbox') continue;
      if (k.startsWith('secrets:')) continue; // لا نستورد أسراراً من ملف خارجي أبداً
      if (k === 'cfg' && v && typeof v === 'object') {
        const merged = mergeSettings(v);
        merged.integration = keepIntegration; // لا نستبدل بيانات الربط
        merged.ai.key = keepSecrets.aiKey;
        merged.zatca.csid = keepSecrets.zatcaCsid;
        merged.zatca.privateKey = keepSecrets.zatcaPrivateKey;
        merged.zatca.otp = keepSecrets.zatcaOtp;
        merged.zatca.csidSecret = keepSecrets.zatcaCsidSecret || undefined;
        await saveSettings(merged);
        continue;
      }
      await save(k, v);
    }
    state.products = migrateProducts(dump.products);
    toast(t('toast.imported'));
    location.reload();
  } catch {
    toast(t('toast.errInput'), true);
  }
}

export type { Product };