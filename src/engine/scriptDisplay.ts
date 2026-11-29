import type { SupportedLang } from '../types/domain';

const DEV_CONSONANTS: Record<string, string> = {
  क: 'k',
  ख: 'kh',
  ग: 'g',
  घ: 'gh',
  ङ: 'ng',
  च: 'ch',
  छ: 'chh',
  ज: 'j',
  झ: 'jh',
  ञ: 'ny',
  ट: 't',
  ठ: 'th',
  ड: 'd',
  ढ: 'dh',
  ण: 'n',
  त: 't',
  थ: 'th',
  द: 'd',
  ध: 'dh',
  न: 'n',
  प: 'p',
  फ: 'ph',
  ब: 'b',
  भ: 'bh',
  म: 'm',
  य: 'y',
  र: 'r',
  ल: 'l',
  व: 'v',
  श: 'sh',
  ष: 'sh',
  स: 's',
  ह: 'h',
  ळ: 'l',
  क़: 'q',
  ख़: 'kh',
  ग़: 'g',
  ज़: 'z',
  ड़: 'r',
  ढ़: 'rh',
  फ़: 'f',
};

const DEV_INDEP_VOWELS: Record<string, string> = {
  अ: 'a',
  आ: 'aa',
  इ: 'i',
  ई: 'ee',
  उ: 'u',
  ऊ: 'oo',
  ऋ: 'ri',
  ए: 'e',
  ऐ: 'ai',
  ओ: 'o',
  औ: 'au',
  ऑ: 'o',
};

const DEV_MATRAS: Record<string, string> = {
  'ा': 'a',
  'ि': 'i',
  'ी': 'i',
  'ु': 'u',
  'ू': 'oo',
  'ृ': 'ri',
  'े': 'e',
  'ै': 'ai',
  'ो': 'o',
  'ौ': 'au',
  'ॉ': 'o',
  'ं': 'n',
  'ँ': 'n',
  'ः': 'h',
};

const DEV_DIGITS: Record<string, string> = {
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
};

/**
 * Lightweight character-level Devanagari -> Roman transliterator for instant
 * real-time interim captions when Chrome Web Speech returns Devanagari.
 */
export function devanagariToRoman(input: string): string {
  const chars = Array.from(input);
  let out = '';

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const next = chars[i + 1];

    if (DEV_DIGITS[ch]) {
      out += DEV_DIGITS[ch];
      continue;
    }

    // Handle nukta combinations (e.g. ज + ़ -> z)
    if (next === '़' && DEV_CONSONANTS[ch + next]) {
      const base = DEV_CONSONANTS[ch + next];
      const after = chars[i + 2];
      if (after === '्') {
        out += base;
        i += 2;
      } else if (after && DEV_MATRAS[after]) {
        out += base + DEV_MATRAS[after];
        i += 2;
      } else {
        const atWordEnd = !after || /\s|[.,!?]/.test(after);
        out += atWordEnd ? base : `${base}a`;
        i += 1;
      }
      continue;
    }

    if (DEV_CONSONANTS[ch]) {
      const base = DEV_CONSONANTS[ch];
      if (next === '्') {
        out += base;
        i += 1;
      } else if (next && DEV_MATRAS[next]) {
        out += base + DEV_MATRAS[next];
        i += 1;
      } else {
        const atWordEnd = !next || /\s|[.,!?]/.test(next);
        out += atWordEnd ? base : `${base}a`;
      }
      continue;
    }

    if (DEV_INDEP_VOWELS[ch]) {
      out += DEV_INDEP_VOWELS[ch];
      continue;
    }

    if (DEV_MATRAS[ch]) {
      out += DEV_MATRAS[ch];
      continue;
    }

    if (ch === '्' || ch === '़') continue;
    out += ch;
  }

  return out.replace(/\s+/g, ' ').trim();
}

const COMMON_ROMAN_TO_DEV: Record<string, string> = {
  namaste: 'नमस्ते',
  meri: 'मेरी',
  mera: 'मेरा',
  kirana: 'किराना',
  dukan: 'दुकान',
  dukaan: 'दुकान',
  ki: 'की',
  ka: 'का',
  ke: 'के',
  ko: 'को',
  ne: 'ने',
  se: 'से',
  hai: 'है',
  he: 'है',
  hain: 'हैं',
  naam: 'नाम',
  udhar: 'उधार',
  udhaar: 'उधार',
  jama: 'जमा',
  rupaye: 'रुपये',
  rupees: 'रुपये',
  kilo: 'किलो',
  kg: 'किलो',
  litre: 'लीटर',
  chini: 'चीनी',
  cheeni: 'चीनी',
  atta: 'आटा',
  aata: 'आटा',
  chawal: 'चावल',
  dal: 'दाल',
  tel: 'तेल',
  doodh: 'दूध',
  chai: 'चाय',
  likh: 'लिख',
  likho: 'लिखो',
  do: 'दो',
  nahi: 'नहीं',
  haan: 'हाँ',
  naa: 'ना',
  kitna: 'कितना',
  baaki: 'बाकी',
  baki: 'बाकी',
  aaj: 'आज',
  hua: 'हुआ',
  hisaab: 'हिसाब',
  hisab: 'हिसाब',
  batao: 'बताओ',
  paise: 'पैसे',
  diye: 'दिए',
  liya: 'लिया',
  khata: 'खाता',
  bhej: 'भेज',
  kal: 'कल',
  pichle: 'पिछले',
  mahine: 'महीने',
  saal: 'साल',
  theek: 'ठीक',
  galat: 'गलत',
  sajal: 'सजल',
  sujal: 'सुजल',
  rahul: 'राहुल',
  vikas: 'विकास',
  ramesh: 'रमेश',
  zoya: 'ज़ोया',
  karthik: 'कार्तिक',
};

