import { Cart } from './cart';
import { Expense, Invoice, Product, Settings } from './store';

export type Tab = 'sell' | 'products' | 'acct' | 'ai' | 'settings';
export type Period = 'today' | 'week' | 'month';

export interface State {
  settings: Settings;
  products: Product[];
  cart: Cart;
  invoices: Invoice[]; // فواتير اليوم
  periodInvoices: Invoice[]; // فواتير الفترة المختارة (أسبوع/شهر)
  expenses: Expense[]; // مصروفات اليوم
  day: string; // YYYY-MM-DD الحالي
  yearSales: number;
  aiText: string;
  aiBusy: boolean;
  aiError: string;
  query: string; // بحث الأصناف
  cat: string; // قسم محدد
  period: Period; // فترة التقارير
  rankKey: 'qty' | 'profit';
  tab: Tab;
  installPrompt: unknown;
}

export const state: State = {
  settings: {
    ip: '',
    port: 9100,
    vat: 'none',
    lang: 'ar',
    prefix: 'INV-',
    digits: 6,
    receipt: {
      storeName: '',
      storeNameEn: '',
      subtitle: '',
      subtitleEn: '',
      phone: '',
      taxNumber: '',
      address: '',
      logo: '',
      logoWidth: 260,
      showLogo: true,
      headerNote: '',
      footerNote: '',
      showQR: false,
      qrMode: 'invoice',
      qrUrl: '',
      template: 'classic',
      lang: 'ar',
      fontScale: 1,
      copies: 2,
      showDate: true,
      showPay: true,
    },
    ai: { provider: 'off', endpoint: 'http://localhost:11434', model: 'llama3.2', key: '', temperature: 0.4 },
    zatca: { env: 'off', csid: '', privateKey: '', otp: '', sellerUuid: '', sellerName: '', vatNumber: '' },
  },
  products: [],
  cart: new Map(),
  invoices: [],
  periodInvoices: [],
  expenses: [],
  day: '',
  yearSales: 0,
  aiText: '',
  aiBusy: false,
  aiError: '',
  query: '',
  cat: '',
  period: 'today',
  rankKey: 'qty',
  tab: 'sell',
  installPrompt: null,
};