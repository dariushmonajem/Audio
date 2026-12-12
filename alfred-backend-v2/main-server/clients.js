// HTTP clients for the TTS / STT services (separate processes, see /tts and /stt).
async function check(res, what) {
  if (res.ok) return res;
  let detail = '';
  try { detail = (await res.json()).error; } catch { /* not JSON */ }
  throw new Error(`${what} service failed (${res.status}) ${detail || ''}`.trim());
}

function createTtsClient({ baseUrl, key = process.env.ALFRED_INTERNAL_KEY }) {
  return {
    async synthesize(text, lang = 'fa') {
      const res = await check(await fetch(`${baseUrl}/synthesize`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-internal-key': key || '' },
        body: JSON.stringify({ text, lang }),
        signal: AbortSignal.timeout(60_000)
      }), 'tts');
      return { buffer: Buffer.from(await res.arrayBuffer()), contentType: res.headers.get('content-type') || 'audio/mpeg' };
    }
  };
}

function createSttClient({ baseUrl, key = process.env.ALFRED_INTERNAL_KEY }) {
  return {
    async transcribe(buffer, filename = 'audio', mimetype = 'application/octet-stream') {
      const form = new FormData();
      form.append('audio', new Blob([buffer], { type: mimetype }), filename);
      const res = await check(await fetch(`${baseUrl}/transcribe`, {
        method: 'POST', headers: { 'x-internal-key': key || '' }, body: form, signal: AbortSignal.timeout(120_000)
      }), 'stt');
      return (await res.json()).text || '';
    }
  };
}

module.exports = { createTtsClient, createSttClient };
