// ==================packages and dependencies==================
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { exec } = require('child_process');
const pdfParse = require('pdf-parse');
const crypto = require('crypto')
const app = express()
const PORT = 5000;

app.use(cors());
app.use(express.json());
// ==================folder path========================
const ROOT_DIR = path.join(__dirname, '..');
const UPLOAD_DIR = path.join(ROOT_DIR, 'uploads', 'pdf');
const OUTPUT_DIR = path.join(__dirname, 'outputs');
// ================== make folder  base on path========================
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
fs.mkdirSync(OUTPUT_DIR, { recursive: true });

//==================multer========================
// ---------- multer Storage ---------
const storage = multer.diskStorage({
    destination: (req, file, cb) => {cb(null, UPLOAD_DIR);},
    filename:(req,file,cb) =>{ 
             const unique = Date.now() + '-' + Math.round(Math.random() * 1e9);
             cb(null, unique + '-' + file.originalname);
        },
    }
);
// ---------- multer Upload ---------
const upload = multer({
    storage,
    fileFilter: (req, file, cb) => {
        if (file.mimetype === 'application/pdf') cb(null, true);
        else cb(new Error('Only PDF files are allowed'), false);
    },
    limits: { fileSize: 20 * 1024 * 1024 }
});
// ---------- health ----------
app.get('/', (req, res) => {
    res.send('✅ Server is running!');
});

// ========== مسیر اصلی ==========
app.get('/', (req, res) => {
    res.send('✅ Server is running! Use POST /convert');
});


// ---------- PDF upload ----------
app.post('/api/pdf/Send', upload.single('pdf'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No PDF file uploaded' });
        }

        const buffer = await fs.promises.readFile(req.file.path);
        const parsed = await pdfParse(buffer);
        const text = parsed.text.trim();

        if (!text) {
            return res.status(422).json({ error: 'PDF has no extractable text (scanned PDF?)' });
        }

        res.json({
            success: true,
            fileName: req.file.originalname,
            storedPath: req.file.path,
            textLength: text.length,
            textPreview: text.slice(0, 500),
            fullText: text
        });
    } catch (error) {
        console.error('❌ PDF upload error:', error);
        res.status(500).json({ error: error.message });
    }
});

// ---------- TTS convert ----------
app.post('/api/convert', (req, res) => {
    try {
        const { text } = req.body;
        if (!text || text.trim() === '') {
            return res.status(400).json({ error: 'متن رو وارد کن' });
        }

        const cleaned = text.replace(/\r\n/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
        const inputFile = path.join(OUTPUT_DIR, 'input.txt');
        const outputFile = path.join(OUTPUT_DIR, 'output.mp3');
        const workerPath = path.join(__dirname, '..', 'worker', 'worker.py');

        fs.writeFileSync(inputFile, cleaned, 'utf-8');

        const command = `python "${workerPath}" "${inputFile}" "${outputFile}"`;
        console.log('⏳ Running:', command);

        exec(command, (error, stdout, stderr) => {
            if (error) {
                console.error('❌ worker error:', stderr);
                return res.status(500).json({ error: 'خطا در تبدیل: ' + stderr });
            }

            if (!fs.existsSync(outputFile)) {
                return res.status(500).json({ error: 'فایل صوتی ساخته نشد' });
            }

            res.sendFile(outputFile, (err) => {
                if (err) console.error('❌ send error:', err);
            });
        });
    } catch (error) {
        console.error('❌ convert error:', error);
        res.status(500).json({ error: error.message });
    }
});

// ---------- multer error handler ----------
app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError || err.message) {
        return res.status(400).json({ error: err.message });
    }
    next();
});

app.listen(PORT, () => {
    console.log(`🚀 Server on http://localhost:${PORT}`);
    console.log(`📁 Uploads: ${UPLOAD_DIR}`);
    console.log(`📁 Outputs: ${OUTPUT_DIR}`);});
