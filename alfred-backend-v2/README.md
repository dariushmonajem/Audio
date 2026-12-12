# ALFRED — Backend v2

دستیار مالی شخصی فارسی: ثبت هزینه با متن، صدا و عکس فاکتور، تقویم جلالی، گزارش‌ها و چت.

## ساختار

```
main-server/   API اصلی (Express + SQLite): تراکنش، بدهی/قسط، تقویم، گزارش، چت
agent-core/    مغز دستیار: تشخیص قصد از جملهٔ فارسی، مبلغ، تاریخ جلالی، دسته‌بندی، پاسخ
tts/           سرویس متن‌به‌صدا (از ریپوی Audio): server.js + worker پایتون
stt/           سرویس صدا‌به‌متن (faster-whisper)
tools/         ابزارها: خواندن فاکتور (OCR)
shared/        پل Node↔Python (ورکر دائمی)
docs/          معماری و مستند API
test/          ۱۹ تست خودکار
```

## اجرا

```bash
npm install
cp .env.example .env        # مقدارها را تنظیم کن
npm test                    # باید ۱۹ تست سبز شود

npm start                   # main-server روی :4000  (برای شروع همین کافی است)

# اختیاری — هرکدام در یک ترمینال:
pip install -r tts/requirements.txt && npm run start:tts
pip install -r stt/requirements.txt && npm run start:stt
```

main-server بدون tts/stt هم کار می‌کند؛ endpointهای مربوط `503` برمی‌گردانند.

## قانون مهم: هیچ چیز بدون تأیید کاربر ثبت نمی‌شود
`/api/chat`، `/api/voice` و `/api/receipts` فقط **پیش‌نویس** (`draft`) برمی‌گردانند.
بعد از «بله، ثبت کن» فرانت همان draft را به `POST /api/transactions` می‌فرستد.

جزئیات: `docs/ARCHITECTURE.md` و `docs/API.md`.
