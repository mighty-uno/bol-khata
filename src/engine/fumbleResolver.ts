import type {
  ConfidenceAction,
  Customer,
  EntityCandidate,
  FumbleMatchResult,
  Product,
  RetractionEvent,
  RetractionResult,
} from '../types/domain';

const DEVANAGARI_WORD_MAP: Record<string, string> = {
  'चीनी': 'chini',
  'शक्कर': 'shakkar',
  'आटा': 'atta',
  'चावल': 'chawal',
  'तेल': 'tel',
  'दाल': 'dal',
  'चाय': 'chai',
  'पत्ती': 'patti',
  'दूध': 'doodh',
  'किलो': 'kilo',
  'लीटर': 'litre',
  'पैकेट': 'packet',
  'रुपये': 'rupaye',
  'रुपए': 'rupaye',
  'उधार': 'udhar',
  'जमा': 'jama',
  'लिख': 'likh',
  'लिखो': 'likho',
  'दो': 'do',
  'नहीं': 'nahi',
  'मतलब': 'matlab',
  'सॉरी': 'sorry',
  'गलती': 'galti',
  'से': 'se',
  'हां': 'haan',
  'हाँ': 'haan',
  'ठीक': 'theek',
  'है': 'hai',
  'ना': 'naa',
  'रुको': 'ruko',
  'गलत': 'galat',
  'कितना': 'kitna',
  'बाकी': 'baaki',
  'आज': 'aaj',
  'हुआ': 'hua',
  'के': 'ke',
  'का': 'ka',
  'को': 'ko',
  'नाम': 'naam',
  'ने': 'ne',
  'पिछली': 'pichli',
  'बार': 'baar',
  'कब': 'kab',
  'पैसे': 'paise',
  'दिए': 'diye',
  'थे': 'the',
  'मेरा': 'mera',
  'हिसाब': 'hisaab',
  'भेज': 'bhej',
  'सजल': 'sajal',
  'सुजल': 'sujal',
  'विकास': 'vikas',
  'रमेश': 'ramesh',
  'ज़ोया': 'zoya',
  'कार्तिक': 'karthik',
};

const DEVANAGARI_DIGITS: Record<string, string> = {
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

const HINDI_NUMBER_WORDS: Record<string, string> = {
  ek: '1',
  do: '2',
  teen: '3',
  tin: '3',
  char: '4',
  chaar: '4',
  panch: '5',
  paanch: '5',
  chhe: '6',
  che: '6',
  saat: '7',
  sat: '7',
  aath: '8',
  ath: '8',
  nau: '9',
  das: '10',
  aadha: '0.5',
  adha: '0.5',
  dedh: '1.5',
  dhai: '2.5',
};

/**
 * Translates common Devanagari words/digits into Roman Hinglish so all downstream
 * phonetic matching and regex extractors operate uniformly.
 */
export function normalizeScript(input: string): string {
  let out = input.replace(/[०-९]/g, (d) => DEVANAGARI_DIGITS[d] ?? d);
  for (const [dev, lat] of Object.entries(DEVANAGARI_WORD_MAP)) {
    if (out.includes(dev)) {
      out = out.split(dev).join(lat);
    }
  }
  return out;
}

/**
 * Converts standalone Hindi small number words when followed by a unit
 * (e.g. "do kilo" -> "2 kilo", "teen litre" -> "3 litre") without clobbering
 * verbs like "likh do" or "bhej do".
 */
export function normalizeSpokenNumbers(input: string): string {
  const units = '(kilo|kg|kilogram|gram|gm|g|litre|liter|ltr|l|packet|pkt|piece|pcs|rupaye|rupee|rupees|rs)';
  const regex = new RegExp(`\\b(${Object.keys(HINDI_NUMBER_WORDS).join('|')})\\s+${units}\\b`, 'gi');
  return input.replace(regex, (_, numWord: string, unit: string) => {
    const digit = HINDI_NUMBER_WORDS[numWord.toLowerCase()] ?? numWord;
    return `${digit} ${unit}`;
  });
}

/**
 * Indian phonetic normalizer mapping common STT accent confusions:
 * v/w, s/sh, z/j, ph/f, aa/a, ee/i, oo/u, aspirated consonants, and double letters.
 */
export function phoneticNormalize(input: string): string {
  let s = normalizeScript(input).toLowerCase().trim();
  s = s.replace(/[^a-z0-9\s]/g, '');

  // Multi-char substitutions first
  s = s
    .replace(/sh/g, 's')
    .replace(/ph/g, 'f')
    .replace(/chh/g, 'ch')
    .replace(/kh/g, 'k')
    .replace(/gh/g, 'g')
    .replace(/bh/g, 'b')
    .replace(/dh/g, 'd')
    .replace(/th/g, 't')
    .replace(/aa+/g, 'a')
    .replace(/ee+/g, 'i')
    .replace(/oo+/g, 'u')
    .replace(/ii+/g, 'i')
    .replace(/uu+/g, 'u');

  // Single-char Indian accent confusions
  s = s.replace(/w/g, 'v').replace(/z/g, 'j').replace(/q/g, 'k');

  // Collapse repeated letters (e.g., "sajjal" -> "sajal", "atta" -> "ata")
  s = s.replace(/([a-z])\1+/g, '$1');

  return s.replace(/\s+/g, ' ').trim();
}

export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const matrix: number[][] = [];
  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      const cost = b.charAt(i - 1) === a.charAt(j - 1) ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost,
      );
    }
  }
  return matrix[b.length][a.length];
}

