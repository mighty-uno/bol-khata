/**
 * Slang / colloquial-word lexicon.
 *
 * Shopkeepers rarely say the "textbook" keyword (jama, udhar, baaki). They say
 * "Sajal ne 1000 लौटाए", "khate mein chadha do", "parat dile", "ferot dilo",
 * "thiruppi koduthaan", "paid back"… This module rewrites those slang phrases
 * into the canonical Hinglish tokens that the rule-based pipeline understands,
 * BEFORE retraction parsing and intent detection run.
 *
 * Two layers:
 *  1. BUILT_IN_SLANG — curated per language (Hindi, Hinglish, Bhojpuri, Marathi,
 *     Tamil/Tanglish, Bengali/Banglish, Indian English).
 *  2. Custom slang — added by the shopkeeper from the "Slang Dictionary" panel,
 *     persisted offline in localStorage. Custom entries win over built-ins.
 *
 * Fully offline and deterministic. Matching is whole-word (Unicode-aware, so it
 * works for Devanagari, Tamil and Bengali scripts too) and longest-phrase-first,
 * in a single pass so a replacement is never re-matched.
 */

export type SlangMeaning = 'JAMA' | 'UDHAR' | 'BALANCE' | 'CUSTOM';

export type SlangLangTag =
  | 'hindi'
  | 'hinglish'
  | 'bhojpuri'
  | 'marathi'
  | 'tamil'
  | 'bengali'
  | 'english';

export interface SlangEntry {
  /** What the shopkeeper actually says, e.g. "लौटाए", "lautaye", "parat dile" */
  phrase: string;
  /** Canonical text it is rewritten to, e.g. "diye" */
  canonical: string;
  meaning: SlangMeaning;
  lang: SlangLangTag;
  source: 'builtin' | 'custom';
  addedAt?: string;
}

export interface SlangReplacement {
  phrase: string;
  canonical: string;
  meaning: SlangMeaning;
  lang: SlangLangTag;
  source: 'builtin' | 'custom';
}

export interface SlangCanonicalizeResult {
  original: string;
  text: string;
  replacements: SlangReplacement[];
}

/** Default canonical rewrite for each meaning (used when adding custom slang). */
export const CANONICAL_FOR_MEANING: Record<Exclude<SlangMeaning, 'CUSTOM'>, string> = {
  JAMA: 'diye',
  UDHAR: 'udhar likho',
  BALANCE: 'kitna baaki hai',
};

export const SLANG_MEANING_LABELS: Record<SlangMeaning, string> = {
  JAMA: 'Payment received (Jama)',
  UDHAR: 'Credit given (Udhar)',
  BALANCE: 'Balance question (Baaki)',
  CUSTOM: 'Custom replacement',
};

export const SLANG_LANG_LABELS: Record<SlangLangTag, string> = {
  hindi: 'Hindi',
  hinglish: 'Hinglish',
  bhojpuri: 'Bhojpuri',
  marathi: 'Marathi',
  tamil: 'Tamil',
  bengali: 'Bengali',
  english: 'Indian English',
};

type Seed = [phrase: string, meaning: Exclude<SlangMeaning, 'CUSTOM'>, lang: SlangLangTag, canonical?: string];

/**
 * Notes on what is deliberately NOT here:
 *  - Bare generic "gave" verbs (Marathi "dile", Bengali "dilo", Bhojpuri "dihlas",
 *    Tamil "koduthaan") — direction is ambiguous ("Sajal la dile" = gave TO Sajal).
 *    Only explicit return/repay forms are mapped.
 *  - Retraction markers (nahi, matlab, sorry…) and confirm/reject words are protected.
 */
