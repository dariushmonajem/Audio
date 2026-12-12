"""STT worker (faster-whisper): long-running process, JSON lines on stdin/stdout.

Request : {"id": 1, "path": "/tmp/audio.webm", "language": "fa"}
Response: {"id": 1, "ok": true, "text": "..."}
The model is loaded on the first request and then kept in memory.
"""
import json
import os
import sys

_model = None


def get_model():
    global _model
    if _model is None:
        from faster_whisper import WhisperModel
        size = os.environ.get("WHISPER_MODEL", "small")
        _model = WhisperModel(size, device=os.environ.get("WHISPER_DEVICE", "cpu"),
                              compute_type=os.environ.get("WHISPER_COMPUTE", "int8"))
    return _model


def transcribe(req):
    segments, _info = get_model().transcribe(req["path"], language=req.get("language", "fa"),
                                             vad_filter=True, beam_size=5)
    return " ".join(s.text.strip() for s in segments).strip()


def main():
    for line in sys.stdin:
        req = json.loads(line)
        try:
            resp = {"id": req["id"], "ok": True, "text": transcribe(req)}
        except Exception as e:
            resp = {"id": req["id"], "ok": False, "error": f"{type(e).__name__}: {e}"}
        print(json.dumps(resp, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