export function computePhoneticSimilarity(query: string, target: string): number {
  const rawQ = normalizeScript(query).toLowerCase().trim();
  const rawT = normalizeScript(target).toLowerCase().trim();
  if (!rawQ || !rawT) return 0;
  if (rawQ === rawT) return 1.0;

  const phonQ = phoneticNormalize(rawQ);
  const phonT = phoneticNormalize(rawT);

  const rawMax = Math.max(rawQ.length, rawT.length);
  const rawSim = 1 - levenshteinDistance(rawQ, rawT) / rawMax;

  if (phonQ === phonT) {
    // Exact phonetic match (e.g. "sajjal" vs "sajal", "cheeni" vs "chini", "wikas" vs "vikas", "joya" vs "zoya")
    return Math.min(0.98, Math.max(0.92, 0.9 + rawSim * 0.08));
  }

  const phonMax = Math.max(phonQ.length, phonT.length);
  const phonDist = levenshteinDistance(phonQ, phonT);
  const phonSim = 1 - phonDist / phonMax;

  // Weighted blend favoring phonetic similarity while keeping vowel distinctions for ambiguity detection (e.g., Sejal vs Sajal/Sujal)
  const blended = phonSim * 0.72 + rawSim * 0.28;
  return Math.max(0, Math.min(1, Math.round(blended * 1000) / 1000));
}

function classifyConfidence(
  bestScore: number,
  secondScore: number | null,
): ConfidenceAction {
  if (bestScore < 0.5) return 'UNKNOWN';

  // CRITICAL: If multiple user profiles share the SAME NAME (or near-identical phonetic key),
  // NEVER auto-select blindly — always trigger Disambiguation Mode using identification details!
  if (secondScore !== null && secondScore >= 0.88 && bestScore - secondScore <= 0.08) {
    return 'DISAMBIGUATE';
  }

  // If two distinct candidates are both reasonably strong and very close, trigger Disambiguation Mode
  if (
    secondScore !== null &&
    secondScore >= 0.65 &&
    bestScore < 0.92 &&
    bestScore - secondScore <= 0.08
  ) {
    return 'DISAMBIGUATE';
  }

  if (bestScore > 0.85) return 'AUTO_SELECT';
  return 'DISAMBIGUATE';
}

function describeProfileShort(c: Customer): string {
  const details = [c.fatherOrSpouseName, c.addressOrLandmark, c.identifierTag]
    .filter(Boolean)
    .slice(0, 2);
  return details.length > 0 ? `${c.name} (${details.join(', ')})` : c.name;
}

