import { State } from '../state';
import { money, moneyShort } from '../store';
import { t } from '../i18n';
import { esc, hBarChart, emptyState } from '../ui/kit';
import { rank, totals, worst, idleProducts, hourly, byWeekday, dailyBreakdown, inventory, periodDelta, goalStats, priceUpCandidates, stockTurnover } from '../reports';

export function viewAcct(s: State): string {
  const src = s.period === 'today' ? s.invoices : s.periodInvoices;
  const periodExpenses = s.period === 'today' ? s.expenses : s.periodExpenses;
  const T = totals(src, periodExpenses);
  const top = rank(src, s.rankKey);
  const low = worst(src, 5);
  const idle = idleProducts(s.products, src);
  const y = s.yearSales;
  const pct = (y / 37500000) * 100;

  // تحليلات المبيعات (ساعات/أيام) — كل القيم تُعرض بالريال عبر money() لا بالهللات الخام
  const lang = s.settings.lang;
  const hours = hourly(src);
  const week = byWeekday(src);
  const dayNames = lang === 'en' ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const sar = (h: number) => money(h);
  const sarShort = (h: number) => moneyShort(h);
  const hourChart = hBarChart(hours.map((h) => ({ label: `${String(h.key).padStart(2, '0')}`, value: h.sales, display: sarShort(h.sales) })));
  const weekChart = hBarChart(week.map((d) => ({ label: dayNames[d.key], value: d.sales, display: sarShort(d.sales) })));
  const peak = [...hours].sort((a, b) => b.sales - a.sales).slice(0, 3).filter((h) => h.sales > 0);
  const peakHour = peak[0];
  const peakText = peakHour
    ? `${String(peakHour.key).padStart(2, '0')}:00 — ${sar(peakHour.sales)} (${peakHour.count})`
    : '—';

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
  const monthChart = hBarChart(monthDays.map((d) => ({ label: String(d.day), value: d.net, display: sarShort(d.net) })));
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

  const pctText = (v: number): string => `${Math.abs(v).toFixed(1)}%`;
  const signedPct = (v: number): string => `${v >= 0 ? '▲' : '▼'} ${pctText(v)}`;

  const kpi = (label: string, value: string, cls = '', delta?: number): string =>
    `<div class="kpi ${cls}"><span class="k">${esc(label)}</span><b>${value}</b>${
      delta === undefined ? '' : `<span class="kpi-d ${delta >= 0 ? 'up' : 'down'}">${signedPct(delta)}</span>`
    }</div>`;

  const pnm = (p: { nameAr: string; nameEn: string }): string =>
    lang === 'en' ? p.nameEn || p.nameAr : p.nameAr || p.nameEn;

  // صفوف الأكثر/الأقل مبيعاً مع شريط نسبي
  const rankRows = (rows: typeof top, value: (r: (typeof top)[number]) => number): string => {
    const maxVal = Math.max(1, ...rows.map(value));
    return rows
      .map((r) => {
        const v = value(r);
        const w = Math.max(4, Math.round((v / maxVal) * 100));
        return `<div class="rank-row">
          <div class="rank-top"><span class="nm">${esc(pnm(r))}</span><b>${money(v)}</b></div>
          <div class="rank-bar"><span style="width:${w}%"></span></div>
          <span class="rank-meta">${esc(t('acct.qtySold'))} ${r.qty}</span>
        </div>`;
      })
      .join('');
  };

  const topRows = rankRows(top.slice(0, 6), (r) => (s.rankKey === 'profit' ? r.profit : r.revenue));
  const lowRows = rankRows(low, (r) => r.revenue);

  // ===== المخزون =====
  const inv = inventory(s.products, s.settings.stock.lowAt);
  const invKpis = `<div class="kpi-grid">
    ${kpi(t('inv.count'), String(inv.products))}
    ${kpi(t('inv.units'), String(inv.units))}
    ${kpi(t('inv.costValue'), money(inv.costValue))}
    ${kpi(t('inv.retailValue'), money(inv.retailValue))}
  </div>`;
  const invItems = (items: typeof inv.lowStock, tag: string, cls: string): string =>
    items
      .slice(0, 8)
      .map(
        (p) => `<div class="row">
          <span class="nm">${esc(pnm(p))}</span>
          <span class="pill ${cls}">${esc(tag)}</span>
          <b>${p.stock ?? 0}</b>
        </div>`,
      )
      .join('');
  const invLowRows = invItems(inv.lowStock, t('inv.lowTag'), 'low');
  const invOutRows = invItems(inv.outStock, t('inv.outTag'), 'out');
  const invNote =
    inv.products === 0
      ? emptyState('📦', t('inv.empty'))
      : inv.lowStock.length === 0 && inv.outStock.length === 0
        ? `<p class="muted">${esc(t('inv.ok'))} ✓</p>`
        : '';

  const periodLabel: string =
    s.period === 'today'
      ? t('common.today')
      : s.period === 'yesterday'
        ? t('rep.yesterday')
        : s.period === 'week'
          ? t('common.week')
          : s.period === 'month'
            ? t('common.month')
            : s.period === 'day'
              ? `${t('rep.specificDay')}: ${s.periodDay || s.day}`
              : `${t('rep.customRange')}: ${s.periodFrom} ← ${s.periodTo}`;
  const periodSub = s.period === 'today' ? '' : ` · ${src.length} ${t('acct.count')}`;
  const periodChip = (key: string, label: string) =>
    `<button class="chip ${s.period === key ? 'on' : ''}" data-period="${key}">${esc(label)}</button>`;
  const periodControls = `
      <div class="period-controls">
        <div class="chips period-quick">
          ${periodChip('today', t('common.today'))}
          ${periodChip('yesterday', t('rep.yesterday'))}
          ${periodChip('week', t('rep.last7'))}
          ${periodChip('month', t('rep.last30'))}
          ${periodChip('day', t('rep.specificDay'))}
          ${periodChip('custom', t('rep.customRange'))}
        </div>
        ${
          s.period === 'day'
            ? `<div class="period-picker">
                <button class="ghost" data-period-prev aria-label="${esc(t('rep.prevDay'))}">‹</button>
                <input type="date" id="period-day" value="${esc(s.periodDay || s.day)}" max="${esc(s.day)}">
                <button class="ghost" data-period-next ${s.periodDay === s.day ? 'disabled' : ''} aria-label="${esc(t('rep.nextDay'))}">›</button>
              </div>`
            : ''
        }
        ${
          s.period === 'custom'
            ? `<div class="period-range">
                <label>${esc(t('rep.fromDate'))}<input type="date" id="period-from" value="${esc(s.periodFrom)}" max="${esc(s.periodTo || s.day)}"></label>
                <label>${esc(t('rep.toDate'))}<input type="date" id="period-to" value="${esc(s.periodTo)}" min="${esc(s.periodFrom)}" max="${esc(s.day)}"></label>
              </div>`
            : ''
        }
      </div>`;
  const PT = totals(s.prevInvoices, []);
  const delta = periodDelta(T, PT);
  const deltaTag = (v: number) =>
    `<span class="${v >= 0 ? 'delta-up' : 'delta-down'}">${signedPct(v)}</span>`;
  const compareLine =
    s.prevInvoices.length || T.count
      ? `<p class="muted">${esc(t('rep.vsPrev'))}: ${esc(t('rep.kpiSales'))} ${deltaTag(delta.sales)} · ${esc(t('rep.kpiCount'))} ${deltaTag(delta.count)}</p>`
      : '';
  const expensesNote =
    s.period === 'today' ? '' : `<p class="muted">${esc(t('rep.expensesInPeriod'))}</p>`;

  // ===== سجل الفواتير (بحث + فلترة + إعادة إرسال) =====
  const q = s.invQuery.trim().toLowerCase();
  const regList = [...src]
    .filter((i) => (s.invFilter === 'all' ? true : i.zatca === 'failed'))
    .filter((i) => !q || i.no.toLowerCase().includes(q))
    .reverse()
    .slice(0, 30);
  const invRows = regList
    .map((i) => {
      const key = i.uuid || i.no;
      const st = i.voided
        ? `<span class="pill out">${esc(t('sell.voidedBadge'))}</span>`
        : i.zatca === 'sent'
          ? `<span class="pill low">✓ ZATCA</span>`
          : i.zatca === 'failed'
            ? `<span class="pill out">⚠ ${esc(t('common.error'))}</span>`
            : i.zatca === 'pending'
              ? `<span class="pill low">${esc(t('common.pending'))}</span>`
              : '';
      const resend = !i.voided && i.zatca === 'failed' ? `<button class="ghost" data-resend="${esc(key)}">${esc(t('rep.resend'))}</button>` : '';
      const when = i.ts ? new Date(i.ts).toLocaleTimeString(lang === 'en' ? 'en-GB' : 'ar-SA', { hour: '2-digit', minute: '2-digit' }) : '';
      return `<div class="row ${i.voided ? 'archived' : ''}">
        <span class="mono">${esc(i.no)} <span class="muted">${esc(when)}</span></span>
        ${st}
        <span class="muted">${money(i.total)}</span>
        <span class="acts">
          <button class="ghost" data-view="${esc(key)}">${esc(t('sell.view'))}</button>
          <button class="ghost" data-editinv="${esc(key)}">${esc(t('inv.edit'))}</button>
          <button class="ghost" data-reprint="${esc(key)}" ${i.voided ? 'disabled' : ''}>${esc(t('sell.reprint'))}</button>
          ${resend}
          ${i.voided ? '' : `<button class="ghost" data-void="${esc(key)}">${esc(t('sell.void'))}</button>`}
        </span>
      </div>`;
    })
    .join('');

  const gs = goalStats(s.period === 'today' ? s.invoices : s.periodInvoices, s.day, s.settings.goals);
  const goalsBar = (label: string, g: (typeof gs)['daily']) =>
    g.goal > 0
      ? `<div class="goal-row"><span>${esc(label)}</span><div class="track"><div class="fill ${g.reached ? 'ok' : ''}" style="width:${g.pct}%"></div></div><b>${g.reached ? '🎉' : `${g.pct}%`}</b><span class="muted">${money(g.actual)} / ${money(g.goal)}</span></div>`
      : '';

  return `<div class="report">
    <section class="panel report-hero">
      <div class="section-head">
        <h2>${esc(t('rep.daily'))} <span class="badge soft mono">${esc(s.day)}</span></h2>
        <span class="muted">${esc(periodLabel + periodSub)}</span>
      </div>
      ${periodControls}
      ${goalsBar(t('goals.daily'), gs.daily)}${goalsBar(t('goals.weekly'), gs.weekly)}${goalsBar(t('goals.monthly'), gs.monthly)}
      <div class="kpi-grid">
        ${kpi(t('rep.kpiSales'), money(T.sales), 'accent', delta.sales)}
        ${kpi(t('rep.kpiCount'), String(T.count), '', delta.count)}
        ${kpi(t('rep.kpiAvg'), money(T.avg), '', delta.avg)}
        ${kpi(t('rep.kpiNet'), money(T.profit), T.profit < 0 ? 'neg' : 'ok', PT.count ? undefined : undefined)}
      </div>
      <p class="muted">${esc(t('rep.amountsNote'))}</p>
      <div class="kpi-grid sub">
        ${row(t('acct.cash'), money(T.cash))}
        ${row(t('acct.card'), money(T.card))}
        ${peakHour ? row(`${t('analytics.peak')}`, `${String(peakHour.key).padStart(2, '0')}:00 — ${sar(peakHour.sales)} (${t('acct.count')}: ${peakHour.count})`) : ''}
        ${T.vat > 0 ? row(t('acct.vat'), money(T.vat)) : ''}
        ${row(t('acct.cogs'), money(T.cogs))}
        ${row(t('acct.gross'), money(T.gross), 'total')}
        ${row(t('acct.exp'), money(T.expenses))}
      </div>
      ${expensesNote}
      ${compareLine}
      <div class="actions">
        <button data-share-day>${esc(t('rep.shareDay'))}</button>
        <button data-copy-day>${esc(t('rep.copyDay'))}</button>
        <button data-exp-inv>${esc(t('rep.exportCsv'))}</button>
      </div>
    </section>

    <section class="panel">
      <div class="section-head"><h2>${esc(t('inv.title'))}</h2><span class="badge soft">${esc(t('rep.overview'))}</span></div>
      ${invKpis}
      ${invNote}
      ${invLowRows ? `<h3 class="mini">${esc(t('inv.low'))}</h3>${invLowRows}` : ''}
      ${invOutRows ? `<h3 class="mini">${esc(t('inv.out'))}</h3>${invOutRows}` : ''}
    </section>

    <section class="panel">
      <div class="section-head"><h2>${esc(t('rep.salesSection'))} · ${esc(t('acct.top'))}</h2><span class="badge soft">${esc(periodLabel)}</span></div>
      <div class="chips">
        <button class="chip ${s.rankKey === 'qty' ? 'on' : ''}" data-rank="qty">${esc(t('acct.qtySold'))}</button>
        <button class="chip ${s.rankKey === 'profit' ? 'on' : ''}" data-rank="profit">${esc(t('acct.profit'))}</button>
      </div>
      ${topRows || emptyState('📊', t('acct.topEmpty'))}
    </section>

    <section class="panel">
      <div class="section-head"><h2>${esc(t('rep.timeSection'))}</h2><span class="badge soft">${esc(t('analytics.title'))}</span></div>
      <p class="muted">${esc(t('analytics.peak'))}: <b>${esc(peakText)}</b></p>
      <label>${esc(t('analytics.hours'))}</label>
      ${hourChart}
      <label>${esc(t('analytics.week'))}</label>
      ${weekChart}
    </section>

    <section class="panel">
      <div class="section-head"><h2>${esc(t('acct.least'))}</h2></div>
      ${lowRows || emptyState('📉', t('acct.topEmpty'))}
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
    </section>

    <section class="panel">
      <div class="section-head"><h2>${esc(t('acct.pricing'))}</h2></div>
      ${(() => {
        const ups = priceUpCandidates(src);
        const turns = stockTurnover(s.products, src).slice(0, 5);
        const upRows = ups
          .map(
            (r) =>
              `<div class="row"><span class="nm">${esc(pnm(r))}<i>${esc(t('acct.margin'))} ${r.marginPct}% · ${money(r.avgPrice)}</i></span><b>${money(r.profit)}</b><span class="muted">${r.qty}</span></div>`,
          )
          .join('');
        const turnRows = turns
          .map(
            (r) =>
              `<div class="row"><span class="nm">${esc(pnm(r.product))}<i>${esc(t('acct.soldOf'))} ${r.soldQty}</i></span><b>${Math.round(r.ratio * 100)}%</b><span class="muted">${r.stockNow}</span></div>`,
          )
          .join('');
        return `${ups.length ? `<h3 class="mini">${esc(t('acct.priceUp'))}</h3>${upRows}` : ''}
      ${turns.length ? `<h3 class="mini">${esc(t('acct.turnover'))}</h3>${turnRows}` : ''}${!ups.length && !turns.length ? emptyState('📈', t('acct.pricing')) : ''}`;
      })()}
    </section>

    <section class="panel">
      <div class="section-head"><h2>${esc(t('acct.yearSales'))}</h2></div>
      ${row(t('acct.yearSales'), money(y))}
      ${row(t('acct.vatLimit'), `${pct.toFixed(1)}%`)}
      ${y >= 30000000 ? `<p class="warn">${esc(t('acct.nearLimit'))}</p>` : ''}
    </section>

    <section class="panel">
      <div class="section-head"><h2>${esc(t('rep.monthly'))} · ${esc(monthLabel)}</h2></div>
      ${monthChips ? `<div class="chips">${monthChips}</div>` : `<p class="muted">${esc(t('acct.noMonth'))}</p>`}
      <div class="kpi-grid">
        ${kpi(t('rep.kpiSales'), money(MT.sales), 'accent')}
        ${kpi(t('acct.gross'), money(MT.gross))}
        ${kpi(t('acct.exp'), money(MT.expenses))}
        ${kpi(t('rep.kpiNet'), money(MT.profit), MT.profit < 0 ? 'neg' : 'ok')}
      </div>
      <div class="kpi-grid sub">
        ${row(t('acct.cogs'), money(MT.cogs))}
        ${row(t('acct.totalCosts'), money(MT.cogs + MT.expenses))}
      </div>
      <h3 class="mini">${esc(t('acct.daily'))}</h3>
      ${monthChart}
      <div class="daygrid">${monthGrid}</div>
    </section>

    <section class="panel">
      <div class="section-head"><h2>${esc(t('rep.invoices'))}</h2>${
        src.filter((i) => i.zatca === 'failed' && !i.voided).length
          ? `<span class="badge warn-badge">⚠ ${src.filter((i) => i.zatca === 'failed' && !i.voided).length} ${esc(t('rep.failedCount'))}</span>`
          : ''
      }</div>
      <div class="toolbar">
        <input id="inv-q" placeholder="${esc(t('rep.invSearchPh'))}" value="${esc(s.invQuery)}">
      </div>
      <div class="chips">
        <button class="chip ${s.invFilter === 'all' ? 'on' : ''}" data-invfilter="all">${esc(t('rep.invAll'))}</button>
        <button class="chip ${s.invFilter === 'failed' ? 'on' : ''}" data-invfilter="failed">${esc(t('rep.invFailed'))}</button>
      </div>
      ${invRows || emptyState('🧾', t('rep.invoices'))}
    </section>

    <section class="panel">
      <div class="section-head"><h2>${esc(t('acct.addExp'))}</h2></div>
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
        .join('') || emptyState('🧾', t('acct.expEmpty'))}
    </section>
  </div>`;
}