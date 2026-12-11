// ================== packages ==================
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { execFile } = require('child_process');
const pdfParse = require('pdf-parse');

const app = express();
const PORT = process.env.PORT || 5000;
const PYTHON = process.env.PYTHON || 'python'; // use "python3" on Linux/macOS
const MAX_TEXT_LENGTH = 200000;

// Language -> edge-tts voice (whitelist; the client never sends a raw voice name)
const VOICES = {
    fa: 'fa-IR-DilaraNeural',
    en: 'en-US-JennyNeural',
    la: 'espeak:la'   // Latin via espeak-ng (needs espeak-ng + ffmpeg installed)
};
// lang 'mix' = Persian text with English words: Persian voice + English voice

app.use(cors());
app.use(express.json({ limit: '5mb' }));

// ================== folders ==================
const ROOT_DIR = path.join(__dirname, '..');
const UPLOAD_DIR = path.join(ROOT_DIR, 'uploads', 'pdf');
const OUTPUT_DIR = path.join(__dirname, 'outputs');
const WORKER_PATH = path.join(ROOT_DIR, 'worker', 'worker.py');

fs.mkdirSync(UPLOAD_DIR, { recursive: true });
fs.mkdirSync(OUTPUT_DIR, { recursive: true });

// ================== multer ==================
const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOAD_DIR),
    // random name: never trust the original file name on disk
    filename: (req, file, cb) => cb(null, crypto.randomUUID() + '.pdf')
});

const upload = multer({
    storage,
    fileFilter: (req, file, cb) => {
        if (file.mimetype === 'application/pdf') cb(null, true);
        else cb(new Error('Only PDF files are allowed'), false);
    },
    limits: { fileSize: 20 * 1024 * 1024 }
});

const safeUnlink = (file) => fs.unlink(file, () => {});

// ================== health ==================
app.get('/', (req, res) => {
    res.send('✅ Server is running!');
});

// ================== PDF upload ==================
function cleanPdfText(raw) {
    return raw
        .replace(/\r/g, '')
        .replace(/^[ \t]*[\d۰-۹]+[ \t]*$/gm, '')     // line that is only a page number
        .replace(/-\n(?=\p{L})/gu, '')                // words split with a hyphen
        .replace(/\n{2,}/g, '\n\n')                   // keep paragraphs
        .replace(/(?<!\n)\n(?!\n)/g, ' ')             // newline inside a sentence -> space
        .replace(/[ \t]+/g, ' ')
        .trim();
}

async function renderPage(pageData) {
    const tc = await pageData.getTextContent({
        normalizeWhitespace: false,
        disableCombineTextItems: false
    });
    let lastY, text = '';
    for (const item of tc.items) {
        if (lastY == item.transform[5] || !lastY) text += item.str;
        else text += '\n' + item.str;
        lastY = item.transform[5];
    }
    return text;
}

app.post('/api/pdf/Send', upload.single('pdf'), async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ error: 'No PDF file uploaded' });
    }
    const filePath = req.file.path;

    try {
        const buffer = await fs.promises.readFile(filePath);
        const rawPages = [];

        await pdfParse(buffer, {
            pagerender: async (pageData) => {
                const t = await renderPage(pageData);
                rawPages.push({ page: pageData.pageNumber, text: t });
                return t;
            }
        });

        const pages = rawPages
            .sort((a, b) => a.page - b.page)
            .map((p) => ({ page: p.page, text: cleanPdfText(p.text) }))
            .filter((p) => p.text);

        if (pages.length === 0) {
            return res.status(422).json({ error: 'PDF has no extractable text (scanned PDF?)' });
        }

        res.json({
            success: true,
            fileName: req.file.originalname,
            totalPages: rawPages.length,
            textLength: pages.reduce((sum, p) => sum + p.text.length, 0),
            pages
        });
    } catch (error) {
        console.error('❌ PDF error:', error);
        res.status(500).json({ error: 'Could not read the PDF' });
    } finally {
        safeUnlink(filePath); // the PDF is no longer needed after parsing
    }
});

// ================== TTS convert ==================
app.post('/api/convert', (req, res) => {
    const { text, lang = 'fa' } = req.body || {};

    if (typeof text !== 'string' || text.trim() === '') {
        return res.status(400).json({ error: 'متن رو وارد کن' });
    }
    if (text.length > MAX_TEXT_LENGTH) {
        return res.status(413).json({ error: `Text is too long (max ${MAX_TEXT_LENGTH} characters)` });
    }
    const isMix = lang === 'mix';
    const voice = isMix ? VOICES.fa : VOICES[lang];
    if (!voice) {
        return res.status(400).json({ error: 'Unsupported language' });
    }
    const voiceArgs = isMix ? [voice, VOICES.en] : [voice];

    // unique files per request -> no clashes between simultaneous users
    const id = crypto.randomUUID();
    const inputFile = path.join(OUTPUT_DIR, `${id}.txt`);
    const outputFile = path.join(OUTPUT_DIR, `${id}.mp3`);
    const cleanup = () => { safeUnlink(inputFile); safeUnlink(outputFile); };

    try {
        fs.writeFileSync(inputFile, text.replace(/\r?\n+/g, ' ').trim(), 'utf-8');
    } catch (error) {
        console.error('❌ write error:', error);
        return res.status(500).json({ error: 'Server error' });
    }

    console.log(`⏳ Converting (${lang}, ${text.length} chars)`);

    execFile(
        PYTHON,
        [WORKER_PATH, inputFile, outputFile, ...voiceArgs],
        { timeout: 5 * 60 * 1000 },
        (error, stdout, stderr) => {
            if (error) {
                console.error('❌ worker error:', stderr || error.message);
                cleanup();
                return res.status(500).json({ error: 'خطا در تبدیل متن به صدا' });
            }
            if (!fs.existsSync(outputFile)) {
                cleanup();
                return res.status(500).json({ error: 'فایل صوتی ساخته نشد' });
            }

            res.type('audio/mpeg');
            res.sendFile(outputFile, (err) => {
                if (err) console.error('❌ send error:', err);
                cleanup();
            });
        }
    );
});

// ================== error handler ==================
app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError || err.message === 'Only PDF files are allowed') {
        return res.status(400).json({ error: err.message });
    }
    if (err.type === 'entity.too.large') {
        return res.status(413).json({ error: 'Request body is too large' });
    }
    console.error('❌ unexpected error:', err);
    res.status(500).json({ error: 'Server error' });
});

app.listen(PORT, () => {
    console.log(`🚀 Server on http://localhost:${PORT}`);
    console.log(`📁 Uploads: ${UPLOAD_DIR}`);
    console.log(`📁 Outputs: ${OUTPUT_DIR}`);
});
