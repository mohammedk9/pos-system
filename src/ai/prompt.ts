import { Offer, Product, Settings, money } from '../store';
import { RankRow, Totals, hourly, priceUpCandidates } from '../reports';
import { ChatMessage } from './provider';

export interface AIContext {
  day: string;
  lang: 'ar' | 'en';
  totals: Totals;
  top: RankRow[];
  worst: RankRow[];
  idle: Product[];
  lowMargin: Product[];
  catalog?: Product[]; // كتالوج الأصناف (id + سعر) لتحديد نطاق العرض
  /** سياق البرنامج الكامل (إعدادات + كتالوج + عروض + ذروة) — يُبنى في ai-actions */
  programContext?: string;
  /** فواتير الفترة (اختياري لحساب الذروة داخلياً) */
  invoices?: import('../store').Invoice[];
  offers?: Offer[];
  settings?: Settings;
}

/**
 * وصف ثابت للبرنامج الذي يعمل فيه النموذج (يُرسل في كل محادثة/تقرير/عرض).
 * يعرف النموذج: ما هو البرنامج، ماذا يفعل، وما هي حدود بياناته.
 */
export function programBrief(lang: 'ar' | 'en'): string {
  return lang === 'en'
    ? 'You are inside "Cafe POS", a point-of-sale app for a specialty coffee shop (Arabic/English, thermal ESC/POS printing, Android + PWA). ' +
        'The app manages: products (name/cost/price/stock/category/barcode), daily invoices (numbered INV-YYYYMMDD-####, cash/card, VAT incl/excl/add, discounts & smart offers, void/undo), ' +
        'daily expenses, accounting reports (sales, COGS, gross/net profit, best/worst sellers, idle & low-margin items, hourly/weekday peaks, monthly view, VAT 375k threshold), ' +
        'inventory tracking with low-stock alerts, ZATCA e-invoicing (signed UBL, states none/pending/sent/failed), a waiting-app orders link (Supabase), and an AI offers engine (percent/fixed/bundle/happyHour with schedule). ' +
        'All money is in Saudi halalas in storage (100 = 1 SAR); prices you see are formatted for humans. ' +
        'You only know the sales data supplied in this conversation — never invent numbers, product names, or settings you were not given. ' +
        'When asked about pricing, use the supplied cost/price/margin/sold quantities and suggest specific halala amounts with reasoning.'
    : 'أنت داخل تطبيق "Cafe POS" لنقطة بيع مقهى مختص (عربي/إنجليزي، طباعة حرارية ESC/POS، أندرويد + PWA). ' +
        'يدير التطبيق: الأصناف (اسم/تكلفة/سعر/مخزون/قسم/باركود)، الفواتير اليومية (مرقمة INV-YYYYMMDD-####، نقدي/شبكة، ضريبة شاملة/قبل/مضافة، خصومات وعروض ذكية، إلغاء/تراجع)، ' +
        'المصروفات اليومية، تقارير المحاسبة (مبيعات، تكلفة بضاعة COGS، ربح إجمالي/صافي، الأعلى والأقل مبيعاً، الراكدة وضعيفة الهامش، ذروة الساعات وأيام الأسبوع، عرض شهري، حد ضريبة 375 ألف)، ' +
        'تتبع المخزون مع تنبيهات الانخفاض، الفوترة الإلكترونية ZATCA (UBL موقّع، حالات: بلا إرسال/بانتظار/مرسلة/فشل)، ربط تطبيق انتظار (Supabase)، ومحرك عروض ذكي (نسبة/مبلغ ثابت/حزمة/ساعة سعيدة بجدولة). ' +
        'كل المبالغ مخزنة بالهللات (100 = ريال)، والأسعار المعروضة لك مهيأة للبشر. ' +
        'أنت تعرف فقط بيانات المبيعات المرفقة في هذه المحادثة — لا تخترع أرقاماً أو أسماء منتجات أو إعدادات لم تُعطَ لك. ' +
        'وعند سؤال التسعير استخدم التكلفة/السعر/الهامش/الكميات المرفقة واقترح مبالغ محددة بالهللات مع التعليل.';
}

