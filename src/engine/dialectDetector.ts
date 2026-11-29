import type { SupportedLang } from '../types/domain';

export interface DialectDetectionResult {
  language: string;
  languageCode: SupportedLang;
  dialect: string;
  script: 'Devanagari' | 'Tamil' | 'Bengali' | 'Latin / Hinglish' | 'Mixed';
  confidence: number; // 0 to 1
  matchedCues: string[];
}

interface DialectRule {
  dialect: string;
  language: string;
  languageCode: SupportedLang;
  patterns: RegExp[];
}

const ROMAN_DIALECT_RULES: DialectRule[] = [
  {
    dialect: 'Bhojpuri / Purvanchali',
    language: 'Hindi (Bhojpuri)',
    languageCode: 'hi-IN',
    patterns: [
      /\b(hamra|hamar|raua|raura|ketna|baate|bate|ho\s+gail|likh\s+da|de\s+deb|leba|kahe|baki\s+ba)\b/i,
      /(बाटे|हमरा|रउआ|केतना|बाकी\s+बा|लिख\s+द)/,
    ],
  },
  {
    dialect: 'Marathi / Bambaiya',
    language: 'Marathi',
    languageCode: 'mr-IN',
    patterns: [
      /\b(aahe|ahe|kiti|kitti|bhau|dada|mazha|maza|tumcha|ghetle|dile|lihun|udhari|baki\s+ahe)\b/i,
      /(आहे|किती|माझं|तुमचं|घेतलं|दिलं|भाऊ|लिहून|बाकी\s+आहे)/,
    ],
  },
  {
    dialect: 'Tanglish / Tamil-accented',
    language: 'Tamil',
    languageCode: 'ta-IN',
    patterns: [
      /\b(evlo|evvalavu|enna|anna|akka|kudunga|pottukonga|kanakku|irukku|baakki|panam|kadan)\b/i,
      /(वणक्कम|एवलो|इरुक्कु|कनक्कु|कुडुंगा|कडै|नंद्री)/,
    ],
  },
  {
    dialect: 'Banglish / Bengali-accented',
    language: 'Bengali',
    languageCode: 'bn-IN',
    patterns: [
      /\b(koto|taka|baki\s+ache|ache|likhe\s+din|dilam|nilam|amar|hishab|dokan|ami|tomar|tomake|bhalobashi)\b/i,
      /(आमी|आमि|आमार|तोमार|तोमाके|भालोबाशी|भालोबासी|भालो|टाका|कोतो|आछे|दोकान|बोलछेन|कोरुन)/,
    ],
  },
];

const HINGLISH_MARKERS =
  /\b(meri|mera|kirana|dukan|dukaan|ke\s+naam|ka\s+kitna|kitna|baaki|baki|udhar|udhaar|jama|rupaye|likh\s+do|likho|nahi|haan|theek\s+hai|pichli\s+baar|aaj|kilo|chini|cheeni|atta|chawal|dunga|tarikh|bhej\s+do|hisaab|namaste)\b/gi;

const ENGLISH_MARKERS =
  /\b(how\s+much|pending|balance|credit|paid|payment|please|record|add|sugar|flour|rice|oil|milk|rupees|today|last\s+time|send\s+reminder|yes|no|cancel|confirm)\b/gi;

function detectScript(text: string): DialectDetectionResult['script'] {
  const hasDevanagari = /[\u0900-\u097F]/.test(text);
  const hasTamil = /[\u0B80-\u0BFF]/.test(text);
  const hasBengali = /[\u0980-\u09FF]/.test(text);
  const hasLatin = /[a-zA-Z]/.test(text);

  const scriptCount = [hasDevanagari, hasTamil, hasBengali, hasLatin].filter(Boolean).length;
  if (scriptCount > 1) return 'Mixed';
  if (hasTamil) return 'Tamil';
  if (hasBengali) return 'Bengali';
  if (hasDevanagari) return 'Devanagari';
  return 'Latin / Hinglish';
}

/**
 * Fast real-time Indian language & regional dialect detector.
 * Runs synchronously on both interim and final Chrome Web Speech transcripts.
 */
