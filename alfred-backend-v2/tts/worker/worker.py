"""TTS worker: long-running process, JSON lines on stdin/stdout.

Request : {"id": 1, "engine": "edge"|"piper", "text": "...", "out": "/tmp/x.mp3",
           "voice": "fa-IR-DilaraNeural", "english_voice": "en-US-JennyNeural"|null,
           "model": "/path/model.onnx"}            # model only for piper
Response: {"id": 1, "ok": true} or {"id": 1, "ok": false, "error": "..."}
"""
import asyncio
import json
import re
import sys
import wave

MAX_CHUNK = 3000
LATIN = re.compile(r"[A-Za-z]")
PERSIAN = re.compile(r"[\u0600-\u06FF]")


def split_text(text, max_len=MAX_CHUNK):
    """Split at sentence boundaries (Persian and English)."""
    sentences = re.split(r"(?<=[.!?؟۔])\s+", text)
    chunks, current = [], ""
    for sentence in sentences:
        while len(sentence) > max_len:
            cut = sentence.rfind(" ", 0, max_len)
            cut = cut if cut > 0 else max_len
            if current:
                chunks.append(current)
                current = ""
            chunks.append(sentence[:cut])
            sentence = sentence[cut:].lstrip()
        if len(current) + len(sentence) + 1 > max_len:
            if current:
                chunks.append(current)
            current = sentence
        else:
            current = f"{current} {sentence}".strip()
    if current:
        chunks.append(current)
    return chunks


def segment_by_script(text):
    """[(key, text)]: 'en' for runs of Latin-script words, 'fa' for the rest."""
    segments = []
    for token in text.split():
        key = "en" if LATIN.search(token) and not PERSIAN.search(token) else "fa"
        if segments and segments[-1][0] == key:
            segments[-1][1].append(token)
        else:
            segments.append((key, [token]))
    return [(k, " ".join(t)) for k, t in segments]


async def edge_write(out, text, voice):
    import edge_tts
    for chunk in split_text(text):
        async for message in edge_tts.Communicate(chunk, voice).stream():
            if message["type"] == "audio":
                out.write(message["data"])


def synth_edge(req):
    voice, english_voice = req["voice"], req.get("english_voice")

    async def run():
        with open(req["out"], "wb") as out:
            if english_voice:
                for key, part in segment_by_script(req["text"]):
                    await edge_write(out, part, english_voice if key == "en" else voice)
            else:
                await edge_write(out, req["text"], voice)

    asyncio.run(run())


_piper_cache = {}


def synth_piper(req):
    from piper import PiperVoice
    model = req["model"]
    if model not in _piper_cache:
        _piper_cache[model] = PiperVoice.load(model)
    with wave.open(req["out"], "wb") as wav:
        _piper_cache[model].synthesize_wav(req["text"], wav)


ENGINES = {"edge": synth_edge, "piper": synth_piper}


def main():
    for line in sys.stdin:
        req = json.loads(line)
        try:
            ENGINES[req["engine"]](req)
            resp = {"id": req["id"], "ok": True}
        except Exception as e:
            resp = {"id": req["id"], "ok": False, "error": f"{type(e).__name__}: {e}"}
        print(json.dumps(resp, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
