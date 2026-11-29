import { Product, money } from '../store';
import { RankRow, Totals } from '../reports';
import { ChatMessage } from './provider';

export interface AIContext {
  day: string;
  lang: 'ar' | 'en';
  totals: Totals;
  top: RankRow[];
  worst: RankRow[];
  idle: Product[];
  lowMargin: Product[];
}

const n = (halalas: number) => money(halalas);

/** يبني رسالة النظام + المستخدم من البيانات الرقمية فقط (لا يرسل بيانات شخصية) */
export function buildMessages(ctx: AIContext): ChatMessage[] {
  const ar = ctx.lang === 'ar';
  const sys = ar
    ? `أنت مساعد تحليلي لمقهى. تُحلّل بيانات مبيعات اليوم وتقدّم تقريراً عربياً واضحاً من 4 أقسام: (1) نظرة عامة، (2) الأعلى مبيعاً، (3) الأقل مبيعاً والأصناف الراكدة، (4) 3 اقتراحات عروض عملية. كن محدداً بالأرقام، ولا تخترع أرقاماً غير موجودة. اكتب بنقاط قصيرة.`
    : `You are an analytics assistant for a coffee shop. Analyze today's sales data and produce a report in English with 4 sections: (1) overview, (2) best sellers, (3) worst sellers and idle items, (4) 3 concrete offer suggestions. Be specific with numbers, never invent data. Use short bullet points.`;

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

  return [
    { role: 'system', content: sys },
    { role: 'user', content: lines.join('\n') },
  ];
}

/** حساب الأصناف ذات الهامش المنخفض */
export function lowMargin(products: Product[], threshold = 0.3): Product[] {
  return products.filter((p) => p.active && p.price > 0 && (p.price - p.cost) / p.price < threshold);
}