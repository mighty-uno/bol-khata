export type SupportedLang = 'hi-IN' | 'en-IN' | 'mr-IN' | 'ta-IN' | 'bn-IN';

export interface StoreProfile {
  id: string;
  shopName: string;
  ownerName: string;
  phone: string;
  cityOrArea?: string;
  detectedLanguage: SupportedLang;
  detectedDialect: string;
  sampleUtterance?: string;
  registeredAt: string;
}

export interface UserProfile {
  id: string;
  name: string;
  phone: string;
  /** Identification fields to distinguish multiple customers with the same name */
  fatherOrSpouseName?: string;
  addressOrLandmark?: string;
  identifierTag?: string; // e.g., "Station Road", "Auto wale", "S/o Mohan"
  preferredLang: SupportedLang;
  optInReminders: boolean;
  pin: string; // 4-digit PIN for Customer View
  qrToken: string; // QR token for Customer View
  promisedPayDate: string | null; // YYYY-MM-DD
  lastPromiseText: string | null;
  createdAt?: string;
}

/** Alias kept for backwards compatibility across engines */
export type Customer = UserProfile;

export interface Product {
  id: string;
  name: string;
  aliases: string[];
  unit: string;
  pricePerUnit: number;
  stockQty: number;
  lowStockThreshold: number;
}

export interface LedgerItem {
  productId?: string;
  productName: string;
  quantity: number;
  unit: string;
  lineTotal?: number;
}

export type TransactionType = 'UDHAR' | 'JAMA';
export type PaymentType = 'UDHAR' | 'CASH' | 'UPI';

export interface LedgerEntry {
  id: string;
  index: number;
  timestamp: string; // ISO string
  customerId: string;
  customerName: string;
  type: TransactionType;
  items: LedgerItem[];
  amount: number;
  paymentType: PaymentType;
  rawTranscript: string;
  prevHash: string;
  hash: string;
}

export type IntentType =
  | 'RECORD_UDHAR'
  | 'RECORD_JAMA'
  | 'BALANCE_INQUIRY'
  | 'TODAY_UDHAR_INQUIRY'
  | 'TODAY_SUMMARY_INQUIRY'
  | 'PERIOD_SUMMARY_INQUIRY'
  | 'PENDING_USERS_INQUIRY'
  | 'LAST_PAYMENT_INQUIRY'
  | 'CUSTOMER_SELF_INQUIRY'
  | 'APPROVE_REMINDER'
  | 'LOG_PROMISE'
  | 'CONFIRM_YES'
  | 'CONFIRM_NO'
  | 'UNKNOWN';

export interface ConversationTurn {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  customerName?: string;
  intent?: IntentType;
}

export interface ConversationContext {
  /** Recent chronological user/assistant turns so the LLM never loses context */
  history: ConversationTurn[];
  /** Most recently discussed or transacted customer for pronoun resolution ("usne", "uska", "wo") */
  activeCustomerName?: string | null;
  /** Current pending draft awaiting confirmation, amount, or user correction ("nahi 400 karo") */
  pendingDraft?: {
    intent: IntentType;
    customerName?: string;
    amount?: number;
    items?: Array<{ name: string; quantity: number; unit: string }>;
    paymentType?: PaymentType;
    needsAmount?: boolean;
  } | null;
  /** Most recent intent executed (helps resolve follow-ups like "aur pichle mahine ka?") */
  lastIntent?: IntentType | null;
  /** Locked shopkeeper language & dialect */
  lockedLang?: SupportedLang;
  lockedDialect?: string;
}

export type ConfidenceAction = 'AUTO_SELECT' | 'DISAMBIGUATE' | 'UNKNOWN';

export interface EntityCandidate<T> {
  entity: T;
  score: number; // 0 to 1
  phoneticKey: string;
  matchedTerm: string;
}

export interface FumbleMatchResult<T> {
  query: string;
  normalizedQuery: string;
  action: ConfidenceAction;
  bestMatch: EntityCandidate<T> | null;
  candidates: EntityCandidate<T>[];
  confidence: number; // 0 to 1
  disambiguationPrompt?: string;
}

export interface RetractionEvent {
  keyword: string;
  retractedFragment: string;
  replacementFragment: string;
}

export interface RetractionResult {
  original: string;
  cleaned: string;
  retractions: RetractionEvent[];
}

