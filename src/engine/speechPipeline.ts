import type {
  ConfidenceAction,
  ConversationContext,
  Customer,
  IntentType,
  ParsedIntent,
  ParsedItem,
  PaymentType,
  PipelineTrace,
  Product,
} from '../types/domain';
import {
  matchCustomer,
  matchProduct,
  normalizeScript,
  resolveRetractions,
} from './fumbleResolver';
import type { LLMFallbackProvider } from './llmFallback';
import { canonicalizeSlang, type SlangEntry } from './slangLexicon';
import { buildConfirmationPrompt, parseConfirmationResponse } from './voiceConfirm';

export interface PipelineOptions {
  customers: Customer[];
  products: Product[];
  awaitingConfirmation?: boolean;
  llmFallback?: LLMFallbackProvider;
  /** Defaults to true when llmFallback is provided & online (Groq GPT-OSS 20B LLM-first mode) */
  preferGroqTextToJson?: boolean;
  /** Multi-turn conversation history and active customer/draft context */
  conversation?: ConversationContext;
  isOnline?: () => boolean;
  onQueueOfflineLlm?: (transcript: string) => void;
  /** Override the slang lexicon (built-ins + shopkeeper's custom slang by default) */
  slangLexicon?: SlangEntry[];
}

const STOP_WORDS = new Set([
  'ke',
  'ka',
  'ki',
  'ko',
  'ne',
  'se',
  'mein',
  'me',
  'naam',
  'nam',
  'name',
  'udhar',
  'udhaar',
  'jama',
  'likh',
  'likho',
  'likhna',
  'likhdo',
  'do',
  'de',
  'diya',
  'diye',
  'rupaye',
  'rupee',
  'rupees',
  'rs',
  'cash',
  'upi',
  'kilo',
  'kg',
  'kilogram',
  'gram',
  'gm',
  'litre',
  'liter',
  'ltr',
  'packet',
  'pkt',
  'piece',
  'pcs',
  'aaj',
  'kitna',
  'baaki',
  'baki',
  'hua',
  'hai',
  'pichli',
  'baar',
  'kab',
  'paise',
  'the',
  'mera',
  'hisaab',
  'hisab',
  'bhej',
  'send',
  'reminder',
  'please',
  'bhai',
  'ji',
  'mujhe',
  'mujhko',
  'muje',
]);

const COREF_PRONOUN_REGEX =
  /\b(usne|uska|uske|uski|usko|unke|unka|unki|unko|unhone|wo|woh|he|she|him|her|his|their|they|same|usi)\b|उसने|उसका|उसके|उसकी|उसको|उनका|उनके|उनको|उन्होंने/i;

function isFollowUpQueryWithoutKeyword(cleaned: string): boolean {
  return /^(?:aur|and|what about|how about|ab|phir|fir)\b/i.test(cleaned.trim());
}

function normalizeUnit(raw: string): string {
  const u = raw.toLowerCase();
  if (u === 'kg' || u === 'kilogram') return 'kilo';
  if (u === 'liter' || u === 'ltr' || u === 'l') return 'litre';
  if (u === 'pkt') return 'packet';
  if (u === 'pcs') return 'piece';
  if (u === 'gm' || u === 'g') return 'gram';
  return u;
}

