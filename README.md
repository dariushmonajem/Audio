# 📚 PDF to Audio (TTS) Converter

A full-stack web application that extracts text from PDF files (or accepts raw text) and converts it into high-quality MP3 audio using Microsoft Edge TTS. The application features a modern, responsive UI with dark/light mode and RTL support, making it ideal for Persian and English texts.

## ✨ Features

*   **PDF Text Extraction:** Upload a PDF file (up to 20MB) and automatically extract text page by page.
*   **Smart Pagination:** Select a specific range of pages (e.g., from page 5 to 15) to convert, saving time and processing power.
*   **Multi-Language Support:** 
    *   **Persian (Farsi):** High-quality neural voice (`fa-IR-DilaraNeural`).
    *   **English:** High-quality neural voice (`en-US-JennyNeural`).
    *   **Mixed Mode:** Automatically detects Persian and English words in the same sentence and uses the appropriate voice for each.
*   **Modern UI:** Fully responsive design with support for RTL (Right-to-Left) layout, dark/light mode based on system preferences, and keyboard shortcuts.
*   **Asynchronous Architecture:** The Node.js server spawns a separate Python worker to handle the heavy TTS processing, preventing the main server from blocking.

## 🛠️ Tech Stack

*   **Frontend:** HTML5, CSS3 (CSS Variables for theming), Vanilla JavaScript (No frameworks, pure DOM manipulation).
*   **Backend:** Node.js, Express.js.
*   **File Uploads:** Multer.
*   **PDF Parsing:** `pdf-parse`.
*   **Audio Generation (Worker):** Python 3, `edge-tts`, `espeak-ng` (fallback for Latin), `ffmpeg` (for audio formatting).

## ⚙️ How It Works

1.  **Upload:** The user uploads a PDF. The Node.js server extracts the text using `pdf-parse` and returns it to the frontend.
2.  **Selection:** The user selects the language, page range, and clicks "Convert".
3.  **Processing:** The frontend sends the text to the `/api/convert` endpoint.
4.  **Worker Execution:** The Node.js server saves the text to a temporary file and uses `child_process.execFile` to run `worker.py`.
5.  **Audio Generation:** The Python worker chunks the text, connects to the Edge TTS API, generates the MP3 file, and saves it.
6.  **Delivery:** The Node.js server sends the generated MP3 back to the client and cleans up the temporary files.

## 🚀 Local Setup & Installation

To run this project locally, follow these steps:

### Prerequisites
*   Node.js (v16 or higher)
*   Python 3.8+
*   `espeak-ng` and `ffmpeg` installed on your system (required for Latin/mixed voice support).

### 1. Install Node.js Dependencies
```bash
npm init -y
npm install express cors multer pdf-parse
