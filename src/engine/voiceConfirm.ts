import type { ParsedIntent, SupportedLang } from '../types/domain';
import { normalizeScript } from './fumbleResolver';

const CONFIRM_KEYWORDS = [
  'haan',
  'han',
  'ha',
  'ho',
  'ok',
  'okay',
  'theek hai',
  'thik hai',
  'theek',
  'thik',
  'likh do',
  'likh de',
  'likho',
  'kar do',
  'kardo',
  'add',
  'save',
  'yes',
  'yeah',
  'yep',
  'yup',
  'ji',
  'ji haan',
  'sahi hai',
  'sahi',
  'confirm',
  'done',
  'bilkul',
  'aam',
];

const REJECT_KEYWORDS = [
  'naa',
  'na',
  'nahi',
  'nahin',
  'ruko',
  'ruk',
  'galat',
  'cancel',
  'no',
  'nope',
  'mat likho',
  'mat likh',
  'mat karo',
  'chhodo',
  'hatao',
  'illai',
];

const DEVANAGARI_CONFIRM_MAP: Record<string, string> = {
  'यस': 'yes',
  'ओके': 'ok',
  'हां': 'haan',
  'हाँ': 'haan',
  'जी': 'ji',
  'हो': 'ho',
  'ठीक': 'theek',
  'सही': 'sahi',
  'कर': 'kar',
  'लिख': 'likh',
  'दो': 'do',
  'नो': 'no',
  'ना': 'naa',
  'नहीं': 'nahi',
  'नही': 'nahi',
  'रुको': 'ruko',
  'गलत': 'galat',
  'कैंसल': 'cancel',
  'मत': 'mat',
};

export type ConfirmationDecision = 'CONFIRM' | 'REJECT' | 'UNKNOWN';

/**
 * Classifies spoken confirmation responses ("yes", "haan", "ok", "theek hai", "likh do", "कर दो")
 * vs rejections ("no", "naa", "nahi", "ruko", "galat").
 */
export function parseConfirmationResponse(transcript: string): ConfirmationDecision {
  let pre = transcript;
  for (const [dev, lat] of Object.entries(DEVANAGARI_CONFIRM_MAP)) {
    if (pre.includes(dev)) {
      pre = pre.split(dev).join(` ${lat} `);
    }
  }
  const normalized = normalizeScript(pre)
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!normalized) return 'UNKNOWN';

  for (const kw of REJECT_KEYWORDS) {
    const rx = new RegExp(`(^|\\s)${kw}(\\s|$)`, 'i');
    if (rx.test(normalized)) return 'REJECT';
  }

  for (const kw of CONFIRM_KEYWORDS) {
    const rx = new RegExp(`(^|\\s)${kw}(\\s|$)`, 'i');
    if (rx.test(normalized)) return 'CONFIRM';
  }

  return 'UNKNOWN';
}

/**
 * Generates the spoken confirmation prompt read back via TTS in the user's locked selected language.
 * Default (`hi-IN`): "Sajal ke naam 2 kilo Chini, 90 rupaye udhar likh dun? Haan ya Naa bolein."
 */
export function buildConfirmationPrompt(
  parsed: ParsedIntent,
  lang: SupportedLang = 'hi-IN',
): string {
  const name = parsed.customerName ?? parsed.customerMatch?.bestMatch?.entity.name ?? 'Customer';
  const itemText =
    parsed.items.length > 0
      ? parsed.items.map((it) => `${it.quantity} ${it.unit} ${it.productName}`).join(', ')
      : '';
  const amtNum = typeof parsed.amount === 'number' && parsed.amount > 0 ? parsed.amount : 0;

  if (lang === 'en-IN') {
    const amountText = amtNum > 0 ? `${amtNum} rupees` : '';
    if (parsed.intent === 'RECORD_JAMA') {
      return `Record ${amountText} payment received from ${name}? Say Yes or No.`;
    }
    const parts = [itemText, amountText].filter(Boolean).join(', ');
    return `Record ${parts} credit for ${name}? Say Yes or No.`;
  }

  if (lang === 'mr-IN') {
    const amountText = amtNum > 0 ? `${amtNum} rupaye` : '';
    if (parsed.intent === 'RECORD_JAMA') {
      return `${name} chya khatyat ${amountText} jama lihu ka? Ho ki Nahi bola.`;
    }
    const parts = [itemText, amountText].filter(Boolean).join(', ');
    return `${name} chya navavar ${parts} udhari lihu ka? Ho ki Nahi bola.`;
  }

  if (lang === 'ta-IN') {
    const amountText = amtNum > 0 ? `${amtNum} rubai` : '';
    if (parsed.intent === 'RECORD_JAMA') {
      return `${name} kanakkil ${amountText} varavu ezhuthava? Aam allathu Illai sollunga.`;
    }
    const parts = [itemText, amountText].filter(Boolean).join(', ');
    return `${name} peyaril ${parts} kadan ezhuthava? Aam allathu Illai sollunga.`;
  }

  if (lang === 'bn-IN') {
    const amountText = amtNum > 0 ? `${amtNum} taka` : '';
    if (parsed.intent === 'RECORD_JAMA') {
      return `${name} er khatay ${amountText} joma likhbo? Haan ba Naa bolun.`;
    }
    const parts = [itemText, amountText].filter(Boolean).join(', ');
    return `${name} er name ${parts} baki likhbo? Haan ba Naa bolun.`;
  }

  // Default: hi-IN
  const amountText = amtNum > 0 ? `${amtNum} rupaye` : '';
  if (parsed.intent === 'RECORD_JAMA') {
    return `${name} ke khate mein ${amountText} jama likh dun? Haan ya Naa bolein.`;
  }
  const parts = [itemText, amountText].filter(Boolean).join(', ');
  return `${name} ke naam ${parts} udhar likh dun? Haan ya Naa bolein.`;
}

