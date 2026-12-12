const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../main-server/db');
const { createApp } = require('../main-server/app');

const NOW = new Date('2026-12-12T10:00:00Z');

async function start(extra = {}) {
  const db = openDb(':memory:');
  const server = createApp({ db, now: () => NOW, apiKey: null, ...extra }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body, headers = {}) => {
    const res = await fetch(base + path, {
      method, headers: { 'content-type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  return { call, db, base, close: () => { server.close(); db.close(); } };
}

test('chat -> draft -> confirm -> report (the main user flow)', async (t) => {
  const s = await start(); t.after(s.close);
  const chat = await s.call('POST', '/api/chat', { text: 'امروز ۳۵۰ هزار تومان خرید کردم با کارت بانکی' });
  assert.equal(chat.body.intent, 'expense');
  assert.equal((await s.call('GET', '/api/transactions')).body.length, 0);
  const saved = await s.call('POST', '/api/transactions', chat.body.draft);
  assert.equal(saved.status, 201);
  await s.call('POST', '/api/transactions', { type: 'expense', amount: 200000, category: 'transport', date: '1405/09/05' });
  await s.call('POST', '/api/transactions', { type: 'expense', amount: 450000, category: 'services', date: '1405/08/10' });
  const rep = (await s.call('GET', '/api/reports?period=month')).body;
  assert.equal(rep.total, 550000);
  assert.equal(rep.previousTotal, 450000);
  assert.equal(rep.changePercent, 22);
  assert.equal(rep.categories.reduce((a, c) => a + c.percent, 0), 100);
  assert.equal(rep.series.length, 30);
  assert.equal(rep.series[20].amount, 350000);
  const ask = await s.call('POST', '/api/chat', { text: 'هزینه‌های این ماه رو نشون بده' });
  assert.equal(ask.body.intent, 'report');
  assert.equal(ask.body.report.total, 550000);
});

test('transaction validation', async (t) => {
  const s = await start(); t.after(s.close);
  const ok = { type: 'expense', amount: 1000, category: 'daily', date: '2026-12-12' };
  for (const patch of [{ amount: -5 }, { amount: 10.5 }, { amount: '1000' }, { type: 'x' }, { category: 'nope' }, { date: 'yesterday' }, { date: '2026-13-40' }, { payment_method: 'bitcoin' }]) {
    assert.equal((await s.call('POST', '/api/transactions', { ...ok, ...patch })).status, 400, JSON.stringify(patch));
  }
  assert.equal((await s.call('POST', '/api/transactions', ok)).status, 201);
  assert.equal((await s.call('POST', '/api/chat', {})).status, 400);
});

test('obligations: pay creates the expense exactly once', async (t) => {
  const s = await start(); t.after(s.close);
  const ob = (await s.call('POST', '/api/obligations', { title: 'قسط وام', amount: 2000000, due_date: '1405/09/21' })).body;
  const debts = await s.call('POST', '/api/chat', { text: 'بدهی‌هام چطوره؟' });
  assert.equal(debts.body.obligations.length, 1);
  const day = (await s.call('GET', '/api/calendar/day?date=2026-12-12')).body;
  assert.equal(day.events[0].status, 'pending');
  const paid = await s.call('POST', `/api/obligations/${ob.id}/pay`, {});
  assert.equal(paid.status, 200);
  assert.equal(paid.body.transaction.amount, 2000000);
  assert.equal((await s.call('POST', `/api/obligations/${ob.id}/pay`, {})).status, 409);
  assert.equal((await s.call('GET', '/api/transactions')).body.length, 1);
  assert.equal((await s.call('POST', '/api/obligations/999/pay', {})).status, 404);
});

test('calendar marks overdue obligations', async (t) => {
  const s = await start(); t.after(s.close);
  await s.call('POST', '/api/obligations', { title: 'قبض', amount: 90000, due_date: '1405/09/10', kind: 'bill' });
  const cal = (await s.call('GET', '/api/calendar?year=1405&month=9')).body;
  assert.equal(cal.days.length, 30);
  assert.equal(cal.days[9].overdue, true);
  assert.equal(cal.days[10].overdue, false);
});

test('API key is enforced when configured', async (t) => {
  const s = await start({ apiKey: 'secret' }); t.after(s.close);
  assert.equal((await s.call('GET', '/api/meta')).status, 401);
  assert.equal((await s.call('GET', '/api/meta', undefined, { 'x-api-key': 'wrong!' })).status, 401);
  assert.equal((await s.call('GET', '/api/meta', undefined, { 'x-api-key': 'secret' })).status, 200);
  assert.equal((await s.call('GET', '/health')).status, 200);
});

test('voice / tts / receipts use injected services and degrade to 503', async (t) => {
  const s = await start({
    stt: { transcribe: async () => 'دیروز ۸۰ هزار تومان نون خریدم' },
    tts: { synthesize: async () => ({ buffer: Buffer.from('AUDIO'), contentType: 'audio/mpeg' }) },
    tools: { readReceipt: async () => 'جمع کل 120,000' }
  });
  t.after(s.close);
  const form = (field, type, name) => { const f = new FormData(); f.append(field, new Blob([Buffer.alloc(100)], { type }), name); return f; };
  const voice = await (await fetch(s.base + '/api/voice', { method: 'POST', body: form('audio', 'audio/webm', 'a.webm') })).json();
  assert.equal(voice.draft.amount, 80000);
  assert.equal(voice.draft.source, 'voice');
  assert.equal(voice.draft.date, '2026-12-11');
  const wrongType = await fetch(s.base + '/api/voice', { method: 'POST', body: form('audio', 'text/plain', 'a.txt') });
  assert.equal(wrongType.status, 400);
  const rec = await (await fetch(s.base + '/api/receipts', { method: 'POST', body: form('image', 'image/jpeg', 'r.jpg') })).json();
  assert.equal(rec.draft.amount, 120000);
  const audio = await fetch(s.base + '/api/tts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'سلام' }) });
  assert.equal(audio.headers.get('content-type'), 'audio/mpeg');
  const bare = await start(); t.after(bare.close);
  assert.equal((await bare.call('POST', '/api/tts', { text: 'x' })).status, 503);
});

test('a failing upstream service becomes a 502, not a crash', async (t) => {
  const s = await start({ tts: { synthesize: async () => { throw new Error('down'); } } }); t.after(s.close);
  assert.equal((await s.call('POST', '/api/tts', { text: 'سلام' })).status, 502);
  assert.equal((await s.call('GET', '/health')).status, 200);
});