function detectIntent(cleaned: string, awaitingConfirmation: boolean): IntentType {
  const lower = cleaned.toLowerCase();

  if (awaitingConfirmation) {
    const decision = parseConfirmationResponse(lower);
    if (decision === 'CONFIRM') return 'CONFIRM_YES';
    if (decision === 'REJECT') return 'CONFIRM_NO';
  }

  // Reminder approval voice command
  if (/\b(bhej\s+do|bhej\s+de|send\s+reminder|approve\s+reminder)\b/i.test(lower)) {
    return 'APPROVE_REMINDER';
  }

  // Customer self-inquiry in Customer View
  if (/\b(mera|apna)\b.*\b(hisaab|hisab|baaki|baki|balance|khata)\b/i.test(lower)) {
    return 'CUSTOMER_SELF_INQUIRY';
  }

  // List of all users with pending money to be received
  if (
    /\b(list|all\s+users|sabhi|sab\s+ka|kin\s+logon|kis\s+kis|kaun\s+kaun|dikhao|show\s+me)\b/i.test(
      lower,
    ) &&
    /\b(pending|baaki|baki|udhar|udhaar|receive|received|receivable|lene|paisa|paise|money|due|dues)\b/i.test(
      lower,
    )
  ) {
    return 'PENDING_USERS_INQUIRY';
  }

  // Period / Date-range summary (last month, last year, this month, specific date/month/year)
  if (
    /\b(last\s+month|pichle\s+mahine|this\s+month|is\s+mahine|last\s+year|pichle\s+saal|this\s+year|is\s+saal|last\s+week|pichle\s+hafte|yesterday|january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\b20\d{2}\b)\b/i.test(
      lower,
    ) &&
    /\b(credit|debit|sale|sales|udhar|udhaar|jama|received|hisaab|hisab|summary|report|bikri|total|kitna|batao|tell|show|dikhao|amount|transactions?)\b/i.test(
      lower,
    )
  ) {
    return 'PERIOD_SUMMARY_INQUIRY';
  }

  // Today's credit, debit, sale, received & overall summary
  if (
    (/\b(aaj|today|todays|today's|overall)\b/i.test(lower) &&
      /\b(credit|debit|sale|sales|jama|received|get|got|overall|poora\s+hisaab|pura\s+hisab|summary|report|bikri|aaya|mila)\b/i.test(
        lower,
      )) ||
    (/\b(credit)\b/i.test(lower) && /\b(debit)\b/i.test(lower))
  ) {
    return 'TODAY_SUMMARY_INQUIRY';
  }

  // Today's total udhar inquiry
  if (/\b(aaj|today)\b.*\b(kitna|total)\b.*\b(udhar|udhaar)\b/i.test(lower)) {
    return 'TODAY_UDHAR_INQUIRY';
  }

  // Last payment inquiry
  if (/\b(pichli\s+baar|last\s+time|kab\s+paise|kab\s+diye|last\s+payment)\b/i.test(lower)) {
    return 'LAST_PAYMENT_INQUIRY';
  }

  // Customer balance inquiry
  if (/\b(kitna\s+baaki|kitna\s+baki|kitna\s+hisaab|kitna\s+hisab|balance\s+kitna|kitna\s+udhar\s+hai|baaki\s+hai|baki\s+hai)\b/i.test(lower)) {
    return 'BALANCE_INQUIRY';
  }

  // Customer promise-to-pay reply
  if (
    /\b(dunga|doonga|dungi|de\s+dunga|kar\s+dunga|tarikh\s+ko|tareekh\s+ko)\b/i.test(lower) &&
    /\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday|kal|parso|agle\s+mahine|mahine|tarikh|tareekh|hafte)\b/i.test(
      lower,
    )
  ) {
    return 'LOG_PROMISE';
  }

  // Payment received (Jama)
  if (/\b(jama|diye|diya|paid|payment|wapas|vapas|chukta)\b/i.test(lower)) {
    return 'RECORD_JAMA';
  }

  // Credit entry (Udhar)
  if (
    /\b(udhar|udhaar|likh|likho|khate|khata|naam)\b/i.test(lower) ||
    /\b\d+(\.\d+)?\s*(kilo|kg|litre|liter|ltr|packet|piece|rupaye|rupees|rs)\b/i.test(lower)
  ) {
    return 'RECORD_UDHAR';
  }

  return 'UNKNOWN';
}