export function buildLocalizedFeedback(
  kind: 'ENTRY_SAVED' | 'ENTRY_CANCELLED',
  lang: SupportedLang,
  params?: { name?: string; amount?: number; type?: 'UDHAR' | 'JAMA' },
): string {
  const name = params?.name ?? 'Customer';
  const amt = params?.amount ?? 0;
  const isUdhar = params?.type !== 'JAMA';

  if (kind === 'ENTRY_CANCELLED') {
    switch (lang) {
      case 'en-IN':
        return 'Okay, the entry has been cancelled.';
      case 'mr-IN':
        return 'Thik aahe, entry radda keli aahe.';
      case 'ta-IN':
        return 'Sari, pathivu rathu seyyappattathu.';
      case 'bn-IN':
        return 'Thik ache, entry batil kora hoyeche.';
      default:
        return 'Theek hai, entry cancel kar di gayi hai.';
    }
  }

  switch (lang) {
    case 'en-IN':
      return `${amt} rupees ${isUdhar ? 'credit' : 'payment'} has been recorded for ${name}.`;
    case 'mr-IN':
      return `${name} chya khatyat ${amt} rupaye ${isUdhar ? 'udhari' : 'jama'} nond zali aahe.`;
    case 'ta-IN':
      return `${name} kanakkil ${amt} rubai ${isUdhar ? 'kadan' : 'varavu'} pathivu seyyappattathu.`;
    case 'bn-IN':
      return `${name} er khatay ${amt} taka ${isUdhar ? 'baki' : 'joma'} likha hoyeche.`;
    default:
      return `${name} ke khate mein ${amt} rupaye ${isUdhar ? 'udhar' : 'jama'} darj ho gaya.`;
  }
}

/**
 * Cleans symbols and punctuation that browser TTS engines literally read aloud
 * (e.g., "question mark", "slash", "rupee sign", "quote").
 */
