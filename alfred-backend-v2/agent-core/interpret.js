// Rule-based interpreter. This is the "decision" step of the agent:
//   text -> { intent, ...fields }
const { normalize, parseAmount } = require('./persian');
const { guessCategory } = require('./categories');
const { tehranToday, addDaysIso, jalaliToIso, isValidIso } = require('./dates');

const QUERY_WORDS = /(نشون|نمایش|گزارش|چقدر|چند|ببینم|ببین|لیست|چطور|چطوره|چیه|کدوم|کجا)/;
const REPORT_WORDS = /(هزینه|خرج|گزارش|مخارج)/;
const DEBT_WORDS = /(بدهی|بدهکار|قسط|اقساط|سررسید|چک|پرداخت.?های آینده)/;
const INCOME_WORDS = /(حقوق|درآمد|واریز|دریافت کردم|گرفتم|فروختم|پاداش|عیدی)/;

function detectDate(text, now) {
  const today = tehranToday(now);
  const explicit = text.match(/\b(1[34]\d{2})\/(\d{1,2})\/(\d{1,2})\b/);
  if (explicit) {
    const iso = jalaliToIso(+explicit[1], +explicit[2], +explicit[3]);
    if (isValidIso(iso)) return iso;
  }
  if (/پریروز/.test(text)) return addDaysIso(today, -2);
  if (/دیروز/.test(text)) return addDaysIso(today, -1);
  return today;
}

function detectPaymentMethod(text) {
  if (/اعتباری/.test(text)) return 'credit';
  if (/(پول نقد|نقدی|نقد)/.test(text)) return 'cash';
  if (/(کارت|بانکی|پوز|درگاه)/.test(text)) return 'card';
  return null;
}

function detectPeriod(text) {
  if (/(ماه قبل|ماه گذشته|ماه پیش)/.test(text)) return { period: 'month', offset: -1 };
  if (/(امسال|این سال|سالانه)/.test(text)) return { period: 'year', offset: 0 };
  if (/(فصل|سه ماه)/.test(text)) return { period: 'quarter', offset: 0 };
  return { period: 'month', offset: 0 };
}

async function interpret(rawText, { now = new Date(), source = 'text' } = {}) {
  const text = normalize(rawText);
  if (!text) return { intent: 'unknown' };
  const isQuery = QUERY_WORDS.test(text);
  const money = parseAmount(text);
  if (isQuery && DEBT_WORDS.test(text)) return { intent: 'debts' };
  if (isQuery && REPORT_WORDS.test(text) && !money) return { intent: 'report', ...detectPeriod(text) };
  if (DEBT_WORDS.test(text) && !money) return { intent: 'debts' };
  if (money) {
    const isIncome = INCOME_WORDS.test(text) && !/خرید|خرج|پرداخت/.test(text);
    return {
      intent: isIncome ? 'income' : 'expense',
      draft: {
        type: isIncome ? 'income' : 'expense', amount: money.amount,
        category: isIncome ? 'income' : guessCategory(text),
        note: text.slice(0, 200), payment_method: detectPaymentMethod(text),
        date: detectDate(text, now), source
      }
    };
  }
  if (REPORT_WORDS.test(text)) return { intent: 'report', ...detectPeriod(text) };
  return { intent: 'unknown' };
}

module.exports = { interpret };
