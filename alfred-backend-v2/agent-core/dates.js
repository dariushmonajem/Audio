const jalaali = require('jalaali-js');

const MONTH_NAMES = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
const pad = (n) => String(n).padStart(2, '0');

function tehranToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

function isoToJalali(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const j = jalaali.toJalaali(y, m, d);
  return { jy: j.jy, jm: j.jm, jd: j.jd };
}

function jalaliToIso(jy, jm, jd) {
  const g = jalaali.toGregorian(jy, jm, jd);
  return `${g.gy}-${pad(g.gm)}-${pad(g.gd)}`;
}

function isValidIso(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function formatJalali(iso) {
  const { jy, jm, jd } = isoToJalali(iso);
  return `${jy}/${pad(jm)}/${pad(jd)}`;
}

function addDaysIso(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function addMonths(jy, jm, n) {
  const index = jy * 12 + (jm - 1) + n;
  return { jy: Math.floor(index / 12), jm: (index % 12) + 1 };
}

function monthRange(jy, jm) {
  return { from: jalaliToIso(jy, jm, 1), to: jalaliToIso(jy, jm, jalaali.jalaaliMonthLength(jy, jm)) };
}

function periodRange(period, jy, jm) {
  if (period === 'month') return monthRange(jy, jm);
  if (period === 'quarter') {
    const start = Math.floor((jm - 1) / 3) * 3 + 1;
    return { from: monthRange(jy, start).from, to: monthRange(jy, start + 2).to };
  }
  if (period === 'year') return { from: monthRange(jy, 1).from, to: monthRange(jy, 12).to };
  throw new Error(`Unknown period: ${period}`);
}

function previousPeriod(period, jy, jm) {
  if (period === 'month') return { ...addMonths(jy, jm, -1) };
  if (period === 'quarter') return { ...addMonths(jy, Math.floor((jm - 1) / 3) * 3 + 1, -3) };
  return { jy: jy - 1, jm: 1 };
}

module.exports = {
  MONTH_NAMES, tehranToday, isoToJalali, jalaliToIso, isValidIso, formatJalali,
  addDaysIso, addMonths, monthRange, periodRange, previousPeriod,
  monthLength: (jy, jm) => jalaali.jalaaliMonthLength(jy, jm)
};