function sanitizeForSpeech(text: string): string {
  return text
    .replace(/₹\s*/g, 'rupaye ')
    .replace(/[?!।]+/g, ', ')
    .replace(/[/|•—–:;()[\]{}]/g, ' ')
    .replace(/["'“”`]/g, '')
    .replace(/\.{2,}/g, ', ')
    .replace(/,\s*,+/g, ', ')
    .replace(/\s+/g, ' ')
    .replace(/,\s*$/g, '')
    .trim();
}

/**
 * Module-level voice pin table so every component (Onboarding, Main App, Customer View)
 * uses the EXACT SAME single avatar voice for a given language/dialect — never switching mid-session.
 */
const PINNED_DIALECT_VOICES = new Map<SupportedLang, SpeechSynthesisVoice>();

const MALE_VOICE_FILTER = /\b(rishi|madhur|prabhat|hemant|ravi|daniel|alex|fred|manohar|valluvar|bashkar|male)\b/i;

/**
 * Scores how human/natural a browser TTS voice sounds:
 * Google Cloud, Microsoft Natural/Online Neural, Apple Premium/Enhanced/Siri voices rank highest.
 */
function scoreVoiceNaturalness(voice: SpeechSynthesisVoice): number {
  const name = voice.name.toLowerCase();
  let score = 0;
  if (/natural|neural|online/i.test(name)) score += 50;
  if (/google/i.test(name)) score += 45;
  if (/premium|enhanced|siri/i.test(name)) score += 40;
  if (!voice.localService) score += 20; // Cloud neural voices generally sound much more human
  if (/compact|espeak|robot/i.test(name)) score -= 30;
  return score;
}

/**
 * Deterministic voice preference order per dialect/language.
 * Across ALL dialects, strictly prioritizes the most natural, human-sounding female neural voices
 * (Google Cloud, Microsoft Natural/Online, Apple Premium/Enhanced) and pins ONE voice per dialect.
 */
const DIALECT_VOICE_PREFS: Record<
  SupportedLang,
  { langPrefixes: string[]; preferredNames: RegExp[]; preferFemale?: boolean }
> = {
  'hi-IN': {
    langPrefixes: ['hi-in', 'hi', 'en-in'],
    preferredNames: [
      /swara.*natural|swara/i,
      /google.*हिन्दी|google.*hindi/i,
      /lekha.*(premium|enhanced)/i,
      /isha.*(premium|enhanced)/i,
      /neerja.*natural|neerja/i,
      /lekha/i,
      /isha/i,
      /veena.*(premium|enhanced)|veena/i,
      /sangeeta/i,
      /google.*india/i,
    ],
    preferFemale: true,
  },
  'en-IN': {
    langPrefixes: ['en-in', 'en-gb', 'en'],
    preferredNames: [
      /neerja.*natural|neerja/i,
      /google.*india/i,
      /isha.*(premium|enhanced)|isha/i,
      /veena.*(premium|enhanced)|veena/i,
      /sangeeta/i,
      /samantha.*(premium|enhanced)/i,
    ],
    preferFemale: true,
  },
  'mr-IN': {
    langPrefixes: ['mr-in', 'mr', 'hi-in', 'en-in'],
    preferredNames: [
      /aarohi.*natural|aarohi/i,
      /google.*मराठी|google.*marathi/i,
      /swara.*natural|swara/i,
      /lekha.*(premium|enhanced)|lekha/i,
      /isha.*(premium|enhanced)|isha/i,
      /neerja/i,
      /veena/i,
    ],
    preferFemale: true,
  },
  'ta-IN': {
    langPrefixes: ['ta-in', 'ta', 'en-in'],
    preferredNames: [
      /pallavi.*natural|pallavi/i,
      /google.*தமிழ்|google.*tamil/i,
      /vani.*(premium|enhanced)|vani/i,
      /neerja.*natural|neerja/i,
      /isha.*(premium|enhanced)|isha/i,
      /veena/i,
    ],
    preferFemale: true,
  },
  'bn-IN': {
    langPrefixes: ['bn-in', 'bn', 'en-in'],
    preferredNames: [
      /tanishaa.*natural|tanishaa/i,
      /google.*বাংলা|google.*bengali/i,
      /piya.*(premium|enhanced)|piya/i,
      /neerja.*natural|neerja/i,
      /isha.*(premium|enhanced)|isha/i,
      /veena/i,
    ],
    preferFemale: true,
  },
};

export class VoiceConfirmEngine {
  private muted: boolean;
  private cachedVoices: SpeechSynthesisVoice[] = [];
  // Keep strong reference so Chrome GC never drops an active utterance mid-sentence
  private activeUtterance: SpeechSynthesisUtterance | null = null;

  constructor(options?: { muted?: boolean }) {
    this.muted = options?.muted ?? false;
    this.initVoices();
  }

  private initVoices(): void {
    if (typeof window === 'undefined' || typeof window.speechSynthesis === 'undefined') return;
    const load = () => {
      const list = window.speechSynthesis.getVoices?.() ?? [];
      if (list.length > 0) {
        this.cachedVoices = list;
      }
    };
    load();
    try {
      window.speechSynthesis.addEventListener?.('voiceschanged', load);
    } catch {
      // Ignore if addEventListener is unavailable
    }
  }

  private async getAvailableVoices(): Promise<SpeechSynthesisVoice[]> {
    if (this.cachedVoices.length > 0) return this.cachedVoices;
    if (typeof window === 'undefined' || typeof window.speechSynthesis === 'undefined') return [];

    const immediate = window.speechSynthesis.getVoices?.() ?? [];
    if (immediate.length > 0) {
      this.cachedVoices = immediate;
      return immediate;
    }

    // Wait briefly for Chrome's async voiceschanged event on first load
    return new Promise<SpeechSynthesisVoice[]>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        const list = window.speechSynthesis.getVoices?.() ?? [];
        if (list.length > 0) this.cachedVoices = list;
        resolve(this.cachedVoices);
      };
      try {
        window.speechSynthesis.addEventListener?.('voiceschanged', finish, { once: true });
      } catch {
        // Fallback to timeout
      }
      setTimeout(finish, 250);
    });
  }

  /**
   * Resolves and permanently pins ONE single avatar voice per dialect/language
   * so the avatar voice never switches between prompts.
   */
  private getPinnedVoiceForDialect(
    voices: SpeechSynthesisVoice[],
    lang: SupportedLang,
  ): { voice: SpeechSynthesisVoice | null; effectiveLang: string } {
    const pinned = PINNED_DIALECT_VOICES.get(lang);
    if (pinned) {
      return { voice: pinned, effectiveLang: pinned.lang || lang };
    }

    if (voices.length === 0) {
      return { voice: null, effectiveLang: lang };
    }

    const prefs = DIALECT_VOICE_PREFS[lang] ?? DIALECT_VOICE_PREFS['hi-IN'];

    let chosen: SpeechSynthesisVoice | null = null;

    // 1. Search across all allowed language prefixes using preferred human-sounding female names first
    const pool = voices.filter((v) => {
      const norm = v.lang.toLowerCase().replace('_', '-');
      return prefs.langPrefixes.some((p) => norm.startsWith(p));
    });
    const femalePool = prefs.preferFemale
      ? pool.filter((v) => !MALE_VOICE_FILTER.test(v.name))
      : pool;
    // Sort candidates so Neural / Google Cloud / Enhanced / Premium voices always win first
    const searchPool = [...(femalePool.length > 0 ? femalePool : pool)].sort(
      (a, b) => scoreVoiceNaturalness(b) - scoreVoiceNaturalness(a),
    );

    for (const nameRx of prefs.preferredNames) {
      const hit = searchPool.find((v) => nameRx.test(v.name));
      if (hit) {
        chosen = hit;
        break;
      }
    }

    // 2. Fallback to first female/matching voice by language prefix order
    if (!chosen) {
      for (const prefix of prefs.langPrefixes) {
        const hit = searchPool.find((v) =>
          v.lang.toLowerCase().replace('_', '-').startsWith(prefix),
        );
        if (hit) {
          chosen = hit;
          break;
        }
      }
    }

    if (!chosen) {
      chosen = voices[0] ?? null;
    }

    if (chosen) {
      PINNED_DIALECT_VOICES.set(lang, chosen);
    }

    return { voice: chosen, effectiveLang: chosen?.lang ?? lang };
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) this.cancel();
  }

  isMuted(): boolean {
    return this.muted;
  }

  cancel(): void {
    this.activeUtterance = null;
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // Safe no-op in headless/unsupported browsers
    }
  }

  /**
   * Speaks text using browser `speechSynthesis` with Chrome GC protection,
   * async voice loading, script-aware Indian voice selection, and cancel-race guard.
   */
  async speak(text: string, lang: SupportedLang = 'hi-IN'): Promise<void> {
    const cleanText = sanitizeForSpeech(text);
    if (this.muted || !cleanText) {
      return;
    }

    if (
      typeof window === 'undefined' ||
      typeof window.speechSynthesis === 'undefined' ||
      typeof SpeechSynthesisUtterance === 'undefined'
    ) {
      return;
    }

    const voices = await this.getAvailableVoices();
    const { voice, effectiveLang } = this.getPinnedVoiceForDialect(voices, lang);

    return new Promise<void>((resolve) => {
      try {
        window.speechSynthesis.cancel();

        // Small delay after cancel() prevents Chrome/Safari from dropping the next utterance
        setTimeout(() => {
          try {
            const utterance = new SpeechSynthesisUtterance(cleanText);
            utterance.lang = effectiveLang;
            utterance.rate = 0.96;
            utterance.pitch = 1.04;
            utterance.volume = 1.0;
            if (voice) {
              utterance.voice = voice;
            }

            this.activeUtterance = utterance;

            let settled = false;
            const finish = () => {
              if (!settled) {
                settled = true;
                if (this.activeUtterance === utterance) {
                  this.activeUtterance = null;
                }
                resolve();
              }
            };

            utterance.onend = finish;
            utterance.onerror = finish;
            // Generous timeout for longer Hindi/Hinglish sentences
            setTimeout(finish, 12000);

            // Unstick Chrome's speechSynthesis if it was paused
            if (window.speechSynthesis.paused) {
              window.speechSynthesis.resume();
            }
            window.speechSynthesis.speak(utterance);
          } catch {
            resolve();
          }
        }, 60);
      } catch {
        resolve();
      }
    });
  }
}
