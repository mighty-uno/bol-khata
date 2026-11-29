import type {
  ConversationContext,
  Customer,
  LLMStructuredOutput,
  Product,
  SupportedLang,
} from '../types/domain';

export interface GroqSpeechAnalysis {
  correctedTranscript: string;
  /** Transcript written in the true native script of the detected language (e.g. हिन्दी, বাংলা, தமிழ், मराठी) */
  nativeTranscript: string;
  /** Transcript written in clean English / Roman letters (e.g. "Ami tomake bhalobashi", "Meri kirana ki dukaan hai") */
  romanTranscript: string;
  language: string;
  languageCode: SupportedLang;
  dialect: string;
  /** Polite confirmation question phrased in the speaker's EXACT detected dialect */
  confirmationPrompt: string;
  /** Polite prompt asking for store/owner/phone registration details in the EXACT same dialect */
  registrationPrompt: string;
  confidence: number;
}

export interface GroqRegistrationExtraction {
  shopName: string | null;
  ownerName: string | null;
  phone: string | null;
  cityOrArea: string | null;
}

const SPEECH_ANALYSIS_SCHEMA = {
  name: 'bol_khata_speech_analysis',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      correctedTranscript: { type: 'string' },
      nativeTranscript: { type: 'string' },
      romanTranscript: { type: 'string' },
      language: { type: 'string' },
      languageCode: {
        type: 'string',
        enum: ['hi-IN', 'en-IN', 'mr-IN', 'ta-IN', 'bn-IN'],
      },
      dialect: { type: 'string' },
      confirmationPrompt: { type: 'string' },
      registrationPrompt: { type: 'string' },
      confidence: { type: 'number' },
    },
    required: [
      'correctedTranscript',
      'nativeTranscript',
      'romanTranscript',
      'language',
      'languageCode',
      'dialect',
      'confirmationPrompt',
      'registrationPrompt',
      'confidence',
    ],
  },
};

export interface GroqUserProfileExtraction {
  name: string | null;
  phone: string | null;
  fatherOrSpouseName: string | null;
  addressOrLandmark: string | null;
  identifierTag: string | null;
}

const USER_PROFILE_EXTRACT_SCHEMA = {
  name: 'bol_khata_user_profile',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      name: { type: ['string', 'null'] },
      phone: { type: ['string', 'null'] },
      fatherOrSpouseName: { type: ['string', 'null'] },
      addressOrLandmark: { type: ['string', 'null'] },
      identifierTag: { type: ['string', 'null'] },
    },
    required: ['name', 'phone', 'fatherOrSpouseName', 'addressOrLandmark', 'identifierTag'],
  },
};

const REGISTRATION_EXTRACT_SCHEMA = {
  name: 'bol_khata_store_registration',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      shopName: { type: ['string', 'null'] },
      ownerName: { type: ['string', 'null'] },
      phone: { type: ['string', 'null'] },
      cityOrArea: { type: ['string', 'null'] },
    },
    required: ['shopName', 'ownerName', 'phone', 'cityOrArea'],
  },
};

export interface LLMExtractionContext {
  customers?: Customer[];
  products?: Product[];
  /** Multi-turn conversation state & history so Groq never loses context across turns */
  conversation?: ConversationContext;
}

export interface LLMFallbackProvider {
  readonly model: string;
  extractStructuredIntent(
    transcript: string,
    context?: LLMExtractionContext,
  ): Promise<LLMStructuredOutput | null>;
}

export const GROQ_GPT_OSS_20B_MODEL = 'openai/gpt-oss-20b';

