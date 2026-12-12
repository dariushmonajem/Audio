// Fixed category keys (stored in DB) -> Persian labels (shown to the user)
const CATEGORIES = {
  daily: 'خرید روزانه',
  services: 'خدمات',
  transport: 'حمل و نقل',
  other: 'سایر',
  income: 'درآمد'
};
const EXPENSE_KEYS = ['daily', 'services', 'transport', 'other'];

// Order matters: first match wins.
const RULES = [
  ['transport', ['تاکسی', 'اسنپ', 'تپسی', 'بنزین', 'مترو', 'اتوبوس', 'کرایه', 'عوارض', 'پارکینگ', 'بلیط']],
  ['services', ['قبض', 'اینترنت', 'شارژ', 'اجاره', 'آرایشگاه', 'تعمیر', 'بیمه', 'قسط', 'مالیات', 'دکتر', 'دارو', 'اشتراک']],
  ['daily', ['خرید', 'نون', 'نان', 'میوه', 'سبزی', 'سوپرمارکت', 'سوپر', 'غذا', 'رستوران', 'ناهار', 'شام', 'صبحانه', 'کافه', 'قهوه', 'لبنیات', 'گوشت', 'مرغ']]
];

function guessCategory(normalizedText) {
  for (const [key, words] of RULES) {
    if (words.some((w) => normalizedText.includes(w))) return key;
  }
  return 'other';
}

module.exports = { CATEGORIES, EXPENSE_KEYS, guessCategory };