export function detectLanguageAndDialect(
  transcript: string,
  activeLocale: SupportedLang = 'hi-IN',
): DialectDetectionResult {
  const clean = transcript.trim();
  if (!clean) {
    return {
      language: 'Listening…',
      languageCode: activeLocale,
      dialect: 'Detecting dialect…',
      script: 'Latin / Hinglish',
      confidence: 0,
      matchedCues: [],
    };
  }

  const script = detectScript(clean);

  // 1. Native Tamil / Bengali Unicode script detection
  if (/[\u0B80-\u0BFF]/.test(clean)) {
    return {
      language: 'Tamil',
      languageCode: 'ta-IN',
      dialect: /[a-zA-Z]/.test(clean) ? 'Tamil + English (Tanglish)' : 'Standard Tamil',
      script,
      confidence: 0.96,
      matchedCues: ['Tamil Unicode script'],
    };
  }

  if (/[\u0980-\u09FF]/.test(clean)) {
    return {
      language: 'Bengali',
      languageCode: 'bn-IN',
      dialect: /[a-zA-Z]/.test(clean) ? 'Bengali + English (Banglish)' : 'Standard Bengali',
      script,
      confidence: 0.96,
      matchedCues: ['Bengali Unicode script'],
    };
  }

  // 2. Score all regional dialect lexicons (Bhojpuri, Marathi, Tanglish, Banglish) and pick the strongest match
  let bestRule: DialectRule | null = null;
  let bestCues: string[] = [];

  for (const rule of ROMAN_DIALECT_RULES) {
    const cues: string[] = [];
    for (const pat of rule.patterns) {
      const globalPat = new RegExp(pat.source, pat.flags.includes('g') ? pat.flags : `${pat.flags}g`);
      const matches = clean.match(globalPat);
      if (matches) cues.push(...matches);
    }
    const uniqueCues = [...new Set(cues.map((c) => c.toLowerCase()))];
    if (uniqueCues.length > bestCues.length) {
      bestCues = uniqueCues;
      bestRule = rule;
    }
  }

  if (bestRule && bestCues.length > 0) {
    return {
      language: bestRule.language,
      languageCode: bestRule.languageCode,
      dialect: bestRule.dialect,
      script,
      confidence: Math.min(0.96, 0.78 + bestCues.length * 0.06),
      matchedCues: bestCues.slice(0, 4),
    };
  }

  // 3. Devanagari Hindi (or Hindi-English mixed)
  if (/[\u0900-\u097F]/.test(clean)) {
    const hasEng = /[a-zA-Z]{2,}/.test(clean);
    return {
      language: 'Hindi',
      languageCode: 'hi-IN',
      dialect: hasEng ? 'Devanagari Hinglish' : 'Standard Hindi (Khari Boli)',
      script,
      confidence: 0.94,
      matchedCues: ['Devanagari script'],
    };
  }

  // 4. Latin script: distinguish Hinglish vs Indian English
  const hinglishMatches = clean.match(HINGLISH_MARKERS) ?? [];
  const englishMatches = clean.match(ENGLISH_MARKERS) ?? [];

  if (hinglishMatches.length > 0 && englishMatches.length > 0) {
    return {
      language: 'Hinglish',
      languageCode: 'hi-IN',
      dialect: 'North Indian Hinglish (Code-Mixed)',
      script,
      confidence: 0.9,
      matchedCues: [...new Set([...hinglishMatches.slice(0, 2), ...englishMatches.slice(0, 2)])],
    };
  }

  if (hinglishMatches.length > 0) {
    return {
      language: 'Hindi (Romanized)',
      languageCode: 'hi-IN',
      dialect: 'Hinglish / Kirana Colloquial',
      script,
      confidence: Math.min(0.95, 0.8 + hinglishMatches.length * 0.05),
      matchedCues: [...new Set(hinglishMatches.slice(0, 3))],
    };
  }

  if (englishMatches.length > 0) {
    return {
      language: 'English (India)',
      languageCode: 'en-IN',
      dialect: 'Indian English',
      script,
      confidence: Math.min(0.92, 0.78 + englishMatches.length * 0.05),
      matchedCues: [...new Set(englishMatches.slice(0, 3))],
    };
  }

  // 5. Fallback to active locale hint
  const fallbackMap: Record<SupportedLang, { language: string; dialect: string }> = {
    'hi-IN': { language: 'Hindi / Hinglish', dialect: 'Colloquial Hinglish' },
    'en-IN': { language: 'English (India)', dialect: 'Indian English' },
    'mr-IN': { language: 'Marathi', dialect: 'Colloquial Marathi' },
    'ta-IN': { language: 'Tamil', dialect: 'Colloquial Tamil' },
    'bn-IN': { language: 'Bengali', dialect: 'Colloquial Bengali' },
  };
  const fb = fallbackMap[activeLocale];
  return {
    language: fb.language,
    languageCode: activeLocale,
    dialect: fb.dialect,
    script,
    confidence: 0.65,
    matchedCues: ['Active locale hint'],
  };
}