const SEEDS: Seed[] = [
  // ───────── JAMA (payment received) ─────────
  // Hindi (Devanagari)
  ['लौटाए', 'JAMA', 'hindi'],
  ['लौटाये', 'JAMA', 'hindi'],
  ['लौटाया', 'JAMA', 'hindi'],
  ['लौटाई', 'JAMA', 'hindi'],
  ['लौटा दिए', 'JAMA', 'hindi'],
  ['लौटा दिये', 'JAMA', 'hindi'],
  ['लौटा दिया', 'JAMA', 'hindi'],
  ['लौटा दी', 'JAMA', 'hindi'],
  ['लौटा गया', 'JAMA', 'hindi'],
  ['वापस किए', 'JAMA', 'hindi'],
  ['वापस किये', 'JAMA', 'hindi'],
  ['वापस किया', 'JAMA', 'hindi'],
  ['वापस दिए', 'JAMA', 'hindi'],
  ['चुकाए', 'JAMA', 'hindi'],
  ['चुकाये', 'JAMA', 'hindi'],
  ['चुकाया', 'JAMA', 'hindi'],
  ['चुका दिए', 'JAMA', 'hindi'],
  ['चुका दिया', 'JAMA', 'hindi'],
  ['भर दिए', 'JAMA', 'hindi'],
  ['भर दिया', 'JAMA', 'hindi'],
  ['अदा किए', 'JAMA', 'hindi'],
  ['अदा किया', 'JAMA', 'hindi'],
  ['थमाए', 'JAMA', 'hindi'],
  ['पकड़ाए', 'JAMA', 'hindi'],
  ['दे गया', 'JAMA', 'hindi'],
  ['दे गए', 'JAMA', 'hindi'],
  ['दे गई', 'JAMA', 'hindi'],
  ['दे गयी', 'JAMA', 'hindi'],
  ['जमा कराए', 'JAMA', 'hindi'],
  ['जमा करवाए', 'JAMA', 'hindi'],
  ['निपटा दिया', 'JAMA', 'hindi'],
  ['क्लियर किया', 'JAMA', 'hindi'],
  ['क्लियर कर दिया', 'JAMA', 'hindi'],
  // Hinglish (Latin)
  ['lautaye', 'JAMA', 'hinglish'],
  ['lautaaye', 'JAMA', 'hinglish'],
  ['lautae', 'JAMA', 'hinglish'],
  ['lautaya', 'JAMA', 'hinglish'],
  ['lautai', 'JAMA', 'hinglish'],
  ['lotaye', 'JAMA', 'hinglish'],
  ['lotaya', 'JAMA', 'hinglish'],
  ['lauta diye', 'JAMA', 'hinglish'],
  ['lauta diya', 'JAMA', 'hinglish'],
  ['lauta di', 'JAMA', 'hinglish'],
  ['lota diye', 'JAMA', 'hinglish'],
  ['lota diya', 'JAMA', 'hinglish'],
  ['wapas kiye', 'JAMA', 'hinglish'],
  ['wapas kiya', 'JAMA', 'hinglish'],
  ['vapas kiye', 'JAMA', 'hinglish'],
  ['vapas kiya', 'JAMA', 'hinglish'],
  ['chukaye', 'JAMA', 'hinglish'],
  ['chukaya', 'JAMA', 'hinglish'],
  ['chuka diye', 'JAMA', 'hinglish'],
  ['chuka diya', 'JAMA', 'hinglish'],
  ['bhar diye', 'JAMA', 'hinglish'],
  ['bhar diya', 'JAMA', 'hinglish'],
  ['ada kiye', 'JAMA', 'hinglish'],
  ['ada kiya', 'JAMA', 'hinglish'],
  ['thamaye', 'JAMA', 'hinglish'],
  ['pakdaye', 'JAMA', 'hinglish'],
  ['de gaya', 'JAMA', 'hinglish'],
  ['de gaye', 'JAMA', 'hinglish'],
  ['de gayi', 'JAMA', 'hinglish'],
  ['de gai', 'JAMA', 'hinglish'],
  ['jama karaye', 'JAMA', 'hinglish'],
  ['jama karwaye', 'JAMA', 'hinglish'],
  ['nipta diya', 'JAMA', 'hinglish'],
  ['clear kiya', 'JAMA', 'hinglish'],
  ['clear kar diya', 'JAMA', 'hinglish'],
  ['settle kiya', 'JAMA', 'hinglish'],
  ['settle kar diya', 'JAMA', 'hinglish'],
  // Bhojpuri
  ['lauta dihlas', 'JAMA', 'bhojpuri'],
  ['lauta dihle', 'JAMA', 'bhojpuri'],
  ['lauta dihlan', 'JAMA', 'bhojpuri'],
  ['chuka dihlas', 'JAMA', 'bhojpuri'],
  ['chuka dihle', 'JAMA', 'bhojpuri'],
  ['bhar dihlas', 'JAMA', 'bhojpuri'],
  ['de gail', 'JAMA', 'bhojpuri'],
  ['de gailan', 'JAMA', 'bhojpuri'],
  ['de gaile', 'JAMA', 'bhojpuri'],
  ['लौटा दिहलस', 'JAMA', 'bhojpuri'],
  ['दे गइल', 'JAMA', 'bhojpuri'],
  ['दे गइलन', 'JAMA', 'bhojpuri'],
  // Marathi
  ['parat dile', 'JAMA', 'marathi'],
  ['parat kele', 'JAMA', 'marathi'],
  ['parat dila', 'JAMA', 'marathi'],
  ['chukavle', 'JAMA', 'marathi'],
  ['chukte kele', 'JAMA', 'marathi'],
  ['bharle', 'JAMA', 'marathi'],
  ['jama kele', 'JAMA', 'marathi'],
  ['देऊन गेला', 'JAMA', 'marathi'],
  ['परत दिले', 'JAMA', 'marathi'],
  ['परत केले', 'JAMA', 'marathi'],
  ['चुकवले', 'JAMA', 'marathi'],
  ['भरले', 'JAMA', 'marathi'],
  ['जमा केले', 'JAMA', 'marathi'],
  ['deun gela', 'JAMA', 'marathi'],
  // Tamil / Tanglish
  ['thiruppi koduthaan', 'JAMA', 'tamil'],
  ['thirupi koduthaan', 'JAMA', 'tamil'],
  ['thiruppi kuduthaan', 'JAMA', 'tamil'],
  ['thiruppi koduthanga', 'JAMA', 'tamil'],
  ['thiruppi kuduthanga', 'JAMA', 'tamil'],
  ['thiruppi kuduthutaan', 'JAMA', 'tamil'],
  ['kattinaan', 'JAMA', 'tamil'],
  ['kattitaan', 'JAMA', 'tamil'],
  ['kattinanga', 'JAMA', 'tamil'],
  ['kadan adaichan', 'JAMA', 'tamil'],
  ['திருப்பி கொடுத்தான்', 'JAMA', 'tamil'],
  ['திருப்பி கொடுத்தாங்க', 'JAMA', 'tamil'],
  ['கட்டினான்', 'JAMA', 'tamil'],
  ['கட்டினாங்க', 'JAMA', 'tamil'],
  // Bengali / Banglish
  ['ferot dilo', 'JAMA', 'bengali'],
  ['pherot dilo', 'JAMA', 'bengali'],
  ['ferot diyeche', 'JAMA', 'bengali'],
  ['pherot diyeche', 'JAMA', 'bengali'],
  ['shodh korlo', 'JAMA', 'bengali'],
  ['shodh koreche', 'JAMA', 'bengali'],
  ['shodhlo', 'JAMA', 'bengali'],
  ['jama dilo', 'JAMA', 'bengali'],
  ['ফেরত দিল', 'JAMA', 'bengali'],
  ['ফেরত দিয়েছে', 'JAMA', 'bengali'],
  ['শোধ করল', 'JAMA', 'bengali'],
  ['শোধ করেছে', 'JAMA', 'bengali'],
  ['জমা দিল', 'JAMA', 'bengali'],
  // Indian English
  ['returned', 'JAMA', 'english'],
  ['gave back', 'JAMA', 'english'],
  ['paid back', 'JAMA', 'english'],
  ['repaid', 'JAMA', 'english'],
  ['paid off', 'JAMA', 'english'],
  ['cleared his dues', 'JAMA', 'english'],
  ['cleared her dues', 'JAMA', 'english'],
  ['settled up', 'JAMA', 'english'],
  ['deposited', 'JAMA', 'english'],

  // ───────── UDHAR (credit given) ─────────
  // Hindi (Devanagari)
  ['उधारी', 'UDHAR', 'hindi', 'udhar'],
  ['खाते में चढ़ा दो', 'UDHAR', 'hindi'],
  ['खाते में चढ़ाओ', 'UDHAR', 'hindi'],
  ['खाते में डाल दो', 'UDHAR', 'hindi'],
  ['खाते में लिख दो', 'UDHAR', 'hindi'],
  ['चढ़ा दो', 'UDHAR', 'hindi'],
  ['चढ़ा देना', 'UDHAR', 'hindi'],
  ['बाकी में डाल दो', 'UDHAR', 'hindi'],
  ['उधार पे दिया', 'UDHAR', 'hindi'],
  ['उधार में दिया', 'UDHAR', 'hindi'],
  ['लिख लो', 'UDHAR', 'hindi'],
  // Hinglish (Latin)
  ['udhari', 'UDHAR', 'hinglish', 'udhar'],
  ['udhaari', 'UDHAR', 'hinglish', 'udhar'],
  ['khate mein chadha do', 'UDHAR', 'hinglish'],
  ['khate me chadha do', 'UDHAR', 'hinglish'],
  ['khate mein daal do', 'UDHAR', 'hinglish'],
  ['khate me daal do', 'UDHAR', 'hinglish'],
  ['khate me dalo', 'UDHAR', 'hinglish'],
  ['chadha do', 'UDHAR', 'hinglish'],
  ['chadha dena', 'UDHAR', 'hinglish'],
  ['chadhao', 'UDHAR', 'hinglish'],
  ['charha do', 'UDHAR', 'hinglish'],
  ['baaki mein daal do', 'UDHAR', 'hinglish'],
  ['baki me daal do', 'UDHAR', 'hinglish'],
  ['udhar pe diya', 'UDHAR', 'hinglish'],
  ['udhaar pe diya', 'UDHAR', 'hinglish'],
  ['udhar me diya', 'UDHAR', 'hinglish'],
  ['udhar mein diya', 'UDHAR', 'hinglish'],
  ['credit pe', 'UDHAR', 'hinglish', 'udhar'],
  ['credit par', 'UDHAR', 'hinglish', 'udhar'],
  ['likh lo', 'UDHAR', 'hinglish'],
  ['note kar lo', 'UDHAR', 'hinglish'],
  // Bhojpuri
  ['likh da', 'UDHAR', 'bhojpuri'],
  ['likh di', 'UDHAR', 'bhojpuri'],
  ['chadha da', 'UDHAR', 'bhojpuri'],
  ['khata mein chadha da', 'UDHAR', 'bhojpuri'],
  ['udhaar likh da', 'UDHAR', 'bhojpuri'],
  ['लिख द', 'UDHAR', 'bhojpuri'],
  ['चढ़ा द', 'UDHAR', 'bhojpuri'],
  // Marathi
  ['udhar liha', 'UDHAR', 'marathi'],
  ['lihun ghya', 'UDHAR', 'marathi'],
  ['khatyat liha', 'UDHAR', 'marathi'],
  ['khatyat taka', 'UDHAR', 'marathi'],
  ['उधार लिहा', 'UDHAR', 'marathi'],
  ['लिहून घ्या', 'UDHAR', 'marathi'],
  ['खात्यात लिहा', 'UDHAR', 'marathi'],
  ['खात्यात टाका', 'UDHAR', 'marathi'],
  // Tamil / Tanglish
  ['kadan ezhudhu', 'UDHAR', 'tamil'],
  ['kadan ezhuthu', 'UDHAR', 'tamil'],
  ['kanakula ezhudhu', 'UDHAR', 'tamil'],
  ['kanakkula ezhuthu', 'UDHAR', 'tamil'],
  ['kadan', 'UDHAR', 'tamil', 'udhar'],
  ['கடன் எழுது', 'UDHAR', 'tamil'],
  ['கணக்குல எழுது', 'UDHAR', 'tamil'],
  ['கடன்', 'UDHAR', 'tamil', 'udhar'],
  // Bengali / Banglish
  ['dhare dao', 'UDHAR', 'bengali'],
  ['dhaare dao', 'UDHAR', 'bengali'],
  ['baki likho', 'UDHAR', 'bengali'],
  ['khatay likhe rakho', 'UDHAR', 'bengali'],
  ['khatay likho', 'UDHAR', 'bengali'],
  ['ধারে দাও', 'UDHAR', 'bengali'],
  ['বাকি লেখো', 'UDHAR', 'bengali'],
  ['খাতায় লিখে রাখো', 'UDHAR', 'bengali'],
  ['ধার', 'UDHAR', 'bengali', 'udhar'],
  // Indian English
  ['on credit', 'UDHAR', 'english', 'udhar'],
  ['put it on tab', 'UDHAR', 'english'],
  ['put on tab', 'UDHAR', 'english'],
  ['add to tab', 'UDHAR', 'english'],
  ['add to his account', 'UDHAR', 'english'],
  ['add to her account', 'UDHAR', 'english'],
  ['put it on account', 'UDHAR', 'english'],

  // ───────── BALANCE (how much is pending) ─────────
  ['बकाया', 'BALANCE', 'hindi', 'baaki'],
  ['कितना निकलता है', 'BALANCE', 'hindi'],
  ['कितना लेना है', 'BALANCE', 'hindi'],
  ['कितना पेंडिंग है', 'BALANCE', 'hindi'],
  ['bakaya', 'BALANCE', 'hinglish', 'baaki'],
  ['bakaaya', 'BALANCE', 'hinglish', 'baaki'],
  ['kitna nikalta hai', 'BALANCE', 'hinglish'],
  ['kitna lena hai', 'BALANCE', 'hinglish'],
  ['kitna pending hai', 'BALANCE', 'hinglish'],
  ['kitna bacha hai', 'BALANCE', 'hinglish'],
  ['kitna baakiya', 'BALANCE', 'bhojpuri'],
  ['ketna baaki ba', 'BALANCE', 'bhojpuri'],
  ['kiti baaki aahe', 'BALANCE', 'marathi'],
  ['kiti baki aahe', 'BALANCE', 'marathi'],
  ['किती बाकी आहे', 'BALANCE', 'marathi'],
  ['evlo baaki', 'BALANCE', 'tamil'],
  ['evvalavu baaki', 'BALANCE', 'tamil'],
  ['koto baki', 'BALANCE', 'bengali'],
  ['koto baaki', 'BALANCE', 'bengali'],
  ['কত বাকি', 'BALANCE', 'bengali'],
  ['how much is pending', 'BALANCE', 'english'],
  ['how much does he owe', 'BALANCE', 'english'],
  ['how much does she owe', 'BALANCE', 'english'],
];

