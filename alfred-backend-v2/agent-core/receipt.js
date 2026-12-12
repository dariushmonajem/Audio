// Turns OCR text of a receipt into a draft transaction (never saved automatically).
const { normalize, parseAmount } = require('./persian');
const { guessCategory } = require('./categories');
const { tehranToday, jalaliToIso, isValidIso } = require('./dates');

const TOTAL_LINE = /(جمع کل|مبلغ کل|قابل پرداخت|مبلغ نهایی|جمع|total|amount due)/i;

function findTotal(text) {
  const lines = text.split('\n').map(normalize).filter(Boolean);
  const candidates = [];
  for (const line of lines) {
    if (!TOTAL_LINE.test(line)) continue;
    const digits = line.replace(/\s/g, '');
    const m = digits.match(/\d{1,3}(?:,\d{3})+|\d{4,}/g);
    if (m) m.forEach((x) => candidates.push(Number(x.replace(/,/g, ''))));
  }
  if (candidates.length) return Math.max(...candidates);
  const any = parseAmount(lines.join(' '));
  return any ? any.amount : null;
}

function findDate(text, now) {
  const m = normalize(text).match(/\b(1[34]\d{2})[\/\-.](\d{1,2})[\/\-.](\d{1,2})\b/);
  if (m) {
    const iso = jalaliToIso(+m[1], +m[2], +m[3]);
    if (isValidIso(iso)) return iso;
  }
  return tehranToday(now);
}

/** @returns {object|null} draft, or null when no total could be found */
function parseReceiptText(ocrText, { now = new Date() } = {}) {
  const amount = findTotal(ocrText || '');
  if (!amount) return null;
  return {
    type: 'expense',
    amount,
    category: guessCategory(normalize(ocrText)) === 'other' ? 'daily' : guessCategory(normalize(ocrText)),
    note: 'فاکتور',
    payment_method: null,
    date: findDate(ocrText, now),
    source: 'receipt'
  };
}

module.exports = { parseReceiptText };
