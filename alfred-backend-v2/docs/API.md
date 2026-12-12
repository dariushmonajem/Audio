# API

همه چیز زیر `/api` است و اگر `ALFRED_API_KEY` تنظیم باشد، هدر `x-api-key` لازم است. مبلغ‌ها عدد صحیح **تومان**. تاریخ ورودی: `2026-12-12` یا `1405/09/21`.

| متد و مسیر | کار |
|---|---|
| `GET /health` | وضعیت (بدون کلید) |
| `POST /chat` `{text}` | پاسخ دستیار: `{intent, reply, draft? | report? | obligations?}` |
| `POST /voice` (multipart: `audio`) | همان `/chat` + `transcript` |
| `POST /receipts` (multipart: `image`) | `{draft, ocrText, reply}`؛ اگر مبلغ پیدا نشود `422` |
| `POST /tts` `{text, lang}` | فایل صوتی پاسخ دستیار |
| `POST /transactions` | ثبت تراکنش `{type, amount, category, date, note?, payment_method?, source?}` |
| `GET /transactions?from&to&limit` | فهرست |
| `DELETE /transactions/:id` | حذف |
| `POST /obligations` `{title, amount, due_date, kind?}` | ثبت قسط/بدهی (`loan|credit|bill|other`) |
| `GET /obligations?status=pending` | فهرست |
| `POST /obligations/:id/pay` | پرداخت + ثبت هزینه (`409` اگر قبلاً پرداخت شده) |
| `GET /calendar?year=1405&month=9` | روزهای ماه با شمارش رویداد و `overdue` |
| `GET /calendar/day?date=` | رویدادهای یک روز (`pending|overdue|done`) |
| `GET /reports?period=month|quarter|year&year&month` | جمع، سهم دسته‌ها (جمع ۱۰۰٪)، نمودار ستونی، مقایسه با دورهٔ قبل |
| `GET /meta` | دسته‌بندی‌ها |

دسته‌ها: `daily` خرید روزانه، `services` خدمات، `transport` حمل و نقل، `other` سایر، `income` درآمد.
خطاها: `{error}` با کد 400 / 401 / 404 / 409 / 413 / 422 / 503 (سرویس تنظیم‌نشده) / 502 (سرویس پایین).