/** سياق برنامج حي: إعدادات + كتالوج + عروض + ذروة مبيعات (نص واحد للمحادثة/التقرير/العروض) */
export function buildProgramContext(ctx: AIContext): string {
  const ar = ctx.lang === 'ar';
  const lines: string[] = [programBrief(ctx.lang)];
  const st = ctx.settings;
  if (st) {
    lines.push(
      ar
        ? `إعدادات الجهاز: ضريبة=${st.vat}، تتبع مخزون=${st.stock.track ? 'نعم' : 'لا'} (حد انخفاض ${st.stock.lowAt})، ZATCA=${st.zatca.env}، كاشير=${st.receipt.employee || '-'}، نقطة بيع=${st.receipt.pos || '1'}، لغة الفاتورة=${st.receipt.lang}، قالب=${st.receipt.template}`
        : `Device settings: VAT=${st.vat}, stock tracking=${st.stock.track ? 'on' : 'off'} (low at ${st.stock.lowAt}), ZATCA=${st.zatca.env}, cashier=${st.receipt.employee || '-'}, POS=${st.receipt.pos || '1'}, receipt lang=${st.receipt.lang}, template=${st.receipt.template}`,
    );
    if (ctx.offers?.length) {
      lines.push(`Offers (${ctx.offers.length}): ` + ctx.offers.slice(0, 12).map((o) => `${o.nameAr || o.nameEn} [${o.type} ${o.value}${o.active ? '' : ' (off)'}]`).join('؛ '));
    }
  }
  if (ctx.invoices?.length) {
    const peaks = hourly(ctx.invoices).filter((b) => b.sales > 0).sort((a, b) => b.sales - a.sales).slice(0, 3);
    if (peaks.length) lines.push((ar ? 'ذروة الساعات: ' : 'Peak hours: ') + peaks.map((b) => `${String(b.key).padStart(2, '0')}:00`).join('، '));
    const ups = priceUpCandidates(ctx.invoices, 5);
    if (ups.length) {
      lines.push(
        (ar ? 'مرشحو رفع السعر (كمية×هامش): ' : 'Price-up candidates (qty×margin): ') +
          ups.map((r) => `${r.nameAr || r.nameEn} (${r.qty}× ${n(r.avgPrice)}، هامش ${r.marginPct}%)`).join('؛ '),
      );
    }
  }
  const catalog = ctx.catalog ?? [];
  if (catalog.length) {
    lines.push(ar ? 'الكتالوج الحالي (سعر|تكلفة|مخزون):' : 'Current catalog (price|cost|stock):');
    for (const p of catalog.slice(0, 60)) {
      const margin = p.price ? Math.round(((p.price - p.cost) / p.price) * 100) : 0;
      lines.push(`- ${p.nameAr} / ${p.nameEn}: ${n(p.price)} | ${n(p.cost)} | ${p.stock ?? 0} | ${margin}%`);
    }
  }
  return lines.join('\n');
}

const n = (halalas: number) => money(halalas);