export interface ParsedItem {
  rawName: string;
  productId?: string;
  productName: string;
  quantity: number;
  unit: string;
  unitPrice?: number;
  confidence: number;
  action: ConfidenceAction;
  candidates?: EntityCandidate<Product>[];
}

/** A slang phrase rewritten to a canonical keyword (see engine/slangLexicon.ts) */
export interface SlangReplacementEvent {
  phrase: string;
  canonical: string;
  meaning: 'JAMA' | 'UDHAR' | 'BALANCE' | 'CUSTOM';
  lang: string;
  source: 'builtin' | 'custom';
}

export interface ParsedIntent {
  intent: IntentType;
  rawTranscript: string;
  cleanedTranscript: string;
  retractions: RetractionEvent[];
  slangReplacements?: SlangReplacementEvent[];
  customerMatch: FumbleMatchResult<Customer> | null;
  customerName?: string;
  items: ParsedItem[];
  quantity?: number;
  unit?: string;
  amount?: number;
  paymentType?: PaymentType;
  promiseText?: string;
  overallConfidence: number;
  action: ConfidenceAction;
  needsProfileCreation?: boolean;
  needsAmount?: boolean;
  hasDuplicateNames?: boolean;
  disambiguationPrompt?: string;
  usedLlmFallback: boolean;
  llmModel?: string;
  llmJson?: LLMStructuredOutput | null;
  queuedOfflineLlm?: boolean;
}

export interface PipelineTrace {
  id: string;
  timestamp: string;
  rawTranscript: string;
  fumbleFix: {
    cleanedTranscript: string;
    retractions: RetractionEvent[];
    slangReplacements?: SlangReplacementEvent[];
    customerMatchSummary: string;
    itemMatchSummary: string;
    confidence: number;
    action: ConfidenceAction;
    usedLlmFallback: boolean;
    llmModel?: string;
    llmJson?: LLMStructuredOutput | null;
    queuedOfflineLlm?: boolean;
  };
  ledgerHash: string; // SHA-256 hash or 'PENDING_CONFIRMATION' / 'QUERY_ONLY' / 'NOT_COMMITTED'
  ttsConfirmation: {
    spokenText: string;
    status:
    | 'AWAITING_CONFIRMATION'
    | 'DISAMBIGUATING'
    | 'NEEDS_CLARIFICATION'
    | 'CONFIRMED'
    | 'REJECTED'
    | 'ANSWERED'
    | 'QUEUED_OFFLINE';
  };
}

export type InsightSeverity = 'INFO' | 'WARNING' | 'CRITICAL';
export type InsightKind = 'CREDIT_AGING' | 'LOW_STOCK';

export interface InsightAlert {
  id: string;
  kind: InsightKind;
  severity: InsightSeverity;
  customerId?: string;
  productId?: string;
  title: string;
  spokenMessage: string;
  daysOverdue?: number;
  amountDue?: number;
  remainingStock?: number;
  createdAt: string;
}

export type ReminderStatus = 'PENDING_APPROVAL' | 'APPROVED_SENT' | 'PAUSED_PROMISE' | 'DISMISSED';

export interface ReminderDraft {
  id: string;
  customerId: string;
  customerName: string;
  phone: string;
  preferredLang: SupportedLang;
  amountDue: number;
  daysOverdue: number;
  messageText: string;
  whatsappUrl: string;
  smsUrl: string;
  status: ReminderStatus;
  createdAt: string;
  sentAt?: string;
}

export interface QueuedLlmRequest {
  id: string;
  transcript: string;
  createdAt: string;
  status: 'QUEUED' | 'PROCESSED';
}

export interface LLMStructuredOutput {
  intent: IntentType;
  customerName: string | null;
  items: Array<{
    name: string;
    quantity: number;
    unit: string;
  }>;
  quantity: number | null;
  unit: string | null;
  amount: number | null;
  paymentType: PaymentType | null;
}

export interface STTResult {
  transcript: string;
  confidence: number;
  isFinal: boolean;
  lang: SupportedLang;
}

export interface STTProvider {
  readonly name: string;
  isSupported(): boolean;
  setLanguage(lang: SupportedLang): void;
  getLanguage(): SupportedLang;
  start(callbacks: {
    onResult: (result: STTResult) => void;
    onError: (error: string) => void;
    onEnd: () => void;
    continuous?: boolean;
  }): Promise<void>;
  stop(): void;
}
