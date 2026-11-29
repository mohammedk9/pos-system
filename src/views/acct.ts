import { State } from '../state';
import { money } from '../store';
import { t } from '../i18n';
import { esc, barChart } from '../ui/kit';
import { rank, totals, worst, idleProducts } from '../reports';

export function viewAcct(s: State): string {
  const src = s.period === 'today' ? s.invoices : s.periodInvoices;
  const T = totals(src, s.period === 'today' ? s.expenses : []);
  const top = rank(src, s.rankKey);
  const low = worst(src, 5);
  const idle = idleProducts(s.products, src);
  const y = s.yearSales;
  const pct = (y / 37500000) * 100;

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

  const chart = barChart(
    top.slice(0, 6).map((r) => ({ label: s.settings.lang === 'en' ? r.nameEn || r.nameAr : r.nameAr || r.nameEn, value: s.rankKey === 'profit' ? r.profit : r.revenue })),
  );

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
    ${chart}
    ${topRows || `<p class="muted">${esc(t('acct.topEmpty'))}</p>`}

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