export const BOL_KHATA_JSON_SCHEMA = {
  name: 'bol_khata_transaction',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      intent: {
        type: 'string',
        enum: [
          'RECORD_UDHAR',
          'RECORD_JAMA',
          'BALANCE_INQUIRY',
          'TODAY_UDHAR_INQUIRY',
          'TODAY_SUMMARY_INQUIRY',
          'PERIOD_SUMMARY_INQUIRY',
          'PENDING_USERS_INQUIRY',
          'LAST_PAYMENT_INQUIRY',
          'CUSTOMER_SELF_INQUIRY',
          'APPROVE_REMINDER',
          'LOG_PROMISE',
          'CONFIRM_YES',
          'CONFIRM_NO',
          'UNKNOWN',
        ],
      },
      customerName: {
        type: ['string', 'null'],
      },
      items: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            name: { type: 'string' },
            quantity: { type: 'number' },
            unit: { type: 'string' },
          },
          required: ['name', 'quantity', 'unit'],
        },
      },
      quantity: {
        type: ['number', 'null'],
      },
      unit: {
        type: ['string', 'null'],
      },
      amount: {
        type: ['number', 'null'],
      },
      paymentType: {
        type: ['string', 'null'],
        enum: ['UDHAR', 'CASH', 'UPI', null],
      },
    },
    required: ['intent', 'customerName', 'items', 'quantity', 'unit', 'amount', 'paymentType'],
  },
};

export function buildGroqSystemPrompt(context?: LLMExtractionContext): string {
  const customerList = context?.customers?.map((c) => c.name).join(', ') || 'Sajal, Sujal, Vikas, Ramesh, Zoya, Karthik';
  const productList =
    context?.products?.map((p) => `${p.name} (₹${p.pricePerUnit}/${p.unit})`).join(', ') ||
    'Chini, Atta, Chawal, Tel, Dal, Chai Patti, Doodh';

  const conv = context?.conversation;
  const contextLines: string[] = [];
  if (conv?.activeCustomerName) {
    contextLines.push(`- Active customer in current conversation: "${conv.activeCustomerName}".`);
  }
  if (conv?.lastIntent) {
    contextLines.push(`- Previous intent in conversation: ${conv.lastIntent}.`);
  }
  if (conv?.lockedLang) {
    contextLines.push(
      `- Shopkeeper locked language: ${conv.lockedLang}${conv.lockedDialect ? ` (${conv.lockedDialect})` : ''}.`,
    );
  }
  if (conv?.pendingDraft) {
    const d = conv.pendingDraft;
    contextLines.push(
      `- Active pending draft awaiting confirmation/edit: intent=${d.intent}, customer=${d.customerName ?? 'null'}, amount=${d.amount ?? 'null'}, paymentType=${d.paymentType ?? 'null'}, items=${JSON.stringify(d.items ?? [])}, needsAmount=${Boolean(d.needsAmount)}.`,
    );
  }

  return [
    'You are the strict Text-to-JSON transaction parser for Bol Khata, an Indian Kirana voice ledger.',
    'Shopkeepers speak in Hindi, Hinglish, Bhojpuri, Marathi, Tamil, Bengali, or Indian English, often with mid-sentence self-corrections ("nahi", "matlab", "sorry", "galti se", "cancel") and multi-turn follow-ups.',
    'Rules:',
    '1. Always honor the final corrected value when a mid-sentence retraction occurs (e.g. "500... nahi 400 rupaye" -> amount: 400; "2 kilo... nahi 3 kilo chini" -> quantity: 3).',
    '2. Record credit given as RECORD_UDHAR (paymentType: "UDHAR") and money received as RECORD_JAMA (paymentType: "CASH" or "UPI"). Use TODAY_SUMMARY_INQUIRY for today\'s credit/debit/sale/overall summary, PERIOD_SUMMARY_INQUIRY for last month, last year, specific month/year, or specific dates, and PENDING_USERS_INQUIRY for a list of users with pending receivables.',
    '3. Keep ambiguous or misspelled customer names faithful to what was heard if unsure between two customers (e.g. "Sejal" stays "Sejal" so local disambiguation triggers).',
    `4. Known shop customers: [${customerList}].`,
    `5. Known shop products: [${productList}]. If amount is omitted but item quantity is given, calculate amount from unit price if known, otherwise null.`,
    '6. MULTI-TURN CONTEXT & COREFERENCE: Use the conversation history and active context below to resolve pronouns ("usne", "uska", "uske", "unke", "unhone", "wo", "he", "she", "him", "her", "same", "उसने", "उनका", "ওর", "அவர்", "त्याने") to the active customer.',
    '7. FOLLOW-UP & DRAFT EDITS: If the user asks a short follow-up (e.g. after checking Ramesh\'s balance they say "aur Suresh ka?" -> BALANCE_INQUIRY for Suresh; or "usne 100 diye" -> RECORD_JAMA for Ramesh ₹100; or after today\'s summary they say "aur pichle mahine ka?" -> PERIOD_SUMMARY_INQUIRY), preserve the conversational context. If an active pending draft exists and the user modifies one field (e.g. "nahi 400 karo", "udhar nahi jama tha", "naam Suresh tha"), return the FULL updated draft merging unchanged fields from the pending draft.',
    ...(contextLines.length > 0 ? ['Current Conversation Context:', ...contextLines] : []),
    '8. Output ONLY valid JSON conforming strictly to the provided schema.',
  ].join('\n');
}