function extractCustomerToken(cleaned: string): string | null {
  // Pattern 1: "<Name> ke naam" / "<Name> ka" / "<Name> ke" / "<Name> ko" / "<Name> ne"
  const postpositionMatch = cleaned.match(
    /^([a-zA-Z]{2,20})\s+(?:ke\s+naam|ke|ka|ki|ko|ne)\b/i,
  );
  if (postpositionMatch && !STOP_WORDS.has(postpositionMatch[1].toLowerCase())) {
    return postpositionMatch[1];
  }

  // Pattern 2: anywhere "<Name> ke naam" or "<Name> ka kitna" or "<Name> ne"
  const midMatch = cleaned.match(
    /\b([a-zA-Z]{2,20})\s+(?:ke\s+naam|ka\s+kitna|ne\s+pichli|ne\s+\d|ko\s+\d|ke\s+\d)/i,
  );
  if (midMatch && !STOP_WORDS.has(midMatch[1].toLowerCase())) {
    return midMatch[1];
  }

  // Fallback: first non-stopword alphabetic token
  const tokens = cleaned.replace(/[^a-zA-Z0-9\s]/g, ' ').split(/\s+/);
  for (const tok of tokens) {
    if (/^[a-zA-Z]{2,20}$/.test(tok) && !STOP_WORDS.has(tok.toLowerCase())) {
      return tok;
    }
  }
  return null;
}

function extractAmount(cleaned: string): number | undefined {
  // Explicit currency marker: "90 rupaye", "400 rs", "₹500"
  const explicit = cleaned.match(/(?:₹\s*|rs\.?\s*)(\d+(?:\.\d+)?)|\b(\d+(?:\.\d+)?)\s*(?:rupaye|rupee|rupees|rs)\b/i);
  if (explicit) {
    const val = Number(explicit[1] ?? explicit[2]);
    if (!Number.isNaN(val) && val > 0) return val;
  }

  // Standalone number NOT followed by a quantity unit (e.g., "Sajal ke 400 likho")
  const allNums = [...cleaned.matchAll(/\b(\d+(?:\.\d+)?)\b(?:\s+([a-zA-Z]+))?/g)];
  for (let i = allNums.length - 1; i >= 0; i--) {
    const val = Number(allNums[i][1]);
    const nextWord = (allNums[i][2] ?? '').toLowerCase();
    const isQtyUnit = ['kilo', 'kg', 'kilogram', 'gram', 'gm', 'g', 'litre', 'liter', 'ltr', 'l', 'packet', 'pkt', 'piece', 'pcs'].includes(
      nextWord,
    );
    if (!isQtyUnit && !Number.isNaN(val) && val > 0) {
      return val;
    }
  }

  return undefined;
}

function extractItems(cleaned: string, products: Product[]): ParsedItem[] {
  const items: ParsedItem[] = [];
  const qtyUnitItemRegex =
    /\b(\d+(?:\.\d+)?)\s*(kilo|kg|kilogram|gram|gm|g|litre|liter|ltr|l|packet|pkt|piece|pcs)\s+([a-zA-Z]+(?:\s+patti)?)/gi;

  let m: RegExpExecArray | null;
  while ((m = qtyUnitItemRegex.exec(cleaned)) !== null) {
    const quantity = Number(m[1]);
    const unit = normalizeUnit(m[2]);
    const rawName = m[3].trim();
    if (STOP_WORDS.has(rawName.toLowerCase())) continue;

    const prodMatch = matchProduct(rawName, products);
    items.push({
      rawName,
      productId: prodMatch.bestMatch?.entity.id,
      productName:
        prodMatch.action !== 'UNKNOWN' && prodMatch.bestMatch
          ? prodMatch.bestMatch.entity.name
          : rawName,
      quantity,
      unit,
      unitPrice:
        prodMatch.action !== 'UNKNOWN' && prodMatch.bestMatch
          ? prodMatch.bestMatch.entity.pricePerUnit
          : undefined,
      confidence: prodMatch.confidence,
      action: prodMatch.action,
      candidates: prodMatch.candidates,
    });
  }

  return items;
}

function detectPaymentType(cleaned: string, intent: IntentType): PaymentType {
  const lower = cleaned.toLowerCase();
  if (/\b(upi|gpay|phonepe|paytm|online)\b/i.test(lower)) return 'UPI';
  if (/\b(cash|nagad|nakad)\b/i.test(lower)) return 'CASH';
  return intent === 'RECORD_JAMA' ? 'CASH' : 'UDHAR';
}

