# ALFRED — Text-to-Speech Web Application

A local-first text-to-speech app: browser UI → Express API → Python worker → WAV audio.

> **Status:** Early development. Text-to-speech works end-to-end. PDF upload and Piper integration are incomplete.

---

## Table of Contents

1. [Overview](#1-overview)
2. [Feature Status](#2-feature-status)
3. [Architecture](#3-architecture)
4. [Tech Stack](#4-tech-stack)
5. [Repository Structure](#5-repository-structure)
6. [Requirements](#6-requirements)
7. [Setup](#7-setup)
8. [Running the App](#8-running-the-app)
9. [API Reference](#9-api-reference)
10. [Known Issues](#10-known-issues)
11. [Roadmap](#11-roadmap)
12. [Contributing](#12-contributing)
13. [License](#13-license)

---

## 1. Overview

| Item | Detail |
|---|---|
| Purpose | Convert text to speech through a web interface |
| Active TTS engine | `edge-tts` (online, Microsoft service) |
| Originally planned engine | Piper TTS with local ONNX models (code present but commented out) |
| Target languages | English and Persian |
| UI language | Persian labels |

**Request flow**

1. User enters text in the browser.
2. Frontend sends it to the Express backend.
3. Backend writes the text to a temporary file and runs the Python worker.
4. Worker synthesises audio and writes a WAV file.
5. Backend returns the WAV; browser plays it and offers a download.

---

## 2. Feature Status

| Feature | Status | Notes |
|---|---|---|
| Text → speech via web form | ✅ Working | |
| `POST /convert` endpoint | ✅ Working | Empty text returns `400` |
| Audio player + download link | ✅ Working | |
| CORS for local development | ✅ Working | |
| PDF upload | ❌ Broken | `UPLOAD_URL` undefined in frontend; no backend endpoint |
| Piper / ONNX local voices | 🚧 Incomplete | Commented-out code in `worker.py` |
| Voice selection in UI | 🚧 Incomplete | Worker accepts a voice arg; backend never passes it (defaults to `en-US-JennyNeural`) |
| Automated tests | ❌ None | `npm test` is a placeholder |

---

## 3. Architecture

```
Browser (frontend/)
      │  POST /convert  {"text": "..."}
      ▼
Express backend (backend/server.js)  :5000
      │  writes outputs/input.txt, runs worker
      ▼
Python worker (worker/worker.py)
      │  writes outputs/output.wav
      ▼
WAV file → HTTP response → browser player
```

| Component | Responsibility |
|---|---|
| **Frontend** | Static HTML/CSS/JS. Calls `http://localhost:5000/convert`, builds an object URL, shows player and download link. |
| **Backend** | Express 5 on port `5000`. Uses `cors` and `express.json()`. Validates input, invokes the worker via `child_process.exec`, returns `output.wav`. |
| **Worker** | Reads a UTF-8 text file and writes a WAV using `edge_tts.Communicate(text, voice).save(...)`. Optional third argument sets the voice. |

---

## 4. Tech Stack

| Layer | Technology |
|---|---|
| Frontend | HTML, CSS, vanilla JavaScript |
| Backend | Node.js, Express 5, `cors` |
| Worker | Python 3, `edge-tts`, `asyncio` |
| Planned TTS | Piper TTS, ONNX models |

---

## 5. Repository Structure

```
Audio/
├── backend/
│   ├── outputs/               # Generated text and audio (runtime)
│   ├── package.json
│   └── server.js              # Express API
├── frontend/
│   ├── index.html
│   ├── script.js
│   └── style.css
├── models/                    # Reserved for Piper ONNX voices
│   ├── en_US-ljspeech-high.onnx(.json)
│   └── fa_IR-mana-medium.onnx(.json)
├── worker/
│   ├── python-mentorship/     # Unrelated practice files
│   └── worker.py              # Speech synthesis worker
├── READ ME                    # Legacy file
└── README.md
```

> The worker does **not** currently load anything from `models/`.

---

## 6. Requirements

| Requirement | Detail |
|---|---|
| Node.js | 18+ recommended (no `engines` field is set) |
| Python | 3.x with `pip` |
| Python package | `edge-tts` |
| Network | Internet access (edge-tts uses Microsoft's online service) |
| Database | None |

---

## 7. Setup

```bash
# 1. Clone
git clone https://github.com/dariushmonajem/Audio.git
cd Audio

# 2. Backend dependencies
cd backend && npm install && cd ..

# 3. Python environment
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install edge-tts
```

No `requirements.txt` exists; `edge-tts` is the only confirmed dependency.

---

## 8. Running the App

**Start the backend**

```bash
cd backend
npm start
```

Expected output:

```
Server running on http://localhost:5000
Output folder: /path/to/Audio/backend/outputs
```

**Open the frontend**

Open `frontend/index.html` in a browser, or serve the folder with any static server. The backend must be running on port `5000`.

**Quick API test**

```bash
curl -X POST http://localhost:5000/convert \
  -H "Content-Type: application/json" \
  -d '{"text":"Hello from ALFRED"}' \
  --output test.wav
```

---

## 9. API Reference

### `POST /convert`

| | |
|---|---|
| Content-Type | `application/json` |
| Body | `{ "text": "string" }` |
| Success | `200` — binary WAV file |
| Error | `400` — JSON error when `text` is empty |

---

## 10. Known Issues

| # | Issue | Location | Suggested fix |
|---|---|---|---|
| 1 | `UPLOAD_URL` is undefined, so PDF upload fails | `frontend/script.js` | Define it, or hide the PDF UI until ready |
| 2 | No PDF endpoint | `backend/server.js` | Add PDF text extraction route feeding `/convert` |
| 3 | Voice is never passed to the worker | `backend/server.js` | Forward a `voice` field from the request |
| 4 | Piper code commented out | `worker/worker.py` | Reactivate and test, or remove |
| 5 | No tests, no `requirements.txt`, no root `LICENSE` | repo root | Add them |

---

## 11. Roadmap

- [ ] Fix PDF upload and add backend extraction
- [ ] Add voice and language selection (UI → backend → worker)
- [ ] Complete Piper integration with local ONNX models
- [ ] Add backend and worker tests
- [ ] Add `requirements.txt` and a root `LICENSE`

---

## 12. Contributing

1. Fork the repository.
2. Create a branch: `git checkout -b feature/your-feature`.
3. Keep changes focused; avoid touching unrelated files.
4. Test the backend and worker locally.
5. Open a pull request describing what changed and what remains incomplete.

Do not commit generated audio or large ONNX models unless `.gitignore` allows it.

---

## 13. License

The backend package declares **ISC**. There is no project-wide `LICENSE` file yet. `edge-tts` and any Piper voice models have their own licenses; check them before redistribution.