/** يبني رسالة النظام + المستخدم من البيانات الرقمية فقط (لا يرسل بيانات شخصية) */
export function buildMessages(ctx: AIContext): ChatMessage[] {
  const ar = ctx.lang === 'ar';
  const sys = ar
    ? `أنت مساعد تحليلي داخل تطبيق Cafe POS لنقطة بيع مقهى. حلّل بيانات المبيعات المرفقة وقدم تقريراً عربياً من 5 أقسام: (1) نظرة عامة بالأرقام، (2) الأعلى مبيعاً وربحاً مع الهامش، (3) الأقل مبيعاً والراكدة وضعيفة الهامش، (4) فرص رفع السعر: أصناف عليها طلب مرتفع اقترح سعراً جديداً محدداً بالهللات مع التعليل (لا ترفع سعر صنف هامشه منخفض أصلاً)، (5) 3 اقتراحات عروض عملية. كن محدداً بالأرقام، ولا تخترع أرقاماً غير موجودة. اكتب بنقاط قصيرة.`
    : `You are an analytics assistant inside the Cafe POS app for a coffee shop POS. Analyze the attached sales data and produce an English report with 5 sections: (1) overview with numbers, (2) best sellers/profit with margin, (3) worst sellers, idle and low-margin items, (4) price-up opportunities: high-demand items — suggest a specific new price in halalas with reasoning (never raise a price on an already low-margin item), (5) 3 concrete offer suggestions. Be specific with numbers, never invent data. Use short bullet points.`;

  const lines: string[] = [];
  lines.push(`${ar ? 'اليوم' : 'Day'}: ${ctx.day}`);
  lines.push(`${ar ? 'عدد الفواتير' : 'Invoices'}: ${ctx.totals.count}`);
  lines.push(`${ar ? 'المبيعات' : 'Sales'}: ${n(ctx.totals.sales)}`);
  lines.push(`${ar ? 'قبل الضريبة' : 'Net'}: ${n(ctx.totals.net)}`);
  lines.push(`${ar ? 'الضريبة' : 'VAT'}: ${n(ctx.totals.vat)}`);
  lines.push(`${ar ? 'تكلفة البضاعة' : 'COGS'}: ${n(ctx.totals.cogs)}`);
  lines.push(`${ar ? 'الربح الإجمالي' : 'Gross profit'}: ${n(ctx.totals.gross)}`);
  lines.push(`${ar ? 'المصروفات' : 'Expenses'}: ${n(ctx.totals.expenses)}`);
  lines.push(`${ar ? 'الربح الصافي' : 'Net profit'}: ${n(ctx.totals.profit)}`);
  lines.push(`${ar ? 'متوسط الفاتورة' : 'Average ticket'}: ${n(ctx.totals.avg)}`);
  lines.push(`${ar ? 'نقدي' : 'Cash'}: ${n(ctx.totals.cash)} | ${ar ? 'شبكة' : 'Card'}: ${n(ctx.totals.card)}`);
  lines.push('');
  lines.push(ar ? 'الأعلى مبيعاً:' : 'Best sellers:');
  if (!ctx.top.length) lines.push('-');
  for (const r of ctx.top.slice(0, 6)) {
    lines.push(`- ${r.nameAr} / ${r.nameEn}: ${r.qty} ${ar ? 'وحدة' : 'units'} | ${ar ? 'إيراد' : 'revenue'} ${n(r.revenue)} | ${ar ? 'ربح' : 'profit'} ${n(r.profit)}`);
  }
  lines.push('');
  lines.push(ar ? 'الأقل مبيعاً:' : 'Worst sellers:');
  if (!ctx.worst.length) lines.push('-');
  for (const r of ctx.worst) lines.push(`- ${r.nameAr} / ${r.nameEn}: ${r.qty} | ${n(r.revenue)}`);
  lines.push('');
  lines.push(ar ? 'أصناف لم تُبع اليوم:' : 'Items with no sales today:');
  if (!ctx.idle.length) lines.push('-');
  for (const p of ctx.idle.slice(0, 12)) lines.push(`- ${p.nameAr} / ${p.nameEn} (${n(p.price)})`);
  lines.push('');
  lines.push(ar ? 'أصناف بهامش ربح منخفض (<30%):' : 'Low margin items (<30%):');
  if (!ctx.lowMargin.length) lines.push('-');
  for (const p of ctx.lowMargin.slice(0, 10)) {
    const pct = p.price ? Math.round(((p.price - p.cost) / p.price) * 100) : 0;
    lines.push(`- ${p.nameAr} / ${p.nameEn}: ${ar ? 'هامش' : 'margin'} ${pct}%`);
  }

  if (ctx.programContext) lines.unshift(ctx.programContext, '');

  return [
    { role: 'system', content: sys },
    { role: 'user', content: lines.join('\n') },
  ];
}

/** حساب الأصناف ذات الهامش المنخفض */
export function lowMargin(products: Product[], threshold = 0.3): Product[] {
  return products.filter((p) => p.active && p.price > 0 && (p.price - p.cost) / p.price < threshold);
}

/**
 * يبني رسالة توليد العروض — يُجبر المزوّد على إخراج JSON فقط بمخطّط ثابت.
 * يُستخدم مع chat(cfg, messages, true) لإخراج JSON.
 */
