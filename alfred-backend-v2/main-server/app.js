const express = require('express');
const cors = require('cors');
const multer = require('multer');
const crypto = require('crypto');

const { createRepo } = require('./db');
const { buildReport } = require('./reports');
const { createAgent, compose, parseReceiptText, CATEGORIES, EXPENSE_KEYS } = require('../agent-core');
const D = require('../agent-core/dates');

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (msg) => new HttpError(400, msg);

function parseDateInput(s, field = 'date') {
  if (typeof s !== 'string') throw bad(`${field} is required`);
  if (D.isValidIso(s)) return s;
  const m = s.match(/^(1[34]\d{2})\/(\d{1,2})\/(\d{1,2})$/);
  if (m) {
    const iso = D.jalaliToIso(+m[1], +m[2], +m[3]);
    if (D.isValidIso(iso)) return iso;
  }
  throw bad(`${field} must be YYYY-MM-DD or a Jalali date like 1405/09/21`);
}

function parseAmountInput(v) {
  if (!Number.isInteger(v) || v <= 0 || v > 1e12) throw bad('amount must be a positive integer (toman)');
  return v;
}

function validateTransaction(body) {
  const type = body.type;
  if (!['expense', 'income'].includes(type)) throw bad('type must be expense or income');
  const category = type === 'income' ? 'income' : body.category;
  if (!EXPENSE_KEYS.includes(category) && category !== 'income') throw bad(`category must be one of ${EXPENSE_KEYS.join(', ')}`);
  const pm = body.payment_method ?? null;
  if (pm !== null && !['card', 'cash', 'credit'].includes(pm)) throw bad('payment_method must be card, cash or credit');
  const source = body.source ?? 'manual';
  if (!['text', 'voice', 'receipt', 'manual'].includes(source)) throw bad('invalid source');
  return {
    type, category, source, payment_method: pm,
    amount: parseAmountInput(body.amount),
    note: String(body.note ?? '').slice(0, 200),
    date: parseDateInput(body.date)
  };
}

function periodParams(q, today) {
  const period = q.period ?? 'month';
  if (!['month', 'quarter', 'year'].includes(period)) throw bad('period must be month, quarter or year');
  const now = D.isoToJalali(today);
  const jy = q.year ? Number(q.year) : now.jy;
  const jm = q.month ? Number(q.month) : now.jm;
  if (!Number.isInteger(jy) || jy < 1300 || jy > 1500 || !Number.isInteger(jm) || jm < 1 || jm > 12) throw bad('invalid year/month');
  return { period, jy, jm };
}

