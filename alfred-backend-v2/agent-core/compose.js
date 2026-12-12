// Builds Persian replies. Pure functions: data in, string out.
const { CATEGORIES } = require('./categories');
const { MONTH_NAMES, isoToJalali, formatJalali } = require('./dates');

const fa = (n) => Number(n).toLocaleString('fa-IR');
const faDigits = (str) => String(str).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
const money = (n) => `${fa(n)} تومان`;

function draft(d) {
  const kind = d.type === 'income' ? 'درآمد' : 'هزینه';
  return `${money(d.amount)} ${kind} در دستهٔ «${CATEGORIES[d.category] || CATEGORIES.other}» برای تاریخ ${faDigits(formatJalali(d.date))} آماده ثبت است. تأیید می‌کنید؟`;
}

function report(r) {
  const label = { month: 'این ماه', quarter: 'این فصل', year: 'امسال' }[r.period];
  if (r.total === 0) return `در ${label} هنوز هزینه‌ای ثبت نشده.`;
  let s = `مجموع هزینه‌های ${label} ${money(r.total)} است`;
  if (r.changePercent !== null && r.changePercent !== 0) {
    s += `؛ نسبت به دورهٔ قبل ${fa(Math.abs(r.changePercent))}٪ ${r.changePercent > 0 ? 'افزایش' : 'کاهش'} داشته`;
  }
  s += '.';
  const top = r.categories.slice(0, 3).map((c) => `${c.label} ${fa(c.percent)}٪`).join('، ');
  return top ? `${s} بیشترین سهم: ${top}.` : s;
}

function debts(items) {
  if (!items.length) return 'بدهی یا پرداخت معوقی ثبت نشده است.';
  const lines = items.map((o) => {
    const { jm, jd } = isoToJalali(o.due_date);
    return `• ${o.title}: ${money(o.amount)} (سررسید: ${fa(jd)} ${MONTH_NAMES[jm - 1]})`;
  });
  return `${fa(items.length)} مورد در انتظار پرداخت دارید:\n${lines.join('\n')}`;
}

const help = () => 'متوجه نشدم. مثلاً بگویید: «امروز ۳۵۰ هزار تومان خرید کردم»، «هزینه‌های این ماه را نشان بده» یا «بدهی‌هام چطوره؟»';

module.exports = { draft, report, debts, help, money };
