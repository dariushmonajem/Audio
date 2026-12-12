const { openDb } = require('./db');
const { createApp } = require('./app');
const { createTtsClient, createSttClient } = require('./clients');
const { createTools } = require('../tools');

const PORT = Number(process.env.PORT) || 4000;
const db = openDb();

const app = createApp({
  db,
  tts: process.env.TTS_URL ? createTtsClient({ baseUrl: process.env.TTS_URL }) : null,
  stt: process.env.STT_URL ? createSttClient({ baseUrl: process.env.STT_URL }) : null,
  tools: process.env.ENABLE_OCR === '1' ? createTools() : null
});

if (!process.env.ALFRED_API_KEY) console.warn('⚠️  ALFRED_API_KEY is not set: the API is open to anyone who can reach it.');

const server = app.listen(PORT, () => console.log(`ALFRED main-server on http://localhost:${PORT}`));
const stop = () => server.close(() => { db.close(); process.exit(0); });
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
