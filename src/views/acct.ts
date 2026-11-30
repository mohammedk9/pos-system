import { State } from '../state';
import { money } from '../store';
import { t } from '../i18n';
import { esc, hBarChart } from '../ui/kit';
import { rank, totals, worst, idleProducts, hourly, byWeekday, dailyBreakdown } from '../reports';

export function viewAcct(s: State): string {
  const src = s.period === 'today' ? s.invoices : s.periodInvoices;
  const T = totals(src, s.period === 'today' ? s.expenses : []);
  const top = rank(src, s.rankKey);
  const low = worst(src, 5);
  const idle = idleProducts(s.products, src);
  const y = s.yearSales;
  const pct = (y / 37500000) * 100;

  // تحليلات المبيعات (ساعات/أيام) — مخطط واضح قابل للتمرير
  const lang = s.settings.lang;
  const hours = hourly(src);
  const week = byWeekday(src);
  const dayNames = lang === 'en' ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const hourChart = hBarChart(hours.map((h) => ({ label: `${String(h.key).padStart(2, '0')}`, value: h.sales })));
  const weekChart = hBarChart(week.map((d) => ({ label: dayNames[d.key], value: d.sales })));
  const peak = [...hours].sort((a, b) => b.sales - a.sales).slice(0, 3).filter((h) => h.sales > 0);
  const peakText = peak.length ? peak.map((h) => `${String(h.key).padStart(2, '0')}:00`).join(lang === 'en' ? ', ' : '، ') : '—';

  // ===== التحليل الشهري =====
  const monthInvoices = s.monthInvoices;
  const MT = totals(monthInvoices, s.monthExpenses);
  const daily = dailyBreakdown(monthInvoices);
  const netByDay = new Map(daily.map((d) => [d.dayNum, d]));
  const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let monthLabel = s.month || '—';
  let monthDays: Array<{ day: number; net: number; count: number; sales: number }> = [];
  if (s.month) {
    const [yy, mm] = s.month.split('-').map(Number);
    const names = lang === 'en' ? MONTHS_EN : MONTHS_AR;
    monthLabel = `${names[mm - 1]} ${yy}`;
    const daysInMonth = new Date(yy, mm, 0).getDate();
    const isCurrent = s.month === s.day.slice(0, 7);
    const lastDay = isCurrent ? Number(s.day.slice(8, 10)) : daysInMonth;
    monthDays = Array.from({ length: lastDay }, (_, i) => {
      const d = i + 1;
      const r = netByDay.get(d);
      return { day: d, net: r?.net ?? 0, count: r?.count ?? 0, sales: r?.sales ?? 0 };
    });
  }
  const monthChart = hBarChart(monthDays.map((d) => ({ label: String(d.day), value: d.net })));
  const monthGrid = monthDays
    .map(
      (d) => `<div class="daycard ${d.count ? 'has' : ''}"><span class="d">${d.day}</span><b>${money(d.net)}</b><i>${d.count}</i></div>`,
    )
    .join('');
  const monthChips = s.months
    .map((m) => {
      const [yy, mm] = m.split('-').map(Number);
      const names = lang === 'en' ? MONTHS_EN : MONTHS_AR;
      return `<button class="chip ${m === s.month ? 'on' : ''}" data-month="${m}">${esc(names[mm - 1])} ${yy}</button>`;
    })
    .join('');

  const row = (label: string, value: string, cls = '') =>
    `<div class="row ${cls}"><span>${esc(label)}</span><b>${value}</b></div>`;

  const topRows = top
    .slice(0, 6)
    .map(
      (r) => `<div class="row">
        <span class="nm">${esc(s.settings.lang === 'en' ? r.nameEn || r.nameAr : r.nameAr || r.nameEn)}</span>
        <span class="muted">${esc(t('acct.qtySold'))} ${r.qty}</span>
        <b>${money(s.rankKey === 'profit' ? r.profit : r.revenue)}</b>
      </div>`,
    )
    .join('');

  const lowRows = low
    .map(
      (r) => `<div class="row">
        <span class="nm">${esc(s.settings.lang === 'en' ? r.nameEn || r.nameAr : r.nameAr || r.nameEn)}</span>
        <span class="muted">${r.qty}</span><b>${money(r.revenue)}</b>
      </div>`,
    )
    .join('');

  const periodLabel =
    s.period === 'today' ? t('common.today') : s.period === 'week' ? t('common.week') : t('common.month');
  const expensesNote =
    s.period === 'today' ? '' : `<p class="muted">${esc(s.settings.lang === 'en' ? 'Expenses shown for today only.' : 'المصروفات معروضة لليوم فقط.')}</p>`;

  return `<section class="panel">
    <h2>${esc(t('acct.title'))} <span class="badge soft mono">${esc(s.day)}</span></h2>
    <p class="muted">${esc(periodLabel)}${s.period === 'today' ? '' : ` · ${src.length} ${esc(t('acct.count'))}`}</p>
    ${row(t('acct.count'), String(T.count))}
    ${row(t('acct.cash'), money(T.cash))}
    ${row(t('acct.card'), money(T.card))}
    ${row(t('acct.sales'), money(T.sales), 'total')}
    ${T.vat > 0 ? row(t('acct.vat'), money(T.vat)) : ''}
    ${row(t('acct.avg'), money(T.avg))}
    <h2>${esc(t('acct.cogs'))}</h2>
    ${row(t('acct.cogs'), money(T.cogs))}
    ${row(t('acct.gross'), money(T.gross), 'total')}
    ${row(t('acct.exp'), money(T.expenses))}
    ${expensesNote}
    ${row(t('acct.net'), money(T.profit), T.profit < 0 ? 'total neg' : 'total')}

    <h2>${esc(t('acct.top'))}</h2>
    <div class="chips">
      <button class="chip ${s.rankKey === 'qty' ? 'on' : ''}" data-rank="qty">${esc(t('acct.qtySold'))}</button>
      <button class="chip ${s.rankKey === 'profit' ? 'on' : ''}" data-rank="profit">${esc(t('acct.profit'))}</button>
      <button class="chip ${s.period === 'today' ? 'on' : ''}" data-period="today">${esc(t('common.today'))}</button>
      <button class="chip ${s.period === 'week' ? 'on' : ''}" data-period="week">${esc(t('common.week'))}</button>
      <button class="chip ${s.period === 'month' ? 'on' : ''}" data-period="month">${esc(t('common.month'))}</button>
    </div>
    ${hBarChart(top.slice(0, 6).map((r) => ({ label: lang === 'en' ? r.nameEn || r.nameAr : r.nameAr || r.nameEn, value: s.rankKey === 'profit' ? r.profit : r.revenue })))}
    ${topRows || `<p class="muted">${esc(t('acct.topEmpty'))}</p>`}

    <h2>${esc(t('analytics.title'))}</h2>
    <p class="muted">${esc(t('analytics.peak'))}: <b>${esc(peakText)}</b></p>
    <label>${esc(t('analytics.hours'))}</label>
    ${hourChart}
    <label>${esc(t('analytics.week'))}</label>
    ${weekChart}

    <h2>${esc(t('acct.least'))}</h2>
    ${lowRows || `<p class="muted">${esc(t('acct.topEmpty'))}</p>`}
    ${
      idle.length
        ? `<p class="muted">${esc(s.settings.lang === 'en' ? 'No sales today:' : 'لم تُبع اليوم:')} ${esc(
            idle
              .slice(0, 8)
              .map((p) => (s.settings.lang === 'en' ? p.nameEn || p.nameAr : p.nameAr || p.nameEn))
              .join('، '),
          )}</p>`
        : ''
    }

    <h2>${esc(t('acct.yearSales'))}</h2>
    ${row(t('acct.yearSales'), money(y))}
    ${row(t('acct.vatLimit'), `${pct.toFixed(1)}%`)}
    ${y >= 30000000 ? `<p class="warn">${esc(t('acct.nearLimit'))}</p>` : ''}

    <h2>${esc(t('acct.month'))} · ${esc(monthLabel)}</h2>
    ${monthChips ? `<div class="chips">${monthChips}</div>` : `<p class="muted">${esc(t('acct.noMonth'))}</p>`}
    ${row(t('acct.sales'), money(MT.sales))}
    ${row(t('acct.cogs'), money(MT.cogs))}
    ${row(t('acct.exp'), money(MT.expenses))}
    ${row(t('acct.totalCosts'), money(MT.cogs + MT.expenses))}
    ${row(t('acct.gross'), money(MT.gross), 'total')}
    ${row(t('acct.net'), money(MT.profit), MT.profit < 0 ? 'total neg' : 'total')}
    <h3>${esc(t('acct.daily'))}</h3>
    ${monthChart}
    <div class="daygrid">${monthGrid}</div>

    <h2>${esc(t('acct.addExp'))}</h2>
    <div class="toolbar">
      <input id="en" placeholder="${esc(t('common.note'))}">
      <input id="ea" inputmode="decimal" dir="ltr" placeholder="${esc(t('common.amount'))}">
      <button class="primary" data-adde>${esc(t('common.add'))}</button>
    </div>
    ${s.expenses
      .map(
        (e) => `<div class="row"><span class="nm">${esc(e.note)}</span><b>${money(e.amount)}</b>
      <button class="ghost" data-dele="${e.id}">${esc(t('common.delete'))}</button></div>`,
      )
      .join('') || `<p class="muted">${esc(t('acct.expEmpty'))}</p>`}
  </section>`;
}