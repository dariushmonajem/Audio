const test = require('node:test');
const assert = require('node:assert/strict');
const agent = require('../agent-core');

const NOW = new Date('2026-12-12T10:00:00Z');
const amount = (t) => agent.parseAmount(t)?.amount ?? null;

test('amounts: digits, Persian digits, words, units', () => {
  assert.equal(amount('۳۵۰ هزار تومان'), 350000);
  assert.equal(amount('350,000 تومان'), 350000);
  assert.equal(amount('۲ میلیون و ۵۰۰ هزار'), 2500000);
  assert.equal(amount('سیصد و پنجاه هزار تومن'), 350000);
  assert.equal(amount('ده میلیون و پانصد هزار تومان'), 10500000);
  assert.equal(amount('۳.۵ میلیون تومان'), 3500000);
  assert.equal(amount('۲۵۰۰۰۰ ریال'), 25000);
  assert.equal(amount('هزار تومان'), 1000);
});

test('amounts: small numbers that are not money are ignored', () => {
  assert.equal(amount('۱۵ دی رفتم دکتر'), null);
  assert.equal(amount('سه تا نون خریدم'), null);
  assert.equal(amount('سلام'), null);
});

test('amounts: the amount wins over other numbers in the sentence', () => {
  assert.equal(amount('۳ تا کتاب خریدم ۴۵۰ هزار تومان'), 450000);
});

test('interpret: expense draft with date, category, payment method', async () => {
  const r = await agent.interpret('دیروز ۱۲۰ هزار تومان تاکسی دادم با کارت بانکی', { now: NOW });
  assert.equal(r.intent, 'expense');
  assert.deepEqual(r.draft, {
    type: 'expense', amount: 120000, category: 'transport', note: r.draft.note,
    payment_method: 'card', date: '2026-12-11', source: 'text'
  });
});

test('interpret: income, report, debts, unknown', async () => {
  assert.equal((await agent.interpret('حقوقم رو گرفتم ده میلیون تومان', { now: NOW })).intent, 'income');
  const rep = await agent.interpret('هزینه‌های ماه قبل رو نشون بده', { now: NOW });
  assert.deepEqual([rep.intent, rep.period, rep.offset], ['report', 'month', -1]);
  assert.equal((await agent.interpret('بدهی‌هام چطوره؟', { now: NOW })).intent, 'debts');
  assert.equal((await agent.interpret('هوا چطوره', { now: NOW })).intent, 'unknown');
  assert.equal((await agent.interpret('', { now: NOW })).intent, 'unknown');
});

test('dates: Jalali <-> ISO and Tehran day boundary', () => {
  assert.equal(agent.jalaliToIso(1405, 9, 21), '2026-12-12');
  assert.equal(agent.formatJalali('2026-12-12'), '1405/09/21');
  assert.equal(agent.tehranToday(new Date('2026-12-12T21:00:00Z')), '2026-12-13');
  assert.deepEqual(agent.monthRange(1405, 12), { from: '2027-02-20', to: '2027-03-20' });
});

test('receipt: picks the total line, not the largest unrelated number', () => {
  const d = agent.parseReceiptText('فروشگاه ۱۲۳۴۵۶۷\nشیر 45,000\nجمع کل: 350,000\nتاریخ 1405/09/20', { now: NOW });
  assert.equal(d.amount, 350000);
  assert.equal(d.date, '2026-12-11');
  assert.equal(d.source, 'receipt');
  assert.equal(agent.parseReceiptText('بدون عدد', { now: NOW }), null);
});
