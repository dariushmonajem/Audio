const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PyWorker } = require('../shared/pyWorker');

const EXT_BY_MIME = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac' };

function createSttApp({ worker, internalKey = process.env.ALFRED_INTERNAL_KEY } = {}) {
  const app = express();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, cb) => cb(null, file.mimetype.split(';')[0] in EXT_BY_MIME)
  });
  app.get('/health', (req, res) => res.json({ ok: true }));
  app.post('/transcribe', upload.single('audio'), async (req, res) => {
    if (internalKey && req.get('x-internal-key') !== internalKey) return res.status(401).json({ error: 'unauthorized' });
    if (!req.file) return res.status(400).json({ error: 'a supported audio file is required (field "audio")' });
    const file = path.join(os.tmpdir(), `alfred-stt-${crypto.randomUUID()}.${EXT_BY_MIME[req.file.mimetype.split(';')[0]]}`);
    try {
      await fs.promises.writeFile(file, req.file.buffer);
      const { text } = await worker.call({ path: file, language: req.body?.language || 'fa' });
      res.json({ text });
    } catch (e) {
      console.error('stt failed:', e.message);
      res.status(500).json({ error: 'speech-to-text failed' });
    } finally {
      fs.unlink(file, () => {});
    }
  });
  return app;
}

if (require.main === module) {
  const worker = new PyWorker({ script: process.env.STT_WORKER || path.join(__dirname, 'worker', 'worker.py'), timeoutMs: 5 * 60 * 1000 });
  const port = Number(process.env.STT_PORT) || 4002;
  createSttApp({ worker }).listen(port, '127.0.0.1', () => console.log(`ALFRED stt on 127.0.0.1:${port}`));
}

module.exports = { createSttApp };
