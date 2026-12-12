const { CATEGORIES } = require('../agent-core/categories');
const D = require('../agent-core/dates');

function totalsFor(repo, from, to) {
  const rows = repo.expensesByCategory(from, to);
  const total = rows.reduce((s, r) => s + r.amount, 0);
  return { rows, total };
}

// Bars for the chart: one per day (month) or one per Jalali month (quarter/year).
function buildSeries(repo, period, jy, jm, range) {
  if (period === 'month') {
    const byDay = new Map(repo.expensesByDay(range.from, range.to).map((r) => [r.date, r.amount]));
    return Array.from({ length: D.monthLength(jy, jm) }, (_, i) => {
      const iso = D.jalaliToIso(jy, jm, i + 1);
      return { label: i + 1, from: iso, to: iso, amount: byDay.get(iso) || 0 };
    });
  }
  const first = period === 'year' ? 1 : Math.floor((jm - 1) / 3) * 3 + 1;
  const count = period === 'year' ? 12 : 3;
  return Array.from({ length: count }, (_, i) => {
    const r = D.monthRange(jy, first + i);
    return { label: D.MONTH_NAMES[first + i - 1], ...r, amount: totalsFor(repo, r.from, r.to).total };
  });
}

/** period: 'month'|'quarter'|'year'; jy/jm: Jalali year/month inside the wanted period. */
function buildReport(repo, period, jy, jm) {
  const range = D.periodRange(period, jy, jm);
  const { rows, total } = totalsFor(repo, range.from, range.to);

  const prev = D.previousPeriod(period, jy, jm);
  const prevRange = D.periodRange(period, prev.jy, prev.jm);
  const previousTotal = totalsFor(repo, prevRange.from, prevRange.to).total;

  // Percentages are rounded, then the largest category absorbs the rounding drift so they sum to 100.
  const categories = rows.map((r) => ({
    key: r.category, label: CATEGORIES[r.category] || CATEGORIES.other, amount: r.amount,
    percent: total ? Math.round((r.amount / total) * 100) : 0
  }));
  if (categories.length) {
    const drift = 100 - categories.reduce((s, c) => s + c.percent, 0);
    categories[0].percent += total ? drift : 0;
  }

  return {
    period, jalali: { year: jy, month: jm, monthName: D.MONTH_NAMES[jm - 1] },
    range, total, categories,
    series: buildSeries(repo, period, jy, jm, range),
    previousTotal,
    changePercent: previousTotal > 0 ? Math.round(((total - previousTotal) / previousTotal) * 100) : null
  };
}

module.exports = { buildReport };
