import { App } from '@capacitor/app';
import './styles.css';
import { load, loadSettings } from './store';
import { loadProducts } from './products';
import { yearSales } from './reports';
import { state } from './state';
import { applyLang } from './render';
import { setupInstall } from './install';
import { guideSeen, loadSetupBarDismissed, showTour } from './guide';
import { render } from './app/helpers';
import { bindEvents, checkDay, loadDay } from './app/events';
import { refreshOrders, startOrdersPolling } from './app/orders-actions';


/** تشغيل التطبيق: تحميل الإعدادات والمنتجات وفواتير اليوم وربط الأحداث */
async function init(): Promise<void> {
  state.settings = await loadSettings();
  state.products = await loadProducts();
  state.acceptedOrders = await load<string[]>('orders:accepted', []);
  state.setupBarDismissed = await loadSetupBarDismissed();
  applyLang(state.settings.lang);
  await loadDay(true);
  state.yearSales = await yearSales();
  bindEvents();
  render();
  setupInstall();
  startOrdersPolling();
  if (!(await guideSeen()) && state.products.length === 0) showTour();

  App.addListener('resume', () => {
    void checkDay();
    if (state.settings.integration.enabled) void refreshOrders();
  });
}

init();
