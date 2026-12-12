"""Receipt OCR worker (Tesseract): JSON lines on stdin/stdout.
Request : {"id": 1, "image_b64": "..."}   Response: {"id": 1, "ok": true, "text": "..."}
Needs: tesseract-ocr with the 'fas' language pack, and pip install pytesseract pillow.
"""
import base64
import io
import json
import sys


def ocr(req):
    import pytesseract
    from PIL import Image
    img = Image.open(io.BytesIO(base64.b64decode(req["image_b64"])))
    img.load()
    return pytesseract.image_to_string(img, lang="fas+eng")


def main():
    for line in sys.stdin:
        req = json.loads(line)
        try:
            resp = {"id": req["id"], "ok": True, "text": ocr(req)}
        except Exception as e:
            resp = {"id": req["id"], "ok": False, "error": f"{type(e).__name__}: {e}"}
        print(json.dumps(resp, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
