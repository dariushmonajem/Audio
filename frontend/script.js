const API_BASE = 'http://localhost:5000/api';
const MAX_TEXT_LENGTH = 200000; // must match the server
const PAGE_MARK_RE = /^══ صفحه (\d+) ══$/m;

const $ = (id) => document.getElementById(id);

const textInput = $('textInput');
const langSelect = $('langSelect');
const fromPage = $('fromPage');
const toPage = $('toPage');
const charCount = $('charCount');
const convertBtn = $('convertBtn');
const clearBtn = $('clearBtn');
const statusDiv = $('status');
const audioContainer = $('audioContainer');
const audioPlayer = $('audioPlayer');
const downloadLink = $('downloadLink');
const fileInput = $('fileInput');
const uploadBtn = $('uploadBtn');
const uploadStatus = $('uploadStatus');

let currentAudioUrl = null;

// ==========================================
// Helpers
// ==========================================
function setStatus(el, message, type) {
    el.textContent = message;
    el.className = 'status';
    if (type) el.classList.add(type);
}

async function readJsonSafe(response) {
    try { return await response.json(); } catch { return {}; }
}

function applyDirection() {
    textInput.dir = ['fa', 'mix'].includes(langSelect.value) ? 'rtl' : 'ltr';
}

// The text that is actually converted: page markers removed, page range applied
function textToConvert() {
    const parts = textInput.value.split(new RegExp(PAGE_MARK_RE.source, 'm'));
    // parts = [beforeFirstMarker, page1, text1, page2, text2, ...]
    const from = parseInt(fromPage.value, 10) || 1;
    const to = parseInt(toPage.value, 10) || Infinity;

    const out = [parts[0]];
    for (let i = 1; i < parts.length; i += 2) {
        const pageNumber = parseInt(parts[i], 10);
        if (pageNumber >= from && pageNumber <= to) out.push(parts[i + 1]);
    }
    return out.join('\n').trim();
}

function updateCharCount() {
    const n = textToConvert().length;
    charCount.textContent = `${n.toLocaleString('fa-IR')} کاراکتر برای تبدیل`;
    charCount.style.color = n > MAX_TEXT_LENGTH ? 'var(--err)' : '';
}

function buildPagedText(pages) {
    return pages.map((p) => `══ صفحه ${p.page} ══\n${p.text}`).join('\n\n');
}

function detectLang(text) {
    const persian = (text.match(/[\u0600-\u06FF]/g) || []).length;
    const latin = (text.match(/[A-Za-z]/g) || []).length;
    return persian >= latin ? 'fa' : 'en';
}

// ==========================================
// 📤 PDF upload
// ==========================================
async function uploadPdf() {
    const file = fileInput.files[0];
    if (!file) {
        setStatus(uploadStatus, '❌ لطفاً یک فایل انتخاب کنید', 'error');
        return;
    }
    if (file.size > 20 * 1024 * 1024) {
        setStatus(uploadStatus, '❌ حجم فایل بیشتر از ۲۰ مگابایت است', 'error');
        return;
    }

    uploadBtn.disabled = true;
    setStatus(uploadStatus, '⏳ در حال خواندن فایل...', 'loading');

    const formData = new FormData();
    formData.append('pdf', file);

    try {
        const response = await fetch(`${API_BASE}/pdf/Send`, { method: 'POST', body: formData });
        const result = await readJsonSafe(response);

        if (!response.ok) throw new Error(result.error || 'خطا در خواندن فایل');

        textInput.value = buildPagedText(result.pages);
        langSelect.value = detectLang(textInput.value);
        applyDirection();

        fromPage.value = '';
        toPage.value = '';
        toPage.max = result.totalPages;
        toPage.placeholder = result.totalPages;
        textInput.scrollTop = 0;
        updateCharCount();

        setStatus(
            uploadStatus,
            `✅ «${result.fileName}» خوانده شد: ${result.totalPages.toLocaleString('fa-IR')} صفحه، ` +
            `${result.textLength.toLocaleString('fa-IR')} کاراکتر. ` +
            'برای تبدیل بخشی از کتاب، بازهٔ صفحه را پایین‌تر وارد کنید.',
            'success'
        );
    } catch (error) {
        console.error(error);
        setStatus(uploadStatus, '❌ ' + error.message, 'error');
    } finally {
        uploadBtn.disabled = false;
    }
}

// ==========================================
// 📡 Text to speech
// ==========================================
async function convertTextToSpeech() {
    const text = textToConvert();

    if (!text) {
        setStatus(statusDiv, 'متنی برای تبدیل نیست (متن یا بازهٔ صفحه را بررسی کنید).', 'error');
        return;
    }
    if (text.length > MAX_TEXT_LENGTH) {
        setStatus(statusDiv, `متن بیشتر از ${MAX_TEXT_LENGTH.toLocaleString('fa-IR')} کاراکتر است؛ بازهٔ صفحه را کوچک‌تر کنید.`, 'error');
        return;
    }

    convertBtn.disabled = true;
    convertBtn.textContent = '⏳ در حال تبدیل...';
    setStatus(statusDiv, 'در حال پردازش؛ برای متن بلند ممکن است چند دقیقه طول بکشد...', 'loading');

    try {
        const response = await fetch(`${API_BASE}/convert`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text, lang: langSelect.value })
        });

        if (!response.ok) {
            const errorData = await readJsonSafe(response);
            throw new Error(errorData.error || 'خطا در تبدیل');
        }

        const blob = await response.blob();
        if (currentAudioUrl) URL.revokeObjectURL(currentAudioUrl);
        currentAudioUrl = URL.createObjectURL(blob);

        audioPlayer.src = currentAudioUrl;
        audioPlayer.load();
        downloadLink.href = currentAudioUrl;
        audioContainer.style.display = 'block';

        setStatus(statusDiv, '✅ تبدیل با موفقیت انجام شد!', 'success');
    } catch (error) {
        console.error('❌ خطا:', error);
        const message = error instanceof TypeError
            ? 'اتصال به سرور برقرار نشد. مطمئن شوید سرور روشن است.'
            : error.message;
        setStatus(statusDiv, '❌ ' + message, 'error');
    } finally {
        convertBtn.disabled = false;
        convertBtn.textContent = '🔊 تبدیل به صدا';
    }
}

// ==========================================
// 🧹 Clear
// ==========================================
function clearForm() {
    textInput.value = '';
    fromPage.value = '';
    toPage.value = '';
    fileInput.value = '';
    audioContainer.style.display = 'none';
    audioPlayer.removeAttribute('src');
    audioPlayer.load();
    downloadLink.removeAttribute('href');
    if (currentAudioUrl) {
        URL.revokeObjectURL(currentAudioUrl);
        currentAudioUrl = null;
    }
    setStatus(statusDiv, '', '');
    setStatus(uploadStatus, '', '');
    updateCharCount();
}

// ==========================================
// 🎯 Events
// ==========================================
uploadBtn.addEventListener('click', uploadPdf);
convertBtn.addEventListener('click', convertTextToSpeech);
clearBtn.addEventListener('click', clearForm);
langSelect.addEventListener('change', applyDirection);
[textInput, fromPage, toPage].forEach((el) => el.addEventListener('input', updateCharCount));

textInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        convertTextToSpeech();
    }
});

applyDirection();
updateCharCount();