export interface GroqProviderOptions {
  /** Defaults to Vite server proxy '/api/groq-extract' (keeps LLM_API_KEY server-side) */
  endpointUrl?: string;
  /** Optional API key if calling https://api.groq.com/openai/v1/chat/completions directly */
  apiKey?: string;
  /** Defaults to 'openai/gpt-oss-20b' */
  model?: string;
  /** Optional fetch override for unit tests */
  fetchFn?: typeof fetch;
}

/**
 * Groq GPT-OSS 20B Text-to-JSON Transaction Extractor (`openai/gpt-oss-20b`).
 * Uses Groq's OpenAI-compatible Chat Completions API with strict `json_schema` structured outputs.
 */
export class GroqGptOssProvider implements LLMFallbackProvider {
  readonly model: string;
  private endpointUrl: string;
  private apiKey: string | null;
  private fetchFn: typeof fetch;

  constructor(options?: GroqProviderOptions) {
    this.model = options?.model ?? GROQ_GPT_OSS_20B_MODEL;
    this.apiKey = options?.apiKey ?? null;
    this.endpointUrl =
      options?.endpointUrl ??
      (this.apiKey ? 'https://api.groq.com/openai/v1/chat/completions' : '/api/groq-extract');
    this.fetchFn = options?.fetchFn ?? fetch.bind(globalThis);
  }

  async extractStructuredIntent(
    transcript: string,
    context?: LLMExtractionContext,
  ): Promise<LLMStructuredOutput | null> {
    const clean = transcript.trim();
    if (!clean) return null;

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (this.apiKey) {
        headers['Authorization'] = `Bearer ${this.apiKey}`;
      }

      const historyMessages = (context?.conversation?.history ?? [])
        .slice(-8)
        .filter((turn) => turn.content.trim().length > 0)
        .map((turn) => ({
          role: turn.role,
          content: turn.content,
        }));

      const body = {
        model: this.model,
        temperature: 0,
        messages: [
          {
            role: 'system',
            content: buildGroqSystemPrompt(context),
          },
          ...historyMessages,
          {
            role: 'user',
            content: clean,
          },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: BOL_KHATA_JSON_SCHEMA,
        },
      };

      const res = await this.fetchFn(this.endpointUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });

      if (!res.ok) return null;

      const payload = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawContent = payload.choices?.[0]?.message?.content;
      if (!rawContent) return null;

      const parsed = JSON.parse(rawContent) as Partial<LLMStructuredOutput>;
      if (!parsed.intent) return null;