/**
 * Main Voice-to-Intent Pipeline:
 * Raw Transcript -> Retraction/Fumble Fix -> Rule Extraction -> Phonetic Matching -> Confidence Gate -> Optional LLM Fallback
 */
export async function runSpeechPipeline(
  rawTranscript: string,
  options: PipelineOptions,
): Promise<{ parsed: ParsedIntent; trace: PipelineTrace }> {
  const safeRaw = (rawTranscript ?? '').trim();
  // Slang → canonical keywords first ("लौटाए" → "diye", "chadha do" → "udhar likho")
  const slangRes = canonicalizeSlang(safeRaw, options.slangLexicon);
  const slangReplacements = slangRes.replacements;
  // Send the slang-resolved text to the LLM too, so custom slang the model has never seen still works
  const llmInput = slangReplacements.length > 0 ? slangRes.text : safeRaw;
  const retractionRes = resolveRetractions(slangRes.text);
  const cleaned = retractionRes.cleaned;

  let intent = detectIntent(cleaned, Boolean(options.awaitingConfirmation));
  let customerMatch = null;
  let customerName: string | undefined;
  let items: ParsedItem[] = [];
  let amount = extractAmount(cleaned);
  let paymentType: PaymentType | undefined =
    intent === 'RECORD_UDHAR' || intent === 'RECORD_JAMA'
      ? detectPaymentType(cleaned, intent)
      : undefined;
  let usedLlmFallback = false;
  let llmModel: string | undefined;
  let llmJson = null;
  let queuedOfflineLlm = false;

  const online = options.isOnline ? options.isOnline() : true;
  const preferLlm = options.preferGroqTextToJson !== false;
  const shouldUseGroqPrimary =
    preferLlm &&
    online &&
    Boolean(options.llmFallback) &&
    safeRaw.length > 0 &&
    intent !== 'CONFIRM_YES' &&
    intent !== 'CONFIRM_NO';

  if (shouldUseGroqPrimary && options.llmFallback) {
    const groqOut = await options.llmFallback.extractStructuredIntent(llmInput, {
      customers: options.customers,
      products: options.products,
      conversation: options.conversation,
    });
    if (groqOut && groqOut.intent !== 'UNKNOWN') {
      usedLlmFallback = true;
      llmModel = options.llmFallback.model;
      llmJson = groqOut;
      intent = groqOut.intent;
      if (groqOut.customerName) {
        customerMatch = matchCustomer(groqOut.customerName, options.customers);
        customerName =
          customerMatch.action === 'AUTO_SELECT' && customerMatch.bestMatch
            ? customerMatch.bestMatch.entity.name
            : groqOut.customerName;
      }
      if (groqOut.items.length > 0) {
        items = groqOut.items.map((it) => {
          const pm = matchProduct(it.name, options.products);
          return {
            rawName: it.name,
            productId: pm.bestMatch?.entity.id,
            productName:
              pm.action !== 'UNKNOWN' && pm.bestMatch ? pm.bestMatch.entity.name : it.name,
            quantity: it.quantity,
            unit: normalizeUnit(it.unit),
            unitPrice:
              pm.action !== 'UNKNOWN' && pm.bestMatch ? pm.bestMatch.entity.pricePerUnit : undefined,
            confidence: pm.confidence,
            action: pm.action,
            candidates: pm.candidates,
          };
        });
      }
      if (typeof groqOut.amount === 'number' && groqOut.amount > 0) {
        amount = groqOut.amount;
      }
      if (groqOut.paymentType) {
        paymentType = groqOut.paymentType;
      }
    }
  }

  // Local/offline conversational continuity when LLM didn't run or returned UNKNOWN
  const conv = options.conversation;
  if (intent === 'UNKNOWN' && conv) {
    // Follow-up period query after a summary inquiry: e.g. "aur pichle mahine ka?"
    if (
      (conv.lastIntent === 'TODAY_SUMMARY_INQUIRY' ||
        conv.lastIntent === 'PERIOD_SUMMARY_INQUIRY' ||
        conv.lastIntent === 'TODAY_UDHAR_INQUIRY') &&
      /\b(last\s+month|pichle\s+mahine|this\s+month|is\s+mahine|last\s+year|pichle\s+saal|this\s+year|is\s+saal|last\s+week|pichle\s+hafte|yesterday|january|february|march|april|may|june|july|august|september|october|november|december|20\d{2})\b/i.test(
        cleaned,
      )
    ) {
      intent = 'PERIOD_SUMMARY_INQUIRY';
    } else if (
      conv.lastIntent === 'BALANCE_INQUIRY' &&
      isFollowUpQueryWithoutKeyword(cleaned)
    ) {
      const followUpToken = extractCustomerToken(
        cleaned.replace(/^(?:aur|and|what about|how about|ab|phir|fir)\s+/i, ''),
      );
      if (followUpToken) {
        intent = 'BALANCE_INQUIRY';
        customerMatch = matchCustomer(followUpToken, options.customers);
        customerName =
          customerMatch.action === 'AUTO_SELECT' && customerMatch.bestMatch
            ? customerMatch.bestMatch.entity.name
            : followUpToken;
      }
    } else if (
      conv.pendingDraft &&
      (conv.pendingDraft.intent === 'RECORD_UDHAR' || conv.pendingDraft.intent === 'RECORD_JAMA') &&
      amount &&
      amount > 0
    ) {
      // Mid-draft amount correction: e.g., "nahi 400 karo"
      intent = conv.pendingDraft.intent;
      paymentType = conv.pendingDraft.paymentType ?? (intent === 'RECORD_JAMA' ? 'CASH' : 'UDHAR');
      if (conv.pendingDraft.customerName) {
        customerMatch = matchCustomer(conv.pendingDraft.customerName, options.customers);
        customerName =
          customerMatch.action === 'AUTO_SELECT' && customerMatch.bestMatch
            ? customerMatch.bestMatch.entity.name
            : conv.pendingDraft.customerName;
      }
    }
  }

  const needsCustomer =
    intent === 'RECORD_UDHAR' ||
    intent === 'RECORD_JAMA' ||
    intent === 'BALANCE_INQUIRY' ||
    intent === 'LAST_PAYMENT_INQUIRY';

  if (needsCustomer && !customerMatch) {
        // Check pronoun coreference first ("usne 100 diye", "uska kitna baki hai")
        if (COREF_PRONOUN_REGEX.test(safeRaw) && conv?.activeCustomerName) {
          customerMatch = matchCustomer(conv.activeCustomerName, options.customers);
          customerName =
            customerMatch.action === 'AUTO_SELECT' && customerMatch.bestMatch
              ? customerMatch.bestMatch.entity.name
              : conv.activeCustomerName;
        } else {
          const token = extractCustomerToken(cleaned);
          if (token && !COREF_PRONOUN_REGEX.test(token)) {
            customerMatch = matchCustomer(token, options.customers);
            if (customerMatch.action === 'AUTO_SELECT' && customerMatch.bestMatch) {
              customerName = customerMatch.bestMatch.entity.name;
            } else {
              customerName = token;
            }
          } else if (conv?.pendingDraft?.customerName) {
            customerMatch = matchCustomer(conv.pendingDraft.customerName, options.customers);
            customerName =
              customerMatch.action === 'AUTO_SELECT' && customerMatch.bestMatch
                ? customerMatch.bestMatch.entity.name
                : conv.pendingDraft.customerName;
          } else if (conv?.activeCustomerName) {
            customerMatch = matchCustomer(conv.activeCustomerName, options.customers);
            customerName =
              customerMatch.action === 'AUTO_SELECT' && customerMatch.bestMatch
                ? customerMatch.bestMatch.entity.name
                : conv.activeCustomerName;
          }
        }
      }

      if (intent === 'RECORD_UDHAR') {
        if (items.length === 0) {
          items = extractItems(cleaned, options.products);
        }
        // Auto-calculate amount from matched product prices if not explicitly spoken
        if (!amount && items.length > 0) {
          const calc = items.reduce((sum, it) => {
            if (it.unitPrice) return sum + it.unitPrice * it.quantity;
            return sum;
          }, 0);
          if (calc > 0) amount = Math.round(calc);
        }
      }

      // Decide overall confidence & action
      let overallConfidence = 0.95;
      let action: ConfidenceAction = 'AUTO_SELECT';
      let disambiguationPrompt: string | undefined;

      if (intent === 'UNKNOWN') {
        overallConfidence = 0.2;
        action = 'UNKNOWN';
      } else if (needsCustomer) {
        if (!customerMatch) {
          overallConfidence = 0.3;
          action = 'UNKNOWN';
          disambiguationPrompt = 'Customer ka naam samajh nahi aaya. Kripya dubara bolein.';
        } else {
          overallConfidence = customerMatch.confidence;
          action = customerMatch.action;
          disambiguationPrompt = customerMatch.disambiguationPrompt;
        }

        // Check product disambiguation ONLY if we have products in catalog and there's a close ambiguity (50-85%)
        // If an item isn't in the stock catalog yet, allow recording it by spoken name and ask for amount if missing!
        if (action === 'AUTO_SELECT' && items.length > 0 && options.products.length > 0) {
          const ambigItem = items.find((i) => i.action === 'DISAMBIGUATE');
          if (ambigItem) {
            overallConfidence = Math.min(overallConfidence, ambigItem.confidence);
            action = ambigItem.action;
            disambiguationPrompt =
              ambigItem.candidates && ambigItem.candidates.length >= 2
                ? `Kya aapko ${ambigItem.candidates[0].entity.name} likhna hai, ya ${ambigItem.candidates[1].entity.name}?`
                : `"${ambigItem.rawName}" item clear bolein?`;
          }
        }

        // Check missing amount for transaction -> ask shopkeeper for the amount to add
        if (
          (intent === 'RECORD_UDHAR' || intent === 'RECORD_JAMA') &&
          action === 'AUTO_SELECT' &&
          (!amount || amount <= 0)
        ) {
          const itemSummary =
            items.length > 0
              ? items.map((it) => `${it.quantity} ${it.unit} ${it.productName}`).join(', ')
              : '';
          disambiguationPrompt = itemSummary
            ? `${customerName ?? 'Customer'} ke ${itemSummary} ke kitne rupaye likhne hain?`
            : `${customerName ?? 'Customer'} ke kitne rupaye ${intent === 'RECORD_JAMA' ? 'jama' : 'udhar'} likhne hain?`;
        }
      }

      // LLM Fallback when rule-based + phonetic matching fails completely
      if (action === 'UNKNOWN' && intent === 'UNKNOWN' && safeRaw.length > 0) {
        if (!online) {
          queuedOfflineLlm = true;
          options.onQueueOfflineLlm?.(safeRaw);
          disambiguationPrompt =
            'Internet band hai (Offline Mode). Local phonetic match nahi mila — request queue kar di gayi hai, kripya saaf bolein.';
        } else if (options.llmFallback && !usedLlmFallback) {
          const llmRes = await options.llmFallback.extractStructuredIntent(llmInput, {
            customers: options.customers,
            products: options.products,
            conversation: options.conversation,
          });
          if (llmRes && llmRes.intent !== 'UNKNOWN') {
            usedLlmFallback = true;
            llmModel = options.llmFallback.model;
            llmJson = llmRes;
            intent = llmRes.intent;
            if (llmRes.customerName) {
              customerMatch = matchCustomer(llmRes.customerName, options.customers);
              customerName = customerMatch.bestMatch?.entity.name ?? llmRes.customerName;
              action = customerMatch.action;
              overallConfidence = customerMatch.confidence;
            }
            if (llmRes.amount) amount = llmRes.amount;
            if (llmRes.paymentType) paymentType = llmRes.paymentType;
          }
        }
      }

      const isTransactionIntent = intent === 'RECORD_UDHAR' || intent === 'RECORD_JAMA';
      const needsProfileCreation =
        isTransactionIntent && customerMatch !== null && customerMatch.action === 'UNKNOWN';
      const needsAmount =
        isTransactionIntent &&
        !needsProfileCreation &&
        action === 'AUTO_SELECT' &&
        (!amount || amount <= 0);
      const hasDuplicateNames =
        customerMatch !== null &&
        customerMatch.action === 'DISAMBIGUATE' &&
        customerMatch.candidates.length >= 2 &&
        customerMatch.candidates[1].score >= 0.88;

      const parsed: ParsedIntent = {
        intent,
        rawTranscript: safeRaw,
        cleanedTranscript: cleaned,
        retractions: retractionRes.retractions,
        slangReplacements,
        customerMatch,
        customerName,
        items,
        quantity: items[0]?.quantity,
        unit: items[0]?.unit,
        amount,
        paymentType,
        promiseText: intent === 'LOG_PROMISE' ? normalizeScript(safeRaw) : undefined,
        overallConfidence,
        action,
        needsProfileCreation,
        needsAmount,
        hasDuplicateNames,
        disambiguationPrompt,
        usedLlmFallback,
        llmModel,
        llmJson,
        queuedOfflineLlm,
      };

      // Build PipelineTrace for the live on-screen visualizer
      let spokenText = '';
      let ttsStatus: PipelineTrace['ttsConfirmation']['status'] = 'ANSWERED';

      if (queuedOfflineLlm) {
        spokenText = disambiguationPrompt ?? 'Offline mode: queued.';
        ttsStatus = 'QUEUED_OFFLINE';
      } else if (needsAmount) {
        spokenText = disambiguationPrompt ?? 'Kitne rupaye likhne hain?';
        ttsStatus = 'NEEDS_CLARIFICATION';
      } else if (action === 'DISAMBIGUATE') {
        spokenText = disambiguationPrompt ?? 'Kripya naam clear bolein.';
        ttsStatus = 'DISAMBIGUATING';
      } else if (action === 'UNKNOWN') {
        spokenText = disambiguationPrompt ?? 'Samajh nahi aaya, kripya dubara bolein.';
        ttsStatus = 'NEEDS_CLARIFICATION';
      } else if (parsed.intent === 'RECORD_UDHAR' || parsed.intent === 'RECORD_JAMA') {
        spokenText = buildConfirmationPrompt(parsed);
        ttsStatus = 'AWAITING_CONFIRMATION';
      } else if (parsed.intent === 'CONFIRM_YES') {
        spokenText = 'Entry khate mein darj kar di gayi hai.';
        ttsStatus = 'CONFIRMED';
      } else if (parsed.intent === 'CONFIRM_NO') {
        spokenText = 'Theek hai, entry cancel kar di gayi hai.';
        ttsStatus = 'REJECTED';
      } else {
        spokenText = 'Query process ho gayi hai.';
        ttsStatus = 'ANSWERED';
      }

      const trace: PipelineTrace = {
        id: `trace_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        rawTranscript: safeRaw,
        fumbleFix: {
          cleanedTranscript: cleaned,
          retractions: retractionRes.retractions,
          slangReplacements,
          customerMatchSummary: customerMatch
            ? `${customerMatch.query} -> ${customerMatch.bestMatch?.entity.name ?? 'None'} (${Math.round(
              customerMatch.confidence * 100,
            )}%)`
            : 'N/A',
          itemMatchSummary:
            items.length > 0
              ? items
                .map(
                  (i) =>
                    `${i.quantity} ${i.unit} ${i.rawName} -> ${i.productName} (${Math.round(
                      i.confidence * 100,
                    )}%)`,
                )
                .join(', ')
              : 'N/A',
          confidence: Math.round(overallConfidence * 100),
          action,
          usedLlmFallback,
          llmModel,
          llmJson,
          queuedOfflineLlm,
        },
        ledgerHash:
          parsed.intent === 'RECORD_UDHAR' || parsed.intent === 'RECORD_JAMA'
            ? 'PENDING_CONFIRMATION'
            : 'QUERY_ONLY',
        ttsConfirmation: {
          spokenText,
          status: ttsStatus,
        },
      };

      return { parsed, trace };
    }
