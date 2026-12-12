// Text normalisation and amount parsing for Persian finance sentences.
// All amounts are integers in TOMAN.

function normalize(text) {
  return String(text ?? '')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u200c\u200e\u200f]/g, ' ')
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/٬/g, ',')
    .replace(/٫/g, '.')
    .replace(/[،؛]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const UNITS = {
  صفر: 0, یک: 1, دو: 2, سه: 3, چهار: 4, پنج: 5, شش: 6, هفت: 7, هشت: 8, نه: 9,
  ده: 10, یازده: 11, دوازده: 12, سیزده: 13, چهارده: 14, پانزده: 15, شانزده: 16,
  هفده: 17, هجده: 18, نوزده: 19, بیست: 20, سی: 30, چهل: 40, پنجاه: 50, شصت: 60,
  هفتاد: 70, هشتاد: 80, نود: 90, صد: 100, دویست: 200, سیصد: 300, چهارصد: 400,
  پانصد: 500, پونصد: 500, ششصد: 600, هفتصد: 700, هشتصد: 800, نهصد: 900
};
const MULTIPLIERS = { هزار: 1e3, میلیون: 1e6, ملیون: 1e6, میلیارد: 1e9 };
const CURRENCY_TOMAN = new Set(['تومان', 'تومن', 'ت']);
const CURRENCY_RIAL = new Set(['ریال']);

function classify(token) {
  const t = token.replace(/[.؟!?]+$/, '');
  if (/^\d{1,3}(,\d{3})+$/.test(t)) return { kind: 'num', v: Number(t.replace(/,/g, '')), digits: true };
  if (/^\d+(\.\d+)?$/.test(t)) return { kind: 'num', v: Number(t), digits: true };
  if (t in UNITS) return { kind: 'num', v: UNITS[t], digits: false };
  if (t in MULTIPLIERS) return { kind: 'mult', v: MULTIPLIERS[t] };
  if (t === 'و') return { kind: 'and' };
  return { kind: 'other', word: t };
}

function evalRun(run) {
  let total = 0;
  let cur = 0;
  for (const t of run) {
    if (t.kind === 'num') cur += t.v;
    else if (t.kind === 'mult') { total += (cur || 1) * t.v; cur = 0; }
  }
  return Math.round(total + cur);
}

function parseAmount(text) {
  const tokens = normalize(text).split(' ').map((raw) => ({ raw, ...classify(raw) }));
  const runs = [];
  let run = null;
  const close = (endIndex) => {
    if (!run) return;
    while (run.items.length && run.items[run.items.length - 1].kind === 'and') run.items.pop();
    if (run.items.length) runs.push({ items: run.items, end: endIndex });
    run = null;
  };
  tokens.forEach((tok, i) => {
    const numeric = tok.kind === 'num' || tok.kind === 'mult';
    if (numeric) {
      const prev = run && run.items[run.items.length - 1];
      if (prev && prev.kind === 'num' && prev.digits && tok.kind === 'num' && tok.digits) close(i);
      if (!run) run = { items: [] };
      run.items.push(tok);
    } else if (tok.kind === 'and' && run && run.items.length) run.items.push(tok);
    else close(i);
  });
  close(tokens.length);
  const candidates = runs.map((r) => {
    const value = evalRun(r.items);
    const next = tokens[r.end] && tokens[r.end].word;
    const hasMult = r.items.some((t) => t.kind === 'mult');
    const rial = next && CURRENCY_RIAL.has(next);
    const toman = next && CURRENCY_TOMAN.has(next);
    return { value, hasMult, rial, toman, currencyHint: rial || toman };
  });
  const valid = candidates.filter((c) => c.value > 0 && c.value <= 1e12 && (c.currencyHint || c.hasMult || c.value >= 1000));
  if (!valid.length) return null;
  const withCurrency = valid.filter((c) => c.currencyHint);
  const pool = withCurrency.length ? withCurrency : valid;
  const best = pool.reduce((a, b) => (b.value > a.value ? b : a));
  const amount = best.rial ? Math.round(best.value / 10) : best.value;
  return amount > 0 ? { amount, currency: best.rial ? 'IRR' : 'IRT' } : null;
}

module.exports = { normalize, parseAmount };
