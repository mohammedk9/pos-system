import { Cart } from './cart';
import { Expense, Invoice, Product, Settings } from './store';
import type { MenuItem } from './integrations/orders';

export type Tab = 'sell' | 'products' | 'acct' | 'ai' | 'settings' | 'orders' | 'order';
export type Period = 'today' | 'week' | 'month';
export type OrdersStatus = 'off' | 'connecting' | 'online' | 'error';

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
  orders: import('./integrations/orders').Order[];
  ordersStatus: OrdersStatus;
  ordersError: string;
  months: string[]; // الأشهر التي بها بيانات YYYY-MM
  month: string; // الشهر المختار للمحاسبة
  monthInvoices: Invoice[];
  monthExpenses: Expense[];
  orderMenu: MenuItem[];
  orderCart: Array<{ id: string; name: string; price: number; qty: number }>;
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
      logoWidth: 380,
      showLogo: true,
      headerNote: '',
      footerNote: '',
      showQR: false,
      qrMode: 'invoice',
      qrUrl: '',
      template: 'thermal',
      lang: 'ar',
      fontScale: 1,
      copies: 2,
      showDate: true,
      showPay: true,
      employee: '',
      pos: '1',
    },
    ai: { provider: 'off', endpoint: 'http://localhost:11434', model: 'llama3.2', key: '', temperature: 0.4 },
    zatca: { env: 'off', csid: '', privateKey: '', otp: '', sellerUuid: '', sellerName: '', vatNumber: '' },
    offers: [],
    integration: { enabled: false, url: '', anonKey: '', email: '', password: '', pollSeconds: 7, createOnInvoice: false },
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
  orders: [],
  ordersStatus: 'off',
  ordersError: '',
  months: [],
  month: '',
  monthInvoices: [],
  monthExpenses: [],
  orderMenu: [],
  orderCart: [],
};