const ROMAN_SYLLABLE_CONSONANTS: Array<[string, string]> = [
  ['chh', 'छ'],
  ['kh', 'ख'],
  ['gh', 'घ'],
  ['ch', 'च'],
  ['jh', 'झ'],
  ['th', 'थ'],
  ['dh', 'ध'],
  ['ph', 'फ'],
  ['bh', 'भ'],
  ['sh', 'श'],
  ['k', 'क'],
  ['g', 'ग'],
  ['j', 'ज'],
  ['t', 'त'],
  ['d', 'द'],
  ['n', 'न'],
  ['p', 'प'],
  ['f', 'फ'],
  ['b', 'ब'],
  ['m', 'म'],
  ['y', 'य'],
  ['r', 'र'],
  ['l', 'ल'],
  ['v', 'व'],
  ['w', 'व'],
  ['s', 'स'],
  ['h', 'ह'],
  ['z', 'ज़'],
];

const ROMAN_VOWELS_INDEP: Array<[string, string]> = [
  ['aa', 'आ'],
  ['ee', 'ई'],
  ['oo', 'ऊ'],
  ['ai', 'ऐ'],
  ['au', 'औ'],
  ['a', 'अ'],
  ['i', 'इ'],
  ['u', 'उ'],
  ['e', 'ए'],
  ['o', 'ओ'],
];

const ROMAN_VOWELS_MATRA: Array<[string, string]> = [
  ['aa', 'ा'],
  ['ee', 'ी'],
  ['oo', 'ू'],
  ['ai', 'ै'],
  ['au', 'ौ'],
  ['a', ''],
  ['i', 'ि'],
  ['u', 'ु'],
  ['e', 'े'],
  ['o', 'ो'],
];

function romanWordToDevanagari(word: string): string {
  const lower = word.toLowerCase();
  if (/^\d+(\.\d+)?$/.test(lower)) return word;
  if (COMMON_ROMAN_TO_DEV[lower]) return COMMON_ROMAN_TO_DEV[lower];
  if (!/^[a-z]+$/.test(lower)) return word;

  let i = 0;
  let res = '';
  while (i < lower.length) {
    // Try consonant
    let matchedCons: [string, string] | null = null;
    for (const pair of ROMAN_SYLLABLE_CONSONANTS) {
      if (lower.startsWith(pair[0], i)) {
        matchedCons = pair;
        break;
      }
    }
    if (matchedCons) {
      res += matchedCons[1];
      i += matchedCons[0].length;
      // Check following vowel matra
      for (const v of ROMAN_VOWELS_MATRA) {
        if (lower.startsWith(v[0], i)) {
          res += v[1];
          i += v[0].length;
          break;
        }
      }
      continue;
    }

    // Try independent vowel
    let matchedVowel: [string, string] | null = null;
    for (const v of ROMAN_VOWELS_INDEP) {
      if (lower.startsWith(v[0], i)) {
        matchedVowel = v;
        break;
      }
    }
    if (matchedVowel) {
      res += matchedVowel[1];
      i += matchedVowel[0].length;
      continue;
    }

    res += lower[i];
    i += 1;
  }
  return res;
}

/**
 * Lightweight Roman/Hinglish -> Devanagari transliterator for instant real-time
 * native preview when Chrome Web Speech outputs Romanized text.
 */
export function romanToDevanagari(input: string): string {
  return input
    .split(/(\s+)/)
    .map((tok) => (/^\s+$/.test(tok) ? tok : romanWordToDevanagari(tok)))
    .join('')
    .trim();
}

export interface DualScriptDisplay {
  nativeText: string;
  romanText: string;
}

/**
 * Produces BOTH a Native-script line and an English/Roman line for any live transcript.
 * When Groq `openai/gpt-oss-20b` returns verified `nativeTranscript` + `romanTranscript`,
 * those take priority; otherwise instant local transliteration keeps interim captions bilingual.
 */
export function getDualScriptTranscript(
  transcript: string,
  lang: SupportedLang = 'hi-IN',
  override?: { nativeText?: string | null; romanText?: string | null },
): DualScriptDisplay {
  const clean = transcript.trim();
  if (!clean) return { nativeText: '', romanText: '' };

  if (override?.nativeText && override?.romanText) {
    return {
      nativeText: override.nativeText.trim(),
      romanText: override.romanText.trim(),
    };
  }

  const hasDevanagari = /[\u0900-\u097F]/.test(clean);
  const hasTamilOrBengali = /[\u0B80-\u0BFF\u0980-\u09FF]/.test(clean);

  if (hasDevanagari) {
    return {
      nativeText: override?.nativeText?.trim() || clean,
      romanText: override?.romanText?.trim() || devanagariToRoman(clean),
    };
  }

  if (hasTamilOrBengali) {
    return {
      nativeText: override?.nativeText?.trim() || clean,
      romanText: override?.romanText?.trim() || clean,
    };
  }

  // Pure Latin/Roman input
  if (lang === 'en-IN') {
    return {
      nativeText: override?.nativeText?.trim() || clean,
      romanText: override?.romanText?.trim() || clean,
    };
  }

  return {
    nativeText: override?.nativeText?.trim() || romanToDevanagari(clean),
    romanText: override?.romanText?.trim() || clean,
  };
}
