import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// داخل تطبيق الأندرويد (كاباسيتور) لا نفعّل الـ service worker حتى لا يتعارض مع WebView
const isNative = !!process.env.CAPACITOR_NATIVE;

export default defineConfig(({ mode }) => ({
  base: mode === 'production' ? './' : '/',
  plugins: [
    !isNative &&
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icons/icon-192.png', 'icons/icon-512.png'],
        manifest: {
          id: '/',
          name: 'Cafe POS — نقطة البيع',
          short_name: 'Cafe POS',
          description: 'نظام بيع وإدارة أصناف وفواتير حرارية',
          lang: 'ar',
          dir: 'rtl',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'portrait',
          background_color: '#f6f7f9',
          theme_color: '#111418',
          icons: [
            { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,woff2,png,svg}'],
          navigateFallback: '/index.html',
        },
      }),
  ],
})) as never;