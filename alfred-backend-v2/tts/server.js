const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PyWorker } = require('../shared/pyWorker');

const MAX_TEXT = 20000;
const ENGINE = process.env.TTS_ENGINE || 'edge'; // 'edge' (online, needs internet) | 'piper' (offline)

// The client sends a language, never a raw voice name.
const EDGE_VOICES = { fa: 'fa-IR-DilaraNeural', en: 'en-US-JennyNeural' };
const PIPER_MODELS = { fa: process.env.PIPER_MODEL_FA, en: process.env.PIPER_MODEL_EN };

function createTtsApp({ worker, internalKey = process.env.ALFRED_INTERNAL_KEY, engine = ENGINE } = {}) {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (req, res) => res.json({ ok: true, engine }));

  app.post('/synthesize', async (req, res) => {
    if (internalKey && req.get('x-internal-key') !== internalKey) return res.status(401).json({ error: 'unauthorized' });
    const { text, lang = 'fa' } = req.body || {};
    if (typeof text !== 'string' || !text.trim()) return res.status(400).json({ error: 'text is required' });
    if (text.length > MAX_TEXT) return res.status(413).json({ error: `text is too long (max ${MAX_TEXT})` });
    if (!['fa', 'en', 'mix'].includes(lang)) return res.status(400).json({ error: 'lang must be fa, en or mix' });

    const job = { engine, text: text.replace(/\s+/g, ' ').trim() };
    let ext = 'mp3';
    if (engine === 'piper') {
      const model = PIPER_MODELS[lang === 'mix' ? 'fa' : lang];
      if (!model) return res.status(400).json({ error: `no Piper model configured for ${lang}` });
      Object.assign(job, { model });
      ext = 'wav';
    } else {
      Object.assign(job, { voice: EDGE_VOICES[lang === 'mix' ? 'fa' : lang], english_voice: lang === 'mix' ? EDGE_VOICES.en : null });
    }
    const out = path.join(os.tmpdir(), `alfred-tts-${crypto.randomUUID()}.${ext}`);
    const cleanup = () => fs.unlink(out, () => {});

    try {
      await worker.call({ ...job, out });
      res.type(ext === 'wav' ? 'audio/wav' : 'audio/mpeg');
      res.sendFile(out, (err) => { if (err) console.error('send error:', err.message); cleanup(); });
    } catch (e) {
      cleanup();
      console.error('tts failed:', e.message);
      res.status(500).json({ error: 'text-to-speech failed' });
    }
  });
  return app;
}

if (require.main === module) {
  const worker = new PyWorker({ script: process.env.TTS_WORKER || path.join(__dirname, 'worker', 'worker.py'), timeoutMs: 5 * 60 * 1000 });
  const port = Number(process.env.TTS_PORT) || 4001;
  // Internal service: listen on localhost only. Only the main-server should reach it.
  createTtsApp({ worker }).listen(port, '127.0.0.1', () => console.log(`ALFRED tts (${ENGINE}) on 127.0.0.1:${port}`));
}

module.exports = { createTtsApp };