export function buildOfferMessages(ctx: AIContext): ChatMessage[] {
  const ar = ctx.lang === 'ar';
  const sys = ar
    ? `أنت مساعد تسويق داخل تطبيق Cafe POS. مهمتك اختراع 3 إلى 5 عروض ترويجية لرفع المبيعات، وإخراجها **حصرياً** ككائن JSON بلا أي نص خارجه. استخدم ذروة الساعات والهوامش والمخزون المرفقة: لا تقدّم خصماً على صنف هامشه ضعيف أصلاً، واربط happyHour بساعات الذروة، واستهدف الراكدة عالية المخزون.
المخطّط المطلوب بالضبط:
{"offers":[{"nameAr":"اسم عربي","nameEn":"English name","type":"percent|fixed|bundle|happyHour","value":رقم,"productIds":[أرقام معرّفات الأصناف أو فارغ=الكل],"days":[0-6 أو فارغ=كل الأيام],"from":"HH:MM","to":"HH:MM"}]}
قواعد value: percent = نسبة 0..100، fixed = مبلغ بالهللات، happyHour = نسبة الخصم، bundle = سعر الحزمة بالهللات (0 = مجاني) مع تحديد bundleId.
استخدم معرّفات الأصناف من الكتالوج فقط. ركّز على الأصناف الراكدة وضعيفة الهامش، واربط happyHour بساعات الذروة. لا تخترع أرقاماً.`
    : `You are a marketing assistant for a coffee shop. Invent 3-5 promotions to boost sales and output **only** a JSON object with no text outside it.
Exact schema:
{"offers":[{"nameAr":"Arabic name","nameEn":"English name","type":"percent|fixed|bundle|happyHour","value":number,"productIds":[product ids or empty=all],"days":[0-6 or empty=all days],"from":"HH:MM","to":"HH:MM"}]}
value rules: percent = 0..100, fixed = amount in halalas, happyHour = discount percent, bundle = bundle price in halalas (0 = free) with a bundleId.
Use only product ids from the catalog. Target idle and low-margin items, tie happyHour to peak hours. Never invent numbers.`;

  const lines: string[] = [];
  if (ctx.programContext) lines.push(ctx.programContext, '');
  lines.push(`${ar ? 'اليوم' : 'Day'}: ${ctx.day}`);
  lines.push(`${ar ? 'عدد الفواتير' : 'Invoices'}: ${ctx.totals.count} | ${ar ? 'متوسط الفاتورة' : 'Avg ticket'}: ${n(ctx.totals.avg)}`);
  lines.push('');
  lines.push(ar ? 'الأصناف الراكدة (لم تُبع):' : 'Idle items (no sales):');
  if (!ctx.idle.length) lines.push('-');
  for (const p of ctx.idle.slice(0, 12)) lines.push(`- id=${p.id} ${p.nameAr}/${p.nameEn} (${n(p.price)})`);
  lines.push('');
  lines.push(ar ? 'أصناف ضعيفة الهامش:' : 'Low-margin items:');
  if (!ctx.lowMargin.length) lines.push('-');
  for (const p of ctx.lowMargin.slice(0, 10)) {
    const pct = p.price ? Math.round(((p.price - p.cost) / p.price) * 100) : 0;
    lines.push(`- id=${p.id} ${p.nameAr}/${p.nameEn} (${n(p.price)}) ${ar ? 'هامش' : 'margin'} ${pct}%`);
  }
  lines.push('');
  lines.push(ar ? 'الأعلى مبيعاً:' : 'Best sellers:');
  for (const r of ctx.top.slice(0, 6)) lines.push(`- id=${r.id} ${r.nameAr}/${r.nameEn}: ${r.qty} ${ar ? 'وحدة' : 'units'}`);
  lines.push('');
  lines.push(ar ? 'الكتالوج (المعرّفات والأسعار):' : 'Catalog (ids and prices):');
  for (const p of (ctx.catalog ?? []).slice(0, 40)) lines.push(`- id=${p.id} ${p.nameAr}/${p.nameEn} (${n(p.price)})`);

  return [
    { role: 'system', content: sys },
    { role: 'user', content: lines.join('\n') },
  ];
}