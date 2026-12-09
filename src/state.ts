import { Cart } from './cart';
import { Expense, Invoice, Product, Settings } from './store';
import type { MenuItem } from './integrations/orders';

export type Tab = 'sell' | 'products' | 'acct' | 'ai' | 'settings' | 'orders' | 'incoming' | 'order';
export type Period = 'today' | 'yesterday' | 'week' | 'month' | 'day' | 'custom';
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
  /** سجل محادثة النموذج في تبويب AI */
  aiChat: Array<{ role: 'user' | 'bot'; text: string }>;
  aiChatBusy: boolean;
  query: string; // بحث الأصناف
  cat: string; // قسم محدد
  /** ترتيب شاشة المنتجات */
  prodSort: 'name' | 'price-asc' | 'price-desc' | 'stock' | 'margin';
  /** فلترة شاشة المنتجات */
  prodFilter: 'all' | 'active' | 'archived' | 'low';
  period: Period; // فترة التقارير (سريعة أو يوم محدد أو نطاق مخصص)
  periodDay: string; // اليوم المحدد في وضع day بصيغة YYYY-MM-DD
  periodFrom: string; // بداية النطاق المخصص
  periodTo: string; // نهاية النطاق المخصص
  periodExpenses: Expense[]; // مصروفات النطاق المحدد (للحساب الصافي)
  rankKey: 'qty' | 'profit';
  tab: Tab;
  installPrompt: unknown;
  orders: import('./integrations/orders').Order[];
  ordersStatus: OrdersStatus;
  ordersError: string;
  /** طلبات جديدة لم تُشاهَد بعد (بادج تبويب الطلبات الواردة) */
  ordersNew: number;
  /** أحدث طلب استُلم (لاكتشاف الجديد) */
  ordersSeenAt: string;
  /** أرقام الطلبات التي قبلها الموظف محلياً (القرار يدوي لكل طلب) */
  acceptedOrders: string[];
  months: string[]; // الأشهر التي بها بيانات YYYY-MM
  month: string; // الشهر المختار للمحاسبة
  monthInvoices: Invoice[];
  monthExpenses: Expense[];
  orderMenu: MenuItem[];
  orderCart: Array<{ id: string; name: string; price: number; qty: number }>;
  /** جارٍ إتمام عملية بيع (قفل يمنع الدفع المزدوج) */
  busy: boolean;
  /** مجموعات الفترة السابقة للمقارنة (أمس / الأسبوع الماضي / الشهر الماضي) */
  prevInvoices: Invoice[];
  /** إخفاء شريط تقدّم الإعداد العلوي يدوياً بزر × */
  setupBarDismissed: boolean;
  /** بحث/فلترة سجل الفواتير في المحاسبة */
  invQuery: string;
  invFilter: 'all' | 'failed';
  /** آخر فاتورة قابلة للتراجع (Undo) قبل أي نقرة جديدة */
  lastInvoice?: Invoice;
  /** آخر سلة قبل الدفع — لاستعادة التراجع */
  lastCart?: Cart;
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
      showPromoQR: false,
      promoQrUrl: '',
      promoQrText: '',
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
    zatca: { env: 'off', csid: '', privateKey: '', otp: '', sellerUuid: '', sellerName: '', vatNumber: '', street: '', building: '', city: '', district: '', postal: '', crn: '', clearance: false, complianceRequestId: '' },
    offers: [],
    integration: { enabled: false, url: '', anonKey: '', email: '', password: '', pollSeconds: 7, createOnInvoice: false, receiveOrders: true, autoPrint: false, printCashierCopy: true },
    stock: { track: true, allowOversell: false, lowAt: 5 },
    goals: { daily: 0, weekly: 0, monthly: 0 },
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
  aiChat: [],
  aiChatBusy: false,
  query: '',
  cat: '',
  prodSort: 'name',
  prodFilter: 'all',
  period: 'today',
  periodDay: '',
  periodFrom: '',
  periodTo: '',
  periodExpenses: [],
  rankKey: 'qty',
  tab: 'sell',
  installPrompt: null,
  orders: [],
  ordersStatus: 'off',
  ordersError: '',
  ordersNew: 0,
  ordersSeenAt: '',
  acceptedOrders: [],
  months: [],
  month: '',
  monthInvoices: [],
  monthExpenses: [],
  orderMenu: [],
  orderCart: [],
  busy: false,
  prevInvoices: [],
  setupBarDismissed: false,
  invQuery: '',
  invFilter: 'all',
};