export function matchCustomer(
  spokenName: string,
  customers: Customer[],
): FumbleMatchResult<Customer> {
  const normalizedQuery = phoneticNormalize(spokenName);
  const candidates: EntityCandidate<Customer>[] = customers
    .map((customer) => ({
      entity: customer,
      score: computePhoneticSimilarity(spokenName, customer.name),
      phoneticKey: phoneticNormalize(customer.name),
      matchedTerm: customer.name,
    }))
    .sort((a, b) => b.score - a.score);

  const best = candidates[0] ?? null;
  const second = candidates[1] ?? null;
  const action = best ? classifyConfidence(best.score, second?.score ?? null) : 'UNKNOWN';

  let disambiguationPrompt: string | undefined;
  if (action === 'DISAMBIGUATE' && best) {
    const closeOnes = candidates.filter((c) => c.score >= 0.5 && best.score - c.score <= 0.15).slice(0, 3);
    if (closeOnes.length >= 2) {
      const sameName =
        phoneticNormalize(closeOnes[0].entity.name) === phoneticNormalize(closeOnes[1].entity.name);
      if (sameName) {
        disambiguationPrompt = `Ek se zyada ${closeOnes[0].entity.name} mile hain: ${describeProfileShort(
          closeOnes[0].entity,
        )} ya ${describeProfileShort(closeOnes[1].entity)}? Pehchan chunein.`;
      } else {
        disambiguationPrompt = `Kya aap ${closeOnes[0].entity.name} ki baat kar rahe hain, ya ${closeOnes[1].entity.name} ki?`;
      }
    } else {
      disambiguationPrompt = `Kya aap ${describeProfileShort(best.entity)} ki baat kar rahe hain?`;
    }
  } else if (action === 'UNKNOWN') {
    disambiguationPrompt = `"${spokenName}" ka user profile nahi mila. Kripya unka phone number aur pehchan (pita ka naam / pata) jodkar naya profile banayein.`;
  }

  return {
    query: spokenName,
    normalizedQuery,
    action,
    bestMatch: best,
    candidates: candidates.slice(0, 4),
    confidence: best?.score ?? 0,
    disambiguationPrompt,
  };
}

export function matchProduct(
  spokenItem: string,
  products: Product[],
): FumbleMatchResult<Product> {
  const normalizedQuery = phoneticNormalize(spokenItem);
  const candidates: EntityCandidate<Product>[] = products
    .map((product) => {
      const terms = [product.name, ...product.aliases];
      let bestTermScore = 0;
      let bestTerm = product.name;
      for (const term of terms) {
        const sc = computePhoneticSimilarity(spokenItem, term);
        if (sc > bestTermScore) {
          bestTermScore = sc;
          bestTerm = term;
        }
      }
      return {
        entity: product,
        score: bestTermScore,
        phoneticKey: phoneticNormalize(bestTerm),
        matchedTerm: bestTerm,
      };
    })
    .sort((a, b) => b.score - a.score);

  const best = candidates[0] ?? null;
  const second = candidates[1] ?? null;
  const action = best ? classifyConfidence(best.score, second?.score ?? null) : 'UNKNOWN';

  let disambiguationPrompt: string | undefined;
  if (action === 'DISAMBIGUATE' && best) {
    const closeOnes = candidates.filter((c) => c.score >= 0.5 && best.score - c.score <= 0.15).slice(0, 2);
    if (closeOnes.length >= 2) {
      disambiguationPrompt = `Kya aapko ${closeOnes[0].entity.name} likhna hai, ya ${closeOnes[1].entity.name}?`;
    } else {
      disambiguationPrompt = `Kya aapko ${best.entity.name} likhna hai?`;
    }
  } else if (action === 'UNKNOWN') {
    disambiguationPrompt = `"${spokenItem}" item list mein nahi mila. Dubara bolein ya naya item jodein?`;
  }

  return {
    query: spokenItem,
    normalizedQuery,
    action,
    bestMatch: best,
    candidates: candidates.slice(0, 3),
    confidence: best?.score ?? 0,
    disambiguationPrompt,
  };
}

const RETRACTION_PATTERN =
  /(?:[.,;!?]*\s+|^)(nahi|nahin|matlab|sorry|galti\s+se|cancel)(?:\s*[.,;!?]*\s+)/i;

const UNIT_WORDS = new Set([
  'kilo',
  'kg',
  'kilogram',
  'gram',
  'gm',
  'g',
  'litre',
  'liter',
  'ltr',
  'l',
  'packet',
  'pkt',
  'piece',
  'pcs',
]);

