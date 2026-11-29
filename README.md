# Cafe POS — نظام بيع متكامل

نظام نقاط بيع يعمل على **PWA** و**تطبيق أندرويد (APK/AAB)**، بواجهة عربية/إنجليزية، وطباعة حرارية ESC/POS.

## الميزات

| # | الميزة | التفاصيل |
|---|---|---|
| 1 | الأصناف | إضافة/تعديل/حذف ناعم، بحث بالاسمين، أقسام، باركود، **سعر التكلفة** |
| 2 | مصمّم الفاتورة | شعار، اسم/وصف، هاتف، رقم ضريبي، **نص أسفل الشعار** و**نص أسفل الورقة**، QR، 3 قوالب، لغة الفاتورة (عربي/إنجليزي/ثنائي)، تحكم بحجم الخط والنسخ — **معاينة حيّة** |
| 3 | ترقيم يومي | يبدأ من 1 كل يوم (`counter:YYYY-MM-DD`) برقم فريد `INV-YYYYMMDD-0001` + فحص عند العودة للتطبيق |
| 4 | المحاسبة | COGS، الربح الإجمالي، المصروفات، **الصافي**، متوسط الفاتورة، **الأعلى/الأقل مبيعاً**، الراكدة، الأعلى ربحاً |
| 5 | PWA | manifest + service worker + تثبيت +عمل دون إنترنت |
| 6 | الذكاء الاصطناعي | Ollama محلي / OpenAI / OpenRouter / أي مزوّد متوافق — تقرير عربي/إنجليزي |
| 7 | الحفظ | نسخ احتياطي JSON تصدير/استيراد |

## التشغيل

```bash
npm install
npm run icons     # توليد أيقونات PWA
npm test          # 29 اختباراً
npm run dev       # تطوير
npm run build     # إنتاج → dist/
npm run preview   # معاينة الإنتاج
```

## الاختبارات

```bash
npm test          # vitest: vat, counter, reports, i18n, views, flow
```

## بناء التطبيق

- **APK/AAB**: `npx cap add android` ثم `npx cap sync android` (أو GitHub Actions: تبويب Actions → Build Android APK).
- **الطباعة** تعمل داخل التطبيق فقط (TCP:9100). المتصفح = معاينة فقط.

## البنية

```
src/
  main.ts          # التحكم + الأحداث
  render.ts        # التوجيه والتهيئة
  state.ts         # الحالة المشتركة
  store.ts         # الأنواع + الترحيل + الإعدادات
  counter.ts       # الترقيم اليومي
  products.ts      # CRUD + بحث
  cart.ts          # السلة
  reports.ts       # التجميع والترتيب
  vat.ts           # حساب الضريبة
  i18n/            # ar.ts + en.ts + t()
  receipt/         # canvas.ts + render.ts (محرك الفاتورة)
  ai/              # provider.ts + prompt.ts
  views/           # sell, products, acct, ai, settings, receipt-panel
  ui/kit.ts        # modal, toast, confirm, barChart
tests/             # 29 اختباراً
scripts/make-icons.mjs
```

## تنبيه

- غير معتمد لدى هيئة الزكاة — استمر بالنظام الرسمي للبيع الحقيقي.
- مفتاح API للذكاء يُحفظ محلياً على الجهاز فقط.
- ترحيل البيانات القديمة: `cost = 0` (لا يمكن استرجاع تكلفة بأثر رجعي).