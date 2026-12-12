const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { execFileSync } = require('child_process');
const { PyWorker } = require('../shared/pyWorker');
const { createTtsApp } = require('../tts/server');
const { createSttApp } = require('../stt/server');

const FAKE = path.join(__dirname, 'fixtures', 'fake_worker.py');

test('PyWorker: ignores stray output, serialises calls, reports worker errors', async (t) => {
  const w = new PyWorker({ script: FAKE, timeoutMs: 3000 }); t.after(() => w.close());
  const [a, b] = await Promise.all([w.call({ text: 'one' }), w.call({ text: 'two' })]);
  assert.deepEqual([a.echo, b.echo], ['one', 'two']);
  await assert.rejects(w.call({ op: 'fail' }), /boom/);
  assert.equal((await w.call({ text: 'still alive' })).echo, 'still alive');
});

test('PyWorker: recovers after a crash and after a timeout', async (t) => {
  const w = new PyWorker({ script: FAKE, timeoutMs: 800 }); t.after(() => w.close());
  await assert.rejects(w.call({ op: 'crash' }), /exited/);
  assert.equal((await w.call({ text: 'after crash' })).echo, 'after crash');
  await assert.rejects(w.call({ op: 'sleep' }), /timeout/);
  assert.equal((await w.call({ text: 'after timeout' })).echo, 'after timeout');
});

test('tts service: validates input, checks the internal key, returns audio', async (t) => {
  const worker = new PyWorker({ script: FAKE, timeoutMs: 3000 }); t.after(() => worker.close());
  const server = createTtsApp({ worker, internalKey: 'k' }).listen(0); t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}/synthesize`;
  const post = (body, key = 'k') => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-internal-key': key }, body: JSON.stringify(body) });
  assert.equal((await post({ text: 'سلام' }, 'nope')).status, 401);
  assert.equal((await post({ text: '' })).status, 400);
  assert.equal((await post({ text: 'x', lang: 'klingon' })).status, 400);
  const ok = await post({ text: 'سلام دنیا', lang: 'mix' });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('content-type'), 'audio/mpeg');
  assert.equal(await ok.text(), 'FAKEAUDIO');
});

test('stt service: accepts audio only, returns text', async (t) => {
  const worker = new PyWorker({ script: FAKE, timeoutMs: 3000 }); t.after(() => worker.close());
  const server = createSttApp({ worker, internalKey: null }).listen(0); t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}/transcribe`;
  const form = (type) => { const f = new FormData(); f.append('audio', new Blob([Buffer.alloc(50)], { type }), 'x'); return f; };
  assert.equal((await fetch(url, { method: 'POST', body: form('application/x-msdownload') })).status, 400);
  const ok = await fetch(url, { method: 'POST', body: form('audio/webm;codecs=opus') });
  assert.match((await ok.json()).text, /خرید/);
});

test('python tts worker: text splitting keeps chunks short and loses nothing', () => {
  const code = `
import sys; sys.path.insert(0, ${JSON.stringify(path.join(__dirname, '..', 'tts', 'worker'))})
import worker, json
text = ' '.join(['جملهٔ شمارهٔ %d است.' % i for i in range(400)])
chunks = worker.split_text(text, 500)
assert all(len(c) <= 500 for c in chunks), 'chunk too long'
assert ' '.join(chunks).split() == text.split(), 'text lost'
seg = worker.segment_by_script('این یک test است و API هم داریم')
print(json.dumps(seg, ensure_ascii=False))`;
  const out = JSON.parse(execFileSync('python3', ['-c', code], { encoding: 'utf8' }));
  assert.deepEqual(out.map((s) => s[0]), ['fa', 'en', 'fa', 'en', 'fa']);
});
