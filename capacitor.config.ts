import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.cafe.pos',
  appName: 'Cafe POS',
  webDir: 'dist',
  android: {
    // لا نستخدم service worker داخل التطبيق ( WebView + SW يتعارضان )
    backgroundColor: '#f6f4ef',
    allowMixedContent: true, // للوصول إلى Ollama/طابعة على الشبكة المحلية
  },
  plugins: {
    // يمرّر fetch عبر الجسر الأصلي: يلزم لتجاوز CORS في WebView عند الاتصال بالهيئة.
    // لا أثر له في المتصفح (PWA) — هناك يبقى الطلب خاضعاً لـ CORS كما هو.
    CapacitorHttp: { enabled: true },
  },
};

export default config;