function createApp({ db, agent = createAgent(), tts = null, stt = null, tools = null, apiKey = process.env.ALFRED_API_KEY, now = () => new Date() }) {
  const repo = createRepo(db);
  const app = express();
  const today = () => D.tehranToday(now());
  const upload = (prefix) => multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, cb) => cb(file.mimetype.startsWith(prefix) ? null : bad(`Only ${prefix}* files are allowed`), file.mimetype.startsWith(prefix))
  });

  app.use(cors({ origin: process.env.ALFRED_CORS_ORIGIN || true }));
  app.use(express.json({ limit: '100kb' }));
  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

  app.get('/health', (req, res) => res.json({ ok: true, services: { tts: !!tts, stt: !!stt, ocr: !!tools } }));

  app.use('/api', (req, res, next) => {
    if (!apiKey) return next();
    const given = Buffer.from(String(req.get('x-api-key') || ''));
    const want = Buffer.from(apiKey);
    if (given.length === want.length && crypto.timingSafeEqual(given, want)) return next();
    next(new HttpError(401, 'invalid API key'));
  });

  async function converse(text, source) {
    const result = await agent.interpret(text, { now: now(), source });
    switch (result.intent) {
      case 'expense':
      case 'income':
        return { intent: result.intent, reply: compose.draft(result.draft), draft: result.draft };
      case 'report': {
        const j = D.isoToJalali(today());
        const base = result.offset ? D.addMonths(j.jy, j.jm, result.offset) : j;
        const report = buildReport(repo, result.period, base.jy, base.jm);
        return { intent: 'report', reply: compose.report(report), report };
      }
      case 'debts': {
        const items = repo.listObligations({ status: 'pending' });
        return { intent: 'debts', reply: compose.debts(items), obligations: items };
      }
      default: return { intent: 'unknown', reply: compose.help() };
    }
  }

  app.post('/api/chat', wrap(async (req, res) => {
    const text = req.body?.text;
    if (typeof text !== 'string' || !text.trim()) throw bad('text is required');
    if (text.length > 1000) throw bad('text is too long');
    res.json(await converse(text, 'text'));
  }));

  app.post('/api/voice', upload('audio/').single('audio'), wrap(async (req, res) => {
    if (!stt) throw new HttpError(503, 'speech-to-text service is not configured');
    if (!req.file) throw bad('audio file is required (field "audio")');
    const transcript = (await stt.transcribe(req.file.buffer, req.file.originalname, req.file.mimetype)).trim();
    if (!transcript) return res.json({ transcript, intent: 'unknown', reply: 'صدایی تشخیص داده نشد. دوباره تلاش کنید.' });
    res.json({ transcript, ...(await converse(transcript, 'voice')) });
  }));

  app.post('/api/tts', wrap(async (req, res) => {
    if (!tts) throw new HttpError(503, 'text-to-speech service is not configured');
    const { text, lang = 'fa' } = req.body || {};
    if (typeof text !== 'string' || !text.trim()) throw bad('text is required');
    if (text.length > 2000) throw bad('text is too long for the assistant voice');
    const audio = await tts.synthesize(text, lang);
    res.type(audio.contentType).send(audio.buffer);
  }));

  app.post('/api/receipts', upload('image/').single('image'), wrap(async (req, res) => {
    if (!tools) throw new HttpError(503, 'receipt reader is not configured');
    if (!req.file) throw bad('image file is required (field "image")');
    const ocrText = await tools.readReceipt(req.file.buffer);
    const draft = parseReceiptText(ocrText, { now: now() });
    if (!draft) return res.status(422).json({ error: 'مبلغ فاکتور تشخیص داده نشد', ocrText });
    res.json({ draft, ocrText, reply: compose.draft(draft) });
  }));

  app.post('/api/transactions', wrap(async (req, res) => {
    res.status(201).json(repo.addTransaction(validateTransaction(req.body || {})));
  }));
  app.get('/api/transactions', wrap(async (req, res) => {
    const from = req.query.from ? parseDateInput(req.query.from, 'from') : undefined;
    const to = req.query.to ? parseDateInput(req.query.to, 'to') : undefined;
    const limit = Math.min(Number(req.query.limit) || 200, 1000);
    res.json(repo.listTransactions({ from, to, limit }));
  }));
  app.delete('/api/transactions/:id', wrap(async (req, res) => {
    if (!repo.deleteTransaction(Number(req.params.id))) throw new HttpError(404, 'not found');
    res.status(204).end();
  }));

  app.post('/api/obligations', wrap(async (req, res) => {
    const b = req.body || {};
    if (typeof b.title !== 'string' || !b.title.trim()) throw bad('title is required');
    const kind = b.kind ?? 'loan';
    if (!['loan', 'credit', 'bill', 'other'].includes(kind)) throw bad('invalid kind');
    res.status(201).json(repo.addObligation({
      title: b.title.trim().slice(0, 100), kind,
      amount: parseAmountInput(b.amount), due_date: parseDateInput(b.due_date, 'due_date')
    }));
  }));
  app.get('/api/obligations', wrap(async (req, res) => {
    const status = req.query.status ?? null;
    if (status !== null && !['pending', 'paid'].includes(status)) throw bad('status must be pending or paid');
    res.json(repo.listObligations({ status }));
  }));
  app.post('/api/obligations/:id/pay', wrap(async (req, res) => {
    const date = req.body?.date ? parseDateInput(req.body.date) : today();
    const out = repo.payObligation(Number(req.params.id), date);
    if (out.error === 'not_found') throw new HttpError(404, 'not found');
    if (out.error === 'already_paid') throw new HttpError(409, 'already paid');
    res.json(out);
  }));
  app.delete('/api/obligations/:id', wrap(async (req, res) => {
    if (!repo.deleteObligation(Number(req.params.id))) throw new HttpError(404, 'not found');
    res.status(204).end();
  }));

  app.get('/api/calendar', wrap(async (req, res) => {
    const { jy, jm } = periodParams({ ...req.query, period: 'month' }, today());
    const range = D.monthRange(jy, jm);
    const days = new Map();
    const day = (iso) => days.get(iso) || days.set(iso, { transactions: 0, obligations: 0, overdue: false }).get(iso);
    repo.listTransactions({ ...range, limit: 5000 }).forEach((t) => { day(t.date).transactions++; });
    repo.listObligations(range).forEach((o) => {
      const d = day(o.due_date);
      d.obligations++;
      if (o.status === 'pending' && o.due_date < today()) d.overdue = true;
    });
    res.json({
      year: jy, month: jm, monthName: D.MONTH_NAMES[jm - 1], today: today(),
      days: Array.from({ length: D.monthLength(jy, jm) }, (_, i) => {
        const iso = D.jalaliToIso(jy, jm, i + 1);
        return { day: i + 1, date: iso, ...(days.get(iso) || { transactions: 0, obligations: 0, overdue: false }) };
      })
    });
  }));

  app.get('/api/calendar/day', wrap(async (req, res) => {
    const date = req.query.date ? parseDateInput(req.query.date, 'date') : today();
    const events = [
      ...repo.listObligations({ from: date, to: date }).map((o) => ({
        type: 'obligation', id: o.id, title: o.title, amount: o.amount, kind: o.kind,
        status: o.status === 'paid' ? 'done' : date < today() ? 'overdue' : 'pending'
      })),
      ...repo.listTransactions({ from: date, to: date }).map((t) => ({
        type: 'transaction', id: t.id, title: t.note || CATEGORIES[t.category], amount: t.amount,
        category: t.category, direction: t.type, status: 'done'
      }))
    ];
    res.json({ date, jalali: D.formatJalali(date), events });
  }));

  app.get('/api/reports', wrap(async (req, res) => {
    const { period, jy, jm } = periodParams(req.query, today());
    res.json(buildReport(repo, period, jy, jm));
  }));
  app.get('/api/meta', (req, res) => res.json({ categories: CATEGORIES }));

  app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError) return res.status(400).json({ error: err.message });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'request body is too large' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'invalid JSON' });
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    console.error('unexpected error:', err);
    res.status(502).json({ error: 'internal or upstream service error' });
  });

  return app;
}

module.exports = { createApp };