      return {
        intent: parsed.intent,
        customerName: parsed.customerName ?? null,
        items: Array.isArray(parsed.items) ? parsed.items : [],
        quantity: typeof parsed.quantity === 'number' ? parsed.quantity : null,
        unit: parsed.unit ?? null,
        amount: typeof parsed.amount === 'number' ? parsed.amount : null,
        paymentType: parsed.paymentType ?? null,
      };
    } catch {
      return null;
    }
  }

  /**
   * Uses Groq `openai/gpt-oss-20b` to semantically repair noisy ASR transcripts
   * (e.g., "kiran ki dukan" -> "kirana ki dukan") and identify the true Indian
   * language & regional dialect without hardcoded regex patches.
   */
  async analyzeSpeechAndDialect(transcript: string): Promise<GroqSpeechAnalysis | null> {
    const clean = transcript.trim();
    if (!clean) return null;

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (this.apiKey) {
        headers['Authorization'] = `Bearer ${this.apiKey}`;
      }

      const body = {
        model: this.model,
        temperature: 0,
        messages: [
          {
            role: 'system',
            content: [
              'You are an Indian speech understanding engine for Bol Khata, a Kirana shop voice ledger.',
              'CRITICAL: The browser ASR runs in `hi-IN` mode, so it frequently transcribes Bengali, Tamil, Marathi, Bhojpuri, Gujarati, Punjabi, etc. PHONETICALLY IN DEVANAGARI SCRIPT (for example, Bengali "आमी तोमार भालोबाशी" or "आमार कोतो टाका बाकी आछे", Tamil "वणक्कम एवलो बाकी इरुक्कु", Marathi "माझं किती बाकी आहे").',
              'NEVER assume the language is Hindi just because the transcript uses Devanagari script! Always identify the language and dialect strictly from the SPOKEN WORDS, VOCABULARY, and GRAMMAR.',
              'Given a raw browser speech-to-text transcript:',
              '1. Semantically correct obvious Kirana/shop ASR errors in context (e.g., "kiran ki dukan" -> "kirana ki dukan") while preserving real customer names and intent.',
              '2. Provide BOTH `nativeTranscript` (in the TRUE native script of the detected language — e.g., Bengali script "আমি তোমাকে ভালোবাসি", Devanagari "मेरी किराना की दुकान है", Tamil "எவ்வளவு பாக்கி உள்ளது", Marathi "माझं किती बाकी आहे") AND `romanTranscript` (clean English/Roman transliteration — e.g., "Ami tomake bhalobashi", "Meri kirana ki dukaan hai").',
              '3. Identify the true spoken language, closest SupportedLang code (hi-IN, en-IN, mr-IN, ta-IN, bn-IN), and regional dialect (e.g., "Bengali", "Banglish", "Marathi", "Bhojpuri / Purvanchali", "Tamil", "Tanglish", "Hinglish", "Indian English").',
              '4. Write `confirmationPrompt`: a short, friendly, natural confirmation question asking if this detected language/dialect is correct, written in the EXACT SAME DIALECT the user spoke (e.g., Bengali: "Apni Bangla bolchen, eta ki thik ache? Haan ba Naa bolun.", Bhojpuri: "Raua Bhojpuri bolat bani, ka ee sahi ba? Haan ya Naa boli.", Marathi: "Tumchi bhasha Marathi aahe, he barobar aahe ka?").',
              '5. Write `registrationPrompt`: a short, warm prompt in the EXACT SAME DIALECT asking the shopkeeper for their store name, owner name, and mobile number to register their khata (e.g., Bengali: "Apnar dokaner naam, apnar naam ar mobile number bolun.", Bhojpuri: "Apan dukaan ke naam, apan naam aur mobile number batayi.", Marathi: "Tumchya dukanache naav, tumche naav ani mobile number sanga.").',
              '6. Return ONLY strict JSON matching the schema.',
            ].join('\n'),
          },
          {
            role: 'user',
            content: clean,
          },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: SPEECH_ANALYSIS_SCHEMA,
        },
      };

      const res = await this.fetchFn(this.endpointUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });

      if (!res.ok) return null;
      const payload = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawContent = payload.choices?.[0]?.message?.content;
      if (!rawContent) return null;

      const parsed = JSON.parse(rawContent) as Partial<GroqSpeechAnalysis>;
      if (!parsed.correctedTranscript || !parsed.languageCode) return null;

      return {
        correctedTranscript: parsed.correctedTranscript.trim(),
        nativeTranscript: parsed.nativeTranscript?.trim() || parsed.correctedTranscript.trim(),
        romanTranscript: parsed.romanTranscript?.trim() || parsed.correctedTranscript.trim(),
        language: parsed.language ?? 'Hindi / Hinglish',
        languageCode: parsed.languageCode,
        dialect: parsed.dialect ?? 'Hinglish',
        confirmationPrompt:
          parsed.confirmationPrompt?.trim() ||
          `Humne aapki bhasha ${parsed.language ?? 'Hindi'} pehchani hai. Kya yeh sahi hai?`,
        registrationPrompt:
          parsed.registrationPrompt?.trim() ||
          'Apni dukaan ka naam, apna naam aur mobile number batayein.',
        confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0.92,
      };
    } catch {
      return null;
    }
  }

  /**
   * Extracts store registration details (shopName, ownerName, phone, cityOrArea)
   * from natural voice speech in the user's selected language using Groq `openai/gpt-oss-20b`.
   */
  async extractRegistrationDetails(
    transcript: string,
    selectedLang: SupportedLang = 'hi-IN',
  ): Promise<GroqRegistrationExtraction | null> {
    const clean = transcript.trim();
    if (!clean) return null;

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (this.apiKey) {
        headers['Authorization'] = `Bearer ${this.apiKey}`;
      }

      const body = {
        model: this.model,
        temperature: 0,
        messages: [
          {
            role: 'system',
            content: `Extract Indian Kirana store registration details from spoken text (user's selected language: ${selectedLang}) into strict JSON: shopName, ownerName, phone (digits only), cityOrArea. Keep names clean and faithful to the user's selected language (${selectedLang}). Return null for any field not mentioned.`,
          },
          {
            role: 'user',
            content: clean,
          },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: REGISTRATION_EXTRACT_SCHEMA,
        },
      };

      const res = await this.fetchFn(this.endpointUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });

      if (!res.ok) return null;
      const payload = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawContent = payload.choices?.[0]?.message?.content;
      if (!rawContent) return null;

      const parsed = JSON.parse(rawContent) as Partial<GroqRegistrationExtraction>;
      return {
        shopName: parsed.shopName ?? null,
        ownerName: parsed.ownerName ?? null,
        phone: parsed.phone ? parsed.phone.replace(/\D/g, '') : null,
        cityOrArea: parsed.cityOrArea ?? null,
      };
    } catch {
      return null;
    }
  }

  /**
   * Extracts customer profile fields (name, father/spouse name, address/landmark,
   * identifier tag, optional phone) from spoken Hindi/Hinglish/regional dialect text.
   */
  async extractUserProfileDetails(transcript: string): Promise<GroqUserProfileExtraction | null> {
    const clean = transcript.trim();
    if (!clean) return null;

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (this.apiKey) {
        headers['Authorization'] = `Bearer ${this.apiKey}`;
      }

      const body = {
        model: this.model,
        temperature: 0,
        messages: [
          {
            role: 'system',
            content:
              'Extract Indian Kirana customer profile details from spoken Hindi/Hinglish/regional dialect text into strict JSON: name, phone (digits only or null), fatherOrSpouseName (e.g. "S/o Ramprasad"), addressOrLandmark (e.g. "Gali No. 4, Mandir ke paas"), identifierTag (e.g. "Auto Wale", "Chai Dukaan"). Return null for any field not mentioned.',
          },
          {
            role: 'user',
            content: clean,
          },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: USER_PROFILE_EXTRACT_SCHEMA,
        },
      };

      const res = await this.fetchFn(this.endpointUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });

      if (!res.ok) return null;
      const payload = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawContent = payload.choices?.[0]?.message?.content;
      if (!rawContent) return null;

      const parsed = JSON.parse(rawContent) as Partial<GroqUserProfileExtraction>;
      return {
        name: parsed.name ?? null,
        phone: parsed.phone ? parsed.phone.replace(/\D/g, '') : null,
        fatherOrSpouseName: parsed.fatherOrSpouseName ?? null,
        addressOrLandmark: parsed.addressOrLandmark ?? null,
        identifierTag: parsed.identifierTag ?? null,
      };
    } catch {
      return null;
    }
  }
}

/** Backwards-compatible alias */
export { GroqGptOssProvider as HttpLLMFallbackProvider };