export const BUILT_IN_SLANG: readonly SlangEntry[] = SEEDS.map(([phrase, meaning, lang, canonical]) => ({
  phrase,
  meaning,
  lang,
  canonical: canonical ?? CANONICAL_FOR_MEANING[meaning],
  source: 'builtin' as const,
}));

/**
 * Words that must never be redefined as slang — they drive retraction parsing,
 * the Haan/Naa confirmation gate, or core intent keywords.
 */
const PROTECTED_WORDS = new Set([
  'nahi', 'nahin', 'matlab', 'sorry', 'cancel', 'galti', 'galti se',
  'नहीं', 'मतलब', 'सॉरी', 'गलती', 'गलती से',
  'haan', 'ha', 'han', 'ok', 'okay', 'theek hai', 'likh do', 'naa', 'na', 'ruko', 'galat',
  'हां', 'हाँ', 'ठीक है', 'ना', 'रुको', 'गलत',
  'udhar', 'udhaar', 'jama', 'baaki', 'baki', 'diye', 'diya',
  'उधार', 'जमा', 'बाकी',
]);

const CUSTOM_SLANG_STORAGE_KEY = 'bol_khata_custom_slang_v1';
const MAX_PHRASE_LENGTH = 40;

export function normalizeSlangKey(phrase: string): string {
  return phrase.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ───────── Custom slang registry (offline, localStorage-backed) ─────────

let customSlangCache: SlangEntry[] | null = null;

function getStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function loadCustomSlang(): SlangEntry[] {
  if (customSlangCache) return customSlangCache;
  customSlangCache = [];
  const storage = getStorage();
  if (!storage) return customSlangCache;
  try {
    const raw = storage.getItem(CUSTOM_SLANG_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) {
      customSlangCache = parsed
        .filter(
          (e): e is SlangEntry =>
            !!e && typeof e.phrase === 'string' && typeof e.canonical === 'string' && typeof e.meaning === 'string',
        )
        .map((e) => ({ ...e, source: 'custom' as const }));
    }
  } catch {
    customSlangCache = [];
  }
  return customSlangCache;
}

function persistCustomSlang(entries: SlangEntry[]): void {
  customSlangCache = entries;
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(CUSTOM_SLANG_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Quota / private mode: keep the in-memory copy, stay offline-safe.
  }
}

export type AddSlangResult = { ok: true; entry: SlangEntry } | { ok: false; error: string };

export function addCustomSlang(input: {
  phrase: string;
  meaning: SlangMeaning;
  lang: SlangLangTag;
  /** Required for CUSTOM; optional override otherwise */
  canonical?: string;
}): AddSlangResult {
  const phrase = input.phrase.normalize('NFC').replace(/\s+/g, ' ').trim();
  const key = normalizeSlangKey(phrase);
  if (!phrase) return { ok: false, error: 'Slang word khaali nahi ho sakta.' };
  if (phrase.length > MAX_PHRASE_LENGTH) {
    return { ok: false, error: `Slang ${MAX_PHRASE_LENGTH} characters se chhota rakhein.` };
  }
  if (/^\d+$/.test(phrase)) return { ok: false, error: 'Sirf number ko slang nahi bana sakte.' };
  if (PROTECTED_WORDS.has(key)) {
    return { ok: false, error: `"${phrase}" ek core keyword hai (retraction / confirm / intent) — ise badla nahi ja sakta.` };
  }

  const canonical =
    input.meaning === 'CUSTOM'
      ? (input.canonical ?? '').replace(/\s+/g, ' ').trim()
      : (input.canonical?.trim() || CANONICAL_FOR_MEANING[input.meaning]);
  if (!canonical) return { ok: false, error: 'Custom slang ke liye replacement text zaroori hai.' };
  if (normalizeSlangKey(canonical) === key) {
    return { ok: false, error: 'Replacement aur slang ek jaise nahi ho sakte.' };
  }

  const entry: SlangEntry = {
    phrase,
    canonical,
    meaning: input.meaning,
    lang: input.lang,
    source: 'custom',
    addedAt: new Date().toISOString(),
  };
  const rest = loadCustomSlang().filter((e) => normalizeSlangKey(e.phrase) !== key);
  persistCustomSlang([...rest, entry]);
  return { ok: true, entry };
}

export function removeCustomSlang(phrase: string): void {
  const key = normalizeSlangKey(phrase);
  persistCustomSlang(loadCustomSlang().filter((e) => normalizeSlangKey(e.phrase) !== key));
}

/** Test helper: wipe custom slang (memory + storage). */
export function clearCustomSlang(): void {
  persistCustomSlang([]);
}

/** Built-ins + custom; custom entries override built-ins with the same phrase. */
export function getActiveSlangLexicon(custom: SlangEntry[] = loadCustomSlang()): SlangEntry[] {
  const customKeys = new Set(custom.map((e) => normalizeSlangKey(e.phrase)));
  return [...custom, ...BUILT_IN_SLANG.filter((e) => !customKeys.has(normalizeSlangKey(e.phrase)))];
}

// ───────── Canonicalizer ─────────

interface CompiledLexicon {
  regex: RegExp | null;
  byKey: Map<string, SlangEntry>;
}

let compiledCache: { source: SlangEntry[]; compiled: CompiledLexicon } | null = null;

function compile(entries: SlangEntry[]): CompiledLexicon {
  if (compiledCache && compiledCache.source === entries) return compiledCache.compiled;
  const byKey = new Map<string, SlangEntry>();
  for (const e of entries) {
    const k = normalizeSlangKey(e.phrase);
    if (k && !byKey.has(k)) byKey.set(k, e); // first wins (custom precedes built-in)
  }
  const keys = [...byKey.keys()].sort((a, b) => b.length - a.length);
  const regex =
    keys.length === 0
      ? null
      : new RegExp(
          `(?<![\\p{L}\\p{M}\\p{N}])(${keys.map((k) => escapeRegex(k).replace(/ /g, '\\s+')).join('|')})(?![\\p{L}\\p{M}\\p{N}])`,
          'giu',
        );
  const compiled = { regex, byKey };
  compiledCache = { source: entries, compiled };
  return compiled;
}

/**
 * Rewrites slang phrases into canonical pipeline keywords.
 * e.g. "सजल ने मुझे 1000 रुपये लौटाए" → "सजल ने मुझे 1000 रुपये diye"
 */
export function canonicalizeSlang(
  input: string,
  entries: SlangEntry[] = getActiveSlangLexicon(),
): SlangCanonicalizeResult {
  const original = input ?? '';
  const { regex, byKey } = compile(entries);
  if (!regex || !original.trim()) return { original, text: original, replacements: [] };

  const replacements: SlangReplacement[] = [];
  const text = original.normalize('NFC').replace(regex, (match) => {
    const entry = byKey.get(normalizeSlangKey(match));
    if (!entry) return match;
    replacements.push({
      phrase: match,
      canonical: entry.canonical,
      meaning: entry.meaning,
      lang: entry.lang,
      source: entry.source,
    });
    return entry.canonical;
  });

  return { original, text, replacements };
}
