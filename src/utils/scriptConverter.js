// ULY (Uyghur Latin Yéziqi) to Arabic Script Converter and vice versa

const ulyToArabicMap = {
  'a': 'ا', 'e': 'ە', 'b': 'ب', 'p': 'پ', 't': 'ت', 'j': 'ج',
  'ch': 'چ', 'x': 'خ', 'd': 'د', 'r': 'ر', 'z': 'ز', 'zh': 'ژ',
  's': 'س', 'sh': 'ش', 'gh': 'غ', 'f': 'ف', 'q': 'ق', 'k': 'ك',
  'g': 'گ', 'ng': 'ڭ', 'l': 'ل', 'm': 'م', 'n': 'ن', 'h': 'ھ',
  'o': 'و', 'u': 'ۇ', 'ö': 'ۆ', 'ü': 'ۈ', 'w': 'ۋ', 'ë': 'ې',
  'i': 'ى', 'y': 'ي', '\'': 'ئ',
  // Capital letters
  'A': 'ا', 'E': 'ە', 'B': 'ب', 'P': 'پ', 'T': 'ت', 'J': 'ج',
  'X': 'خ', 'D': 'د', 'R': 'ر', 'Z': 'ز', 'S': 'س', 'F': 'ف',
  'Q': 'ق', 'K': 'ك', 'G': 'گ', 'L': 'ل', 'M': 'م', 'N': 'ن',
  'H': 'ھ', 'O': 'و', 'U': 'ۇ', 'W': 'ۋ', 'I': 'ى', 'Y': 'ي',
};

const arabicToUlyMap = {
  'ا': 'a', 'ە': 'e', 'ب': 'b', 'پ': 'p', 'ت': 't', 'ج': 'j',
  'چ': 'ch', 'خ': 'x', 'د': 'd', 'ر': 'r', 'ز': 'z', 'ژ': 'zh',
  'س': 's', 'ش': 'sh', 'غ': 'gh', 'ف': 'f', 'ق': 'q', 'ك': 'k',
  'گ': 'g', 'ڭ': 'ng', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ھ': 'h',
  'و': 'o', 'ۇ': 'u', 'ۆ': 'ö', 'ۈ': 'ü', 'ۋ': 'w', 'ې': 'ë',
  'ى': 'i', 'ي': 'y', 'ئ': '\'',
  // Common variations
  'ه': 'h', 'ک': 'k', 'ی': 'i',
};

export function ulyToArabic(text) {
  let result = '';
  let i = 0;

  while (i < text.length) {
    // Check for two-character combinations first
    if (i < text.length - 1) {
      const twoChar = text.substring(i, i + 2).toLowerCase();
      if (['ch', 'zh', 'sh', 'gh', 'ng'].includes(twoChar)) {
        result += ulyToArabicMap[twoChar] || twoChar;
        i += 2;
        continue;
      }
    }

    // Single character
    const char = text[i];
    result += ulyToArabicMap[char] || ulyToArabicMap[char.toLowerCase()] || char;
    i++;
  }

  return result;
}

export function arabicToUly(text) {
  let result = '';

  for (const char of text) {
    result += arabicToUlyMap[char] || char;
  }

  return result;
}

export function detectScript(text) {
  const arabicPattern = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;
  const latinPattern = /[a-zA-Z]/;

  const arabicCount = (text.match(arabicPattern) || []).length;
  const latinCount = (text.match(latinPattern) || []).length;

  if (arabicCount > latinCount) return 'arabic';
  if (latinCount > arabicCount) return 'latin';
  return 'unknown';
}