/**
 * Handles mid-sentence self-corrections using retraction keywords
 * ("nahi", "matlab", "sorry", "galti se", "cancel").
 *
 * Examples:
 * - "2 kilo... nahi 3 kilo chini" -> "3 kilo chini"
 * - "Sajal ke 500... nahi 400 rupaye likho" -> "Sajal ke 400 rupaye likho"
 * - "Vikas nahi Sajal ke 200 rupaye udhar" -> "Sajal ke 200 rupaye udhar"
 */
export function resolveRetractions(rawTranscript: string): RetractionResult {
  const normalized = normalizeSpokenNumbers(normalizeScript(rawTranscript)).trim();
  if (!normalized) {
    return { original: rawTranscript, cleaned: '', retractions: [] };
  }

  let working = normalized;
  const retractions: RetractionEvent[] = [];

  // Guard against infinite loops; handle up to 3 chained corrections in one sentence
  for (let pass = 0; pass < 3; pass++) {
    const match = RETRACTION_PATTERN.exec(working);
    if (!match) break;

    const keyword = match[1].toLowerCase();
    const before = working.slice(0, match.index).replace(/[.,;!?]+$/g, '').trim();
    const after = working.slice(match.index + match[0].length).trim();

    if (!before || !after) {
      break;
    }

    const beforeTokens = before.split(/\s+/);
    const afterTokens = after.split(/\s+/);

    // Determine how many trailing tokens of `before` are being replaced by the start of `after`.
    const afterStartsWithNumber = /^\d+(\.\d+)?$/.test(afterTokens[0]);
    const afterSecondIsUnit = afterTokens.length > 1 && UNIT_WORDS.has(afterTokens[1].toLowerCase());

    let cutCount = 1;
    if (afterStartsWithNumber && afterSecondIsUnit) {
      // e.g. "... 2 kilo" replaced by "3 kilo ..."
      if (
        beforeTokens.length >= 2 &&
        UNIT_WORDS.has(beforeTokens[beforeTokens.length - 1].toLowerCase()) &&
        /^\d+(\.\d+)?$/.test(beforeTokens[beforeTokens.length - 2])
      ) {
        cutCount = 2;
      } else if (/^\d+(\.\d+)?$/.test(beforeTokens[beforeTokens.length - 1])) {
        cutCount = 1;
      }
    } else if (afterStartsWithNumber) {
      // e.g. "Sajal ke 500" replaced by "400 rupaye"
      // Also handle "Sajal ke 500 rupaye" replaced by "400 rupaye"
      const lastTok = beforeTokens[beforeTokens.length - 1].toLowerCase();
      if (
        beforeTokens.length >= 2 &&
        (lastTok === 'rupaye' || lastTok === 'rupees' || lastTok === 'rs' || UNIT_WORDS.has(lastTok)) &&
        /^\d+(\.\d+)?$/.test(beforeTokens[beforeTokens.length - 2])
      ) {
        cutCount = 2;
      } else {
        // Find last number token within last 3 tokens
        let found = false;
        for (let k = 1; k <= Math.min(3, beforeTokens.length); k++) {
          if (/^\d+(\.\d+)?$/.test(beforeTokens[beforeTokens.length - k])) {
            cutCount = k;
            found = true;
            break;
          }
        }
        if (!found) cutCount = 1;
      }
    } else {
      // Word replacement (e.g. "Vikas nahi Sajal ke 200 rupaye" or "2 kilo chini nahi atta")
      cutCount = 1;
    }

    const keptPrefix = beforeTokens.slice(0, Math.max(0, beforeTokens.length - cutCount));
    const retractedFragment = beforeTokens.slice(Math.max(0, beforeTokens.length - cutCount)).join(' ');
    const replacementPreview = afterTokens.slice(0, Math.min(cutCount + 1, afterTokens.length)).join(' ');

    retractions.push({
      keyword,
      retractedFragment,
      replacementFragment: replacementPreview,
    });

    working = [...keptPrefix, after].join(' ').replace(/\s+/g, ' ').trim();
  }

  return {
    original: rawTranscript,
    cleaned: working,
    retractions,
  };
}
