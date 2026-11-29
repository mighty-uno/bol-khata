import {
  AlertTriangle,
  Bell,
  BookOpen,
  Check,
  Download,
  Mic,
  MicOff,
  Moon,
  Package,
  QrCode,
  RefreshCw,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AddUserProfileModal } from './components/AddUserProfileModal';
import { CustomerViewModal } from './components/CustomerViewModal';
import { PipelineVisualizer } from './components/PipelineVisualizer';
import { ReminderQueue } from './components/ReminderQueue';
import { SplashAndOnboarding } from './components/SplashAndOnboarding';
import { UserProfilesTable } from './components/UserProfilesTable';
import { VoiceWaveBar } from './components/VoiceWaveBar';
import { applyTheme, getInitialTheme, type Theme } from './theme';
import {
  detectLanguageAndDialect,
  type DialectDetectionResult,
} from './engine/dialectDetector';
import { runProactiveInsights } from './engine/insightsEngine';
import { LedgerEngine } from './engine/ledgerEngine';
import {
  GroqGptOssProvider,
  GROQ_GPT_OSS_20B_MODEL,
  type GroqUserProfileExtraction,
} from './engine/llmFallback';
import { executeVoiceQuery, type QueryCardResponse } from './engine/queryEngine';
import {
  approveReminderDraft,
  createReminderDraft,
  logCustomerPromiseReply,
} from './engine/reminderService';
import { runSpeechPipeline } from './engine/speechPipeline';
import { WebSpeechSTTProvider, WhisperSTTProvider } from './engine/sttProvider';
import {
  buildConfirmationPrompt,
  buildLocalizedFeedback,
  parseConfirmationResponse,
  VoiceConfirmEngine,
} from './engine/voiceConfirm';
import type {
  ConversationContext,
  ConversationTurn,
  InsightAlert,
  IntentType,
  ParsedIntent,
  PipelineTrace,
  STTProvider,
  SupportedLang,
} from './types/domain';

/** Set to true to show the Live Voice-to-Ledger Pipeline Trace panel again. */
const SHOW_PIPELINE_TRACE = false;

const SUPPORTED_LANGS: Array<{ code: SupportedLang; label: string }> = [
  { code: 'hi-IN', label: 'हिन्दी / Hinglish (hi-IN)' },
  { code: 'en-IN', label: 'English India (en-IN)' },
  { code: 'mr-IN', label: 'मराठी (mr-IN)' },
  { code: 'ta-IN', label: 'தமிழ் (ta-IN)' },
  { code: 'bn-IN', label: 'বাংলা (bn-IN)' },
];

export default function App() {
  const ledgerRef = useRef<LedgerEngine>(new LedgerEngine());
  const ttsRef = useRef<VoiceConfirmEngine>(new VoiceConfirmEngine());
  const llmFallbackRef = useRef<GroqGptOssProvider>(
    new GroqGptOssProvider({ model: GROQ_GPT_OSS_20B_MODEL }),
  );

  const [ready, setReady] = useState(false);
  const [onboardingDone, setOnboardingDone] = useState(false);
  const [version, setVersion] = useState(0);
  const [lang, setLang] = useState<SupportedLang>('hi-IN');
    const [sttMode, setSttMode] = useState<'whisper' | 'webspeech'>(() => {
      // Default to Groq AI Mode (Whisper Large v3 + GPT-OSS 20B) instead of browser STT
      const whisper = new WhisperSTTProvider({ endpointUrl: '/api/groq-stt' }, 'hi-IN');
      return whisper.isSupported() ? 'whisper' : 'webspeech';
    });
    const [isListening, setIsListening] = useState(false);
    const [isHoldToTalk, setIsHoldToTalk] = useState(false);
    const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const isHoldingRef = useRef(false);
    const [liveTranscript, setLiveTranscript] = useState('');
    const [liveNativeTranscript, setLiveNativeTranscript] = useState('');
    const [liveRomanTranscript, setLiveRomanTranscript] = useState('');
    const [isInterim, setIsInterim] = useState(false);
    const [detectedDialect, setDetectedDialect] = useState<DialectDetectionResult | null>(null);
    const [isOffline, setIsOffline] = useState(false);
    const [muted, setMuted] = useState(false);
    const [theme, setTheme] = useState<Theme>(getInitialTheme);
    const toggleTheme = () => {
      const next: Theme = theme === 'dark' ? 'light' : 'dark';
      setTheme(next);
      applyTheme(next);
    };
    const [manualInput, setManualInput] = useState('');
    const [statusBanner, setStatusBanner] = useState<string>('');
    const [activeTab, setActiveTab] = useState<'ledger' | 'profiles' | 'reminders' | 'stock'>('ledger');
    const [showCustomerView, setShowCustomerView] = useState(false);
    const [showAddProfileModal, setShowAddProfileModal] = useState(false);
    const [addProfileInitialName, setAddProfileInitialName] = useState('');
    const [profileSearch, setProfileSearch] = useState('');
    const [profileVoiceFill, setProfileVoiceFill] = useState<{
      data: GroqUserProfileExtraction;
      seq: number;
    } | null>(null);
    const [customerVoiceUtterance, setCustomerVoiceUtterance] = useState<{
      text: string;
      seq: number;
    } | null>(null);
    const [reminderVoiceReply, setReminderVoiceReply] = useState<{
      text: string;
      seq: number;
    } | null>(null);
    const [showMobileSettings, setShowMobileSettings] = useState(false);
    const [showClearConfirm, setShowClearConfirm] = useState(false);
    const [showInstallGuide, setShowInstallGuide] = useState(false);
    const [isInstalledPwa, setIsInstalledPwa] = useState<boolean>(() => {
      if (typeof window === 'undefined') return false;
      const nav = navigator as Navigator & { standalone?: boolean };
      return (
        window.matchMedia?.('(display-mode: standalone)').matches === true ||
        nav.standalone === true
      );
    });
    const [installPromptEvent, setInstallPromptEvent] = useState<{
      prompt: () => Promise<void>;
    } | null>(() => (typeof window !== 'undefined' ? window.__deferredInstallPrompt ?? null : null));

    useEffect(() => {
      const handler = (e: Event) => {
        e.preventDefault();
        const ev = e as unknown as { prompt: () => Promise<void> };
        window.__deferredInstallPrompt = ev;
        setInstallPromptEvent(ev);
      };
      const installedHandler = () => {
        setIsInstalledPwa(true);
        setInstallPromptEvent(null);
        setShowInstallGuide(false);
      };
      window.addEventListener('beforeinstallprompt', handler);
      window.addEventListener('appinstalled', installedHandler);
      return () => {
        window.removeEventListener('beforeinstallprompt', handler);
        window.removeEventListener('appinstalled', installedHandler);
      };
    }, []);

    const handleInstallClick = async () => {
      const promptEv = installPromptEvent ?? window.__deferredInstallPrompt;
      if (promptEv) {
        await promptEv.prompt();
        window.__deferredInstallPrompt = null;
        setInstallPromptEvent(null);
      } else {
        setShowInstallGuide(true);
      }
    };

    const [pendingDraft, setPendingDraft] = useState<ParsedIntent | null>(null);
    const [amountReplyInput, setAmountReplyInput] = useState('');
    const pendingDraftRef = useRef<ParsedIntent | null>(null);
    pendingDraftRef.current = pendingDraft;
    const startMicRef = useRef<(() => Promise<void>) | null>(null);
    const handleTranscriptRef = useRef<(transcript: string) => Promise<void>>(async () => { });
    const [latestTrace, setLatestTrace] = useState<PipelineTrace | null>(null);
    const [queryCard, setQueryCard] = useState<QueryCardResponse | null>(null);
    const [insights, setInsights] = useState<InsightAlert[]>([]);

    // Multi-turn Conversation Memory (refs prevent stale closures during async voice callbacks)
    const conversationHistoryRef = useRef<ConversationTurn[]>([]);
    const activeCustomerRef = useRef<string | null>(null);
    const lastIntentRef = useRef<IntentType | null>(null);
    const [activeCustomerBadge, setActiveCustomerBadge] = useState<string | null>(null);
    const [conversationTurnCount, setConversationTurnCount] = useState(0);

    const pushConversationTurn = useCallback(
      (
        role: 'user' | 'assistant',
        content: string,
        meta?: { customerName?: string | null; intent?: IntentType | null },
      ) => {
        const trimmed = content.trim();
        if (!trimmed) return;
        const next: ConversationTurn = {
          role,
          content: trimmed,
          timestamp: new Date().toISOString(),
          customerName: meta?.customerName ?? undefined,
          intent: meta?.intent ?? undefined,
        };
        conversationHistoryRef.current = [...conversationHistoryRef.current.slice(-11), next];
        if (meta?.customerName) {
          activeCustomerRef.current = meta.customerName;
          setActiveCustomerBadge(meta.customerName);
        }
        if (meta?.intent && meta.intent !== 'UNKNOWN' && meta.intent !== 'CONFIRM_YES' && meta.intent !== 'CONFIRM_NO') {
          lastIntentRef.current = meta.intent;
        }
        setConversationTurnCount(conversationHistoryRef.current.length);
      },
      [],
    );

    const clearConversationContext = useCallback(() => {
      conversationHistoryRef.current = [];
      activeCustomerRef.current = null;
      lastIntentRef.current = null;
      setActiveCustomerBadge(null);
      setConversationTurnCount(0);
    }, []);

    const buildConversationContext = useCallback((): ConversationContext => {
      const draft = pendingDraftRef.current;
      return {
        history: conversationHistoryRef.current.slice(-8),
        activeCustomerName: activeCustomerRef.current,
        lastIntent: lastIntentRef.current,
        lockedLang: lang,
        lockedDialect: ledgerRef.current.getStoreProfile()?.detectedDialect,
        pendingDraft: draft
          ? {
            intent: draft.intent,
            customerName: draft.customerName,
            amount: draft.amount,
            items: draft.items.map((it) => ({
              name: it.productName,
              quantity: it.quantity,
              unit: it.unit,
            })),
            paymentType: draft.paymentType,
            needsAmount: draft.needsAmount,
          }
          : null,
      };
    }, [lang]);

    // Simulated daytime clock for demo reminders (can also test real time)
    const [simulatedNow] = useState<Date>(() => {
      const d = new Date();
      // Default to 11:30 AM if current wall clock is in quiet hours so hackathon demo can draft reminders immediately
      if (d.getHours() >= 21 || d.getHours() < 9) {
        d.setHours(11, 30, 0, 0);
      }
      return d;
    });

    const sttProvider = useMemo<STTProvider>(() => {
      if (sttMode === 'whisper') {
        return new WhisperSTTProvider(
          {
            endpointUrl: '/api/groq-stt',
            model: 'whisper-large-v3',
          },
          lang,
        );
      }
      return new WebSpeechSTTProvider(lang);
    }, [sttMode, lang]);

    const refreshState = useCallback(() => {
      const ledger = ledgerRef.current;
      setInsights(runProactiveInsights(ledger));
      setVersion((v) => v + 1);
    }, []);

    useEffect(() => {
      let active = true;
      void ledgerRef.current.init().then(() => {
        if (!active) return;
        setReady(true);
        refreshState();
      });
      return () => {
        active = false;
      };
    }, [refreshState]);

    const commitDraft = useCallback(
      (draft: ParsedIntent) => {
        const ledger = ledgerRef.current;
        const customer = draft.customerMatch?.bestMatch?.entity;
        if (!customer || !draft.amount) {
          setStatusBanner('Customer ya amount missing hai — entry commit nahi hui.');
          return;
        }

        const entry = ledger.recordTransaction({
          customerId: customer.id,
          type: draft.intent === 'RECORD_JAMA' ? 'JAMA' : 'UDHAR',
          items: draft.items.map((it) => ({
            productId: it.productId,
            productName: it.productName,
            quantity: it.quantity,
            unit: it.unit,
            lineTotal: it.unitPrice ? it.unitPrice * it.quantity : undefined,
          })),
          amount: draft.amount,
          paymentType: draft.paymentType,
          rawTranscript: draft.rawTranscript,
        });

        const newInsights = runProactiveInsights(ledger);
        setInsights(newInsights);
        setPendingDraft(null);
        setVersion((v) => v + 1);

        const spokenDone = buildLocalizedFeedback('ENTRY_SAVED', lang, {
          name: customer.name,
          amount: entry.amount,
          type: entry.type,
        });
        const topAlert = newInsights[0];
        const fullSpoken = topAlert ? `${spokenDone} Dhyaan dein: ${topAlert.spokenMessage}` : spokenDone;

        setLatestTrace((prev) =>
          prev
            ? {
              ...prev,
              ledgerHash: entry.hash,
              ttsConfirmation: {
                spokenText: fullSpoken,
                status: 'CONFIRMED',
              },
            }
            : prev,
        );
        setStatusBanner(`Saved! Hash: ${entry.hash.slice(0, 16)}…`);
        pushConversationTurn('assistant', spokenDone, {
          customerName: customer.name,
          intent: draft.intent,
        });
        void ttsRef.current.speak(fullSpoken, lang);
      },
      [lang],
      [lang, pushConversationTurn],
    );

    const handleApproveReminder = useCallback(
      (reminderId: string) => {
        const approved = approveReminderDraft(ledgerRef.current, reminderId);
        if (approved) {
          setStatusBanner(`Reminder approved for ${approved.customerName}. Ready to open WhatsApp.`);
          void ttsRef.current.speak(
            `${approved.customerName} ko vinamra reminder WhatsApp par bhej diya gaya hai.`,
            lang,
          );
          refreshState();
        }
      },
      [lang, refreshState],
    );

    const handleLogPromise = useCallback(
      (customerId: string, replyText: string) => {
        const res = logCustomerPromiseReply(ledgerRef.current, customerId, replyText);
        const customer = ledgerRef.current.getCustomerById(customerId);
        if (res.promisedPayDate && customer) {
          const msg = `${customer.name} ka promise date ${res.promisedPayDate} save ho gaya. Reminders tab tak pause hain.`;
          setStatusBanner(msg);
          void ttsRef.current.speak(msg, lang);
          refreshState();
        } else {
          setStatusBanner(`Reply "${replyText}" mein tarikh samajh nahi aayi.`);
        }
      },
      [lang, refreshState],
    );

    const handleTranscript = useCallback(
      async (transcript: string) => {
        const clean = transcript.trim();
        if (!clean) {
          setStatusBanner('Empty transcript ignored.');
          return;
        }

        setLiveTranscript(clean);
        setLiveNativeTranscript('');
        setLiveRomanTranscript('');
        setIsInterim(false);
        setDetectedDialect(detectLanguageAndDialect(clean, lang));

        // Non-blocking Groq upgrade for verified Native + Roman dual-script display
        if (!isOffline) {
          void llmFallbackRef.current.analyzeSpeechAndDialect(clean).then((ai) => {
            if (!ai) return;
            setLiveNativeTranscript(ai.nativeTranscript);
            setLiveRomanTranscript(ai.romanTranscript);
            setDetectedDialect({
              language: ai.language,
              languageCode: ai.languageCode,
              dialect: ai.dialect,
              script: /[\u0900-\u097F]/.test(ai.nativeTranscript)
                ? 'Devanagari'
                : /[\u0980-\u09FF]/.test(ai.nativeTranscript)
                  ? 'Bengali'
                  : /[\u0B80-\u0BFF]/.test(ai.nativeTranscript)
                    ? 'Tamil'
                    : 'Latin / Hinglish',
              confidence: ai.confidence,
              matchedCues: ['Groq GPT-OSS 20B'],
            });
          });
        }

        // Context-aware global voice routing for currently open modal / screen
        if (showAddProfileModal) {
          setStatusBanner('Filling profile details from voice…');
          const extracted = !isOffline
            ? await llmFallbackRef.current.extractUserProfileDetails(clean)
            : null;
          const fallbackPhone = clean.replace(/\D/g, '').match(/\d{10}/)?.[0] ?? null;
          const data: GroqUserProfileExtraction = extracted ?? {
            name: null,
            phone: fallbackPhone,
            fatherOrSpouseName: null,
            addressOrLandmark: clean,
            identifierTag: null,
          };
          setProfileVoiceFill((prev) => ({ data, seq: (prev?.seq ?? 0) + 1 }));
          setStatusBanner('Profile fields updated from voice.');
          return;
        }

        if (showCustomerView) {
          setCustomerVoiceUtterance((prev) => ({ text: clean, seq: (prev?.seq ?? 0) + 1 }));
          return;
        }

        // On User Profiles tab, short non-transaction utterances filter the profiles list
        if (
          activeTab === 'profiles' &&
          !pendingDraft &&
          !/\d/.test(clean) &&
          !/\b(udhar|udhaar|jama|baaki|baki|hisaab|hisab|bhej|kitna|rupaye)\b/i.test(clean)
        ) {
          setProfileSearch(clean);
          setStatusBanner(`Filtering profiles for "${clean}"`);
          return;
        }

        // On Reminders tab, populate promise reply box if user speaks a promise
        if (
          activeTab === 'reminders' &&
          !/\b(bhej\s+do|send|approve)\b/i.test(clean) &&
          /\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday|kal|parso|tarikh|mahine|dunga|doonga|hafte)\b/i.test(
            clean,
          )
        ) {
          setReminderVoiceReply((prev) => ({ text: clean, seq: (prev?.seq ?? 0) + 1 }));
        }

        // 0. Fast-path voice Confirmation / Rejection using pendingDraftRef (immune to stale React closures!)
        const activePending = pendingDraftRef.current;
        if (
          activePending &&
          activePending.action === 'AUTO_SELECT' &&
          !activePending.needsAmount &&
          !activePending.needsProfileCreation &&
          !showAddProfileModal &&
          !showCustomerView
        ) {
          const decision = parseConfirmationResponse(clean);
          if (decision === 'CONFIRM') {
            pushConversationTurn('user', clean, { customerName: activePending.customerName });
            commitDraft(activePending);
            return;
          }
          if (decision === 'REJECT') {
            pushConversationTurn('user', clean, { customerName: activePending.customerName });
            setPendingDraft(null);
            pendingDraftRef.current = null;
            const cancelMsg = buildLocalizedFeedback('ENTRY_CANCELLED', lang);
            pushConversationTurn('assistant', cancelMsg, { customerName: activePending.customerName });
            setLatestTrace((prev) =>
              prev
                ? {
                  ...prev,
                  ledgerHash: 'NOT_COMMITTED',
                  ttsConfirmation: {
                    spokenText: cancelMsg,
                    status: 'REJECTED',
                  },
                }
                : prev,
            );
            setStatusBanner('Entry cancelled by shopkeeper.');
            void ttsRef.current.speak(cancelMsg, lang);
            return;
          }
        }

        // If waiting for missing amount on a pending transaction (e.g., "2 kilo chini" with no price mentioned),
        // parse the spoken amount directly and move to Haan/Naa confirmation!
        if (activePending?.needsAmount) {
          const numMatch = clean.match(/\d+(?:\.\d+)?/);
          if (numMatch) {
            const val = Number(numMatch[0]);
            if (val > 0) {
              pushConversationTurn('user', clean, { customerName: activePending.customerName });
              const updated: ParsedIntent = {
                ...activePending,
                amount: val,
                needsAmount: false,
                action: 'AUTO_SELECT',
              };
              const confirmText = buildConfirmationPrompt(updated);
              const confirmText = buildConfirmationPrompt(updated, lang);
              setPendingDraft(updated);
              pendingDraftRef.current = updated;
              setAmountReplyInput('');
              pushConversationTurn('assistant', confirmText, {
                customerName: updated.customerName,
                intent: updated.intent,
              });
              setLatestTrace((prev) =>
                prev
                  ? {
                    ...prev,
                    ttsConfirmation: {
                      spokenText: confirmText,
                      status: 'AWAITING_CONFIRMATION',
                    },
                  }
                  : prev,
              );
              await ttsRef.current.speak(confirmText, lang);
              if (
                pendingDraftRef.current === updated &&
                sttMode === 'webspeech' &&
                sttProvider.isSupported()
              ) {
                void startMicRef.current?.();
              }
              return;
            }
          }
        }

        // If waiting for missing amount on a pending transaction (e.g., "2 kilo chini" with no price mentioned),
        // parse the spoken amount directly and move to Haan/Naa confirmation!
        if (activePending?.needsAmount) {
          const numMatch = clean.match(/\d+(?:\.\d+)?/);
          if (numMatch) {
            const val = Number(numMatch[0]);
            if (val > 0) {
              const updated: ParsedIntent = {
                ...activePending,
                amount: val,
                needsAmount: false,
                action: 'AUTO_SELECT',
              };
              const confirmText = buildConfirmationPrompt(updated);
              setPendingDraft(updated);
              pendingDraftRef.current = updated;
              setAmountReplyInput('');
              setLatestTrace((prev) =>
                prev
                  ? {
                    ...prev,
                    ttsConfirmation: {
                      spokenText: confirmText,
                      status: 'AWAITING_CONFIRMATION',
                    },
                  }
                  : prev,
              );
              await ttsRef.current.speak(confirmText, lang);
              if (
                pendingDraftRef.current === updated &&
                sttMode === 'webspeech' &&
                sttProvider.isSupported()
              ) {
                void startMicRef.current?.();
              }
              return;
            }
          }
        }
        const ledger = ledgerRef.current;
        const conversationSnapshot = buildConversationContext();
        pushConversationTurn('user', clean);

        const ledger = ledgerRef.current;
        const { parsed, trace } = await runSpeechPipeline(clean, {
          customers: ledger.getCustomers(),
          products: ledger.getProducts(),
          awaitingConfirmation: pendingDraft !== null,
          awaitingConfirmation: pendingDraftRef.current !== null,
          llmFallback: llmFallbackRef.current,
          preferGroqTextToJson: !isOffline,
          conversation: conversationSnapshot,
          isOnline: () => !isOffline && (typeof navigator === 'undefined' ? true : navigator.onLine),
          onQueueOfflineLlm: (raw) => {
            ledger.enqueueOfflineLlmRequest(raw);
            refreshState();
          },
        });

        setLatestTrace(trace);
        setStatusBanner('');

        // 1. Handle Confirmation / Rejection of pending draft
        if (parsed.intent === 'CONFIRM_YES' && pendingDraft) {
          commitDraft(pendingDraft);
          if (parsed.intent === 'CONFIRM_YES' && pendingDraftRef.current) {
            commitDraft(pendingDraftRef.current);
            return;
          }

          if (parsed.intent === 'CONFIRM_NO' && pendingDraft) {
            if (parsed.intent === 'CONFIRM_NO' && pendingDraftRef.current) {
              const rejectedCustomer = pendingDraftRef.current.customerName;
              setPendingDraft(null);
              pendingDraftRef.current = null;
              const cancelMsg = buildLocalizedFeedback('ENTRY_CANCELLED', lang);
              pushConversationTurn('assistant', cancelMsg, { customerName: rejectedCustomer });
              setLatestTrace({
                ...trace,
                ledgerHash: 'NOT_COMMITTED',
                ttsConfirmation: {
                  spokenText: 'Theek hai, entry cancel kar di gayi hai.',
                  spokenText: cancelMsg,
                  status: 'REJECTED',
                },
              });
              setStatusBanner('Entry cancelled by shopkeeper.');
              void ttsRef.current.speak('Theek hai, entry cancel kar di gayi hai.', lang);
              void ttsRef.current.speak(cancelMsg, lang);
              return;
            }

            // 2. Voice Approval of Pending Reminder ("Bhej do")
            if (parsed.intent === 'APPROVE_REMINDER') {
              const topPending = ledger.getReminders().find((r) => r.status === 'PENDING_APPROVAL');
              if (topPending) {
                handleApproveReminder(topPending.id);
                setActiveTab('reminders');
              } else {
                const msg = 'Approval queue mein koi pending reminder nahi hai.';
                setStatusBanner(msg);
                void ttsRef.current.speak(msg, lang);
              }
              return;
            }

            // 3. Voice Customer Promise Reply ("Sunday ko dunga")
            if (parsed.intent === 'LOG_PROMISE') {
              const targetCust =
                parsed.customerMatch?.bestMatch?.entity ?? ledger.getCustomers()[0];
              if (targetCust) {
                handleLogPromise(targetCust.id, clean);
                setActiveTab('reminders');
              }
              return;
            }

            // 4. Voice Queries (Balance, Today's Udhar, Today/Period Summary, Pending Users List, Last Payment)
            if (
              parsed.intent === 'BALANCE_INQUIRY' ||
              parsed.intent === 'TODAY_UDHAR_INQUIRY' ||
              parsed.intent === 'TODAY_SUMMARY_INQUIRY' ||
              parsed.intent === 'PERIOD_SUMMARY_INQUIRY' ||
              parsed.intent === 'PENDING_USERS_INQUIRY' ||
              parsed.intent === 'LAST_PAYMENT_INQUIRY'
            ) {
              if (parsed.action === 'DISAMBIGUATE' || parsed.action === 'UNKNOWN') {
                setPendingDraft(parsed);
                pushConversationTurn('assistant', trace.ttsConfirmation.spokenText, {
                  customerName: parsed.customerName,
                  intent: parsed.intent,
                });
                void ttsRef.current.speak(trace.ttsConfirmation.spokenText, lang);
                return;
              }
              const resp = executeVoiceQuery(parsed, ledger, {
                lang,
                dialect: ledger.getStoreProfile()?.detectedDialect,
              });
              setQueryCard(resp);
              pushConversationTurn('assistant', resp.spokenMessage, {
                customerName: parsed.customerMatch?.bestMatch?.entity.name ?? parsed.customerName,
                intent: parsed.intent,
              });
              setLatestTrace({
                ...trace,
                ledgerHash: 'QUERY_ONLY',
                ttsConfirmation: {
                  spokenText: resp.spokenMessage,
                  status: 'ANSWERED',
                },
              });
              void ttsRef.current.speak(resp.spokenMessage, lang);
              return;
            }

            // 5. Transaction Entry (Udhar / Jama) — speak in user's locked selected language
            if (parsed.intent === 'RECORD_UDHAR' || parsed.intent === 'RECORD_JAMA') {
              setPendingDraft(parsed);
              pendingDraftRef.current = parsed;
              setQueryCard(null);
              const localizedSpoken =
                parsed.action === 'AUTO_SELECT' && !parsed.needsAmount
                  ? buildConfirmationPrompt(parsed, lang)
                  : trace.ttsConfirmation.spokenText;
              pushConversationTurn('assistant', localizedSpoken, {
                customerName: parsed.customerMatch?.bestMatch?.entity.name ?? parsed.customerName,
                intent: parsed.intent,
              });
              if (parsed.needsProfileCreation) {
                setAddProfileInitialName(parsed.customerName ?? '');
                setShowAddProfileModal(true);
                void ttsRef.current.speak(localizedSpoken, lang);
                return;
              }
              await ttsRef.current.speak(localizedSpoken, lang);
              // Hands-free loop: after avatar asks for missing amount OR "Haan ya Naa bolein", auto-reopen mic
              if (
                (parsed.needsAmount || parsed.action === 'AUTO_SELECT') &&
                pendingDraftRef.current === parsed &&
                sttMode === 'webspeech' &&
                sttProvider.isSupported()
              ) {
                void startMicRef.current?.();
              }
              return;
            }

            // Fallback / Unknown
            pushConversationTurn('assistant', trace.ttsConfirmation.spokenText);
            setStatusBanner(trace.ttsConfirmation.spokenText);
            void ttsRef.current.speak(trace.ttsConfirmation.spokenText, lang);
          },
          [
            activeTab,
            buildConversationContext,
            commitDraft,
            handleApproveReminder,
            handleLogPromise,
            isOffline,
            lang,
            pendingDraft,
            pushConversationTurn,
            refreshState,
            showAddProfileModal,
            showCustomerView,
            sttMode,
            sttProvider,
          ],
  );
    handleTranscriptRef.current = handleTranscript;

    const handleResolveDisambiguation = (customerId: string) => {
      if (!pendingDraft) return;
      const customer = ledgerRef.current.getCustomerById(customerId);
      if (!customer) return;

      const updated: ParsedIntent = {
        ...pendingDraft,
        customerName: customer.name,
        action: 'AUTO_SELECT',
        overallConfidence: 1.0,
        customerMatch: {
          query: pendingDraft.customerMatch?.query ?? customer.name,
          normalizedQuery: customer.name.toLowerCase(),
          action: 'AUTO_SELECT',
          bestMatch: {
            entity: customer,
            score: 1.0,
            phoneticKey: customer.name.toLowerCase(),
            matchedTerm: customer.name,
          },
          candidates: pendingDraft.customerMatch?.candidates ?? [],
          confidence: 1.0,
        },
      };

      if (
        updated.intent === 'BALANCE_INQUIRY' ||
        updated.intent === 'LAST_PAYMENT_INQUIRY'
      ) {
        const resp = executeVoiceQuery(updated, ledgerRef.current, { lang });
        const resp = executeVoiceQuery(updated, ledgerRef.current, {
          lang,
          dialect: ledgerRef.current.getStoreProfile()?.detectedDialect,
        });
        setQueryCard(resp);
        setPendingDraft(null);
        pushConversationTurn('assistant', resp.spokenMessage, {
          customerName: customer.name,
          intent: updated.intent,
        });
        void ttsRef.current.speak(resp.spokenMessage, lang);
        return;
      }

      const confirmText = buildConfirmationPrompt(updated);
      const confirmText = buildConfirmationPrompt(updated, lang);
      setPendingDraft(updated);
      pendingDraftRef.current = updated;
      pushConversationTurn('assistant', confirmText, {
        customerName: customer.name,
        intent: updated.intent,
      });
      setLatestTrace((prev) =>
        prev
          ? {
            ...prev,
            fumbleFix: {
              ...prev.fumbleFix,
              customerMatchSummary: `${prev.fumbleFix.customerMatchSummary} → Disambiguated: ${customer.name}`,
              confidence: 100,
              action: 'AUTO_SELECT',
            },
            ttsConfirmation: {
              spokenText: confirmText,
              status: 'AWAITING_CONFIRMATION',
            },
          }
          : prev,
      );
      void ttsRef.current.speak(confirmText, lang);
    };

    const startMicListening = async (continuous = false) => {
      setIsListening(true);
      setIsHoldToTalk(continuous);
      setLiveTranscript('');
      setIsInterim(true);
      setDetectedDialect(null);
      setStatusBanner(
        continuous
          ? `Continuous Hold-to-Talk (${lang}) — keep holding & speaking, release when done…`
          : `Listening live (${sttProvider.name}, ${lang})...`,
        sttMode === 'whisper'
          ? `Recording with Groq AI (${lang}) — tap mic again or release to send…`
          : continuous
            ? `Continuous Hold-to-Talk (${lang}) — keep holding & speaking, release when done…`
            : `Listening live (${sttProvider.name}, ${lang})...`,
      );
      await sttProvider.start({
        continuous,
        onResult: (res) => {
          setLiveTranscript(res.transcript);
          setDetectedDialect(detectLanguageAndDialect(res.transcript, lang));
          if (res.isFinal) {
            setIsInterim(false);
            setIsListening(false);
            setIsHoldToTalk(false);
            void handleTranscriptRef.current(res.transcript);
          } else {
            setIsInterim(true);
          }
        },
        onError: (err) => {
          setIsListening(false);
          setIsHoldToTalk(false);
          setIsInterim(false);
          setStatusBanner(err);
        },
        onEnd: () => {
          setIsListening(false);
          setIsHoldToTalk(false);
          setIsInterim(false);
        },
      });
    };
    startMicRef.current = () => startMicListening(false);

    const handleToggleMic = async () => {
      if (isListening) {
        sttProvider.stop();
        setIsListening(false);
        setIsHoldToTalk(false);
        setIsInterim(false);
        return;
      }
      ttsRef.current.cancel();
      await startMicListening(false);
    };

    /**
     * Mobile-safe tap & press-and-hold:
     * - Starts listening IMMEDIATELY on pointerDown (preserving synchronous mobile user-gesture token!).
     * - If released quickly (< 350ms), stays in normal tap-to-speak mode (or stops if already listening).
     * - If held (>= 350ms), releasing stops and submits the accumulated continuous transcript.
     */
    const pointerDownAtRef = useRef<number>(0);
    const wasListeningOnDownRef = useRef<boolean>(false);

    const handleMicPointerDown = () => {
      pointerDownAtRef.current = Date.now();
      wasListeningOnDownRef.current = isListening;
      if (isListening) {
        // User tapped to stop active listening
        sttProvider.stop();
        setIsListening(false);
        setIsHoldToTalk(false);
        setIsInterim(false);
        return;
      }

      ttsRef.current.cancel();
      isHoldingRef.current = false;
      // Start recognition SYNCHRONOUSLY inside pointerDown so iOS Safari & Android Chrome allow mic!
      void startMicListening(false);

      holdTimerRef.current = setTimeout(() => {
        isHoldingRef.current = true;
        setIsHoldToTalk(true);
      }, 350);
    };

    const handleMicPointerUp = () => {
      if (holdTimerRef.current) {
        clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
      if (wasListeningOnDownRef.current) {
        wasListeningOnDownRef.current = false;
        return;
      }
      // If user held >= 350ms (Hold-to-Talk), releasing stops and submits
      if (isHoldingRef.current || Date.now() - pointerDownAtRef.current >= 350) {
        isHoldingRef.current = false;
        setIsHoldToTalk(false);
        sttProvider.stop();
      }
      // Otherwise it was a quick tap: leave recognition running until they finish speaking!
    };

    const handleMicPointerCancel = () => {
      if (holdTimerRef.current) {
        clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
      if (isHoldingRef.current) {
        isHoldingRef.current = false;
        setIsHoldToTalk(false);
        sttProvider.stop();
      }
    };

    const handleDraftReminderForCustomer = (customerId: string) => {
      const ledger = ledgerRef.current;
      const customer = ledger.getCustomerById(customerId);
      if (!customer) return;

      const balance = ledger.getCustomerBalance(customer.id);
      const days = ledger.getOldestUnpaidUdharDays(customer.id);
      const shopName = ledger.getStoreProfile()?.shopName || 'Apni Kirana Dukaan';
      const { draft, eligibility } = createReminderDraft(
        customer,
        balance,
        days,
        simulatedNow,
        shopName,
      );

      if (!draft) {
        setStatusBanner(`Blocked (${eligibility.reason}): ${eligibility.detail}`);
        return;
      }

      ledger.addReminderDraft(draft);
      setActiveTab('reminders');
      setStatusBanner(`Polite reminder drafted for ${customer.name} (${customer.preferredLang}). Review & approve.`);
      refreshState();
    };

    if (!ready || !onboardingDone) {
      return (
        <SplashAndOnboarding
          isDbReady={ready}
          existingStore={ready ? ledgerRef.current.getStoreProfile() : null}
          onRegisterStore={(input) => {
            const registered = ledgerRef.current.registerStoreProfile(input);
            refreshState();
            return registered;
          }}
          onComplete={(store) => {
            setLang(store.detectedLanguage);
            setOnboardingDone(true);
            refreshState();
          }}
        />
      );
    }

    // Trigger re-reads when version changes
    void version;
    const ledger = ledgerRef.current;
    const customers = ledger.getCustomers();
    const products = ledger.getProducts();
    const entries = ledger.getEntries();
    const reminders = ledger.getReminders();
    const llmQueue = ledger.getLlmQueue();
    const integrity = ledger.verifyChainIntegrity();

    const pendingReminderCount = reminders.filter((r) => r.status === 'PENDING_APPROVAL').length;

    return (
      <div className="min-h-dvh bg-slate-50 pb-28">
        {/* Mobile-First Sticky App Bar -> Expands on Desktop */}
        <header className="safe-top sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:px-4 sm:py-3">
            <div className="flex items-center gap-2">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
                <BookOpen className="h-5 w-5" />
              </div>
              <h1 className="text-base font-extrabold tracking-tight text-slate-900">
                Bol Khata
              </h1>
            </div>

            {/* Mobile Quick Actions (< md) */}
            <div className="flex items-center gap-1.5 md:hidden">
              {!isInstalledPwa && (
                <button
                  type="button"
                  onClick={() => void handleInstallClick()}
                  className="flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11px] font-bold text-white shadow-xs active:scale-95"
                >
                  <Download className="h-3.5 w-3.5" /> Install
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOffline((v) => !v)}
                className={`flex h-9 w-9 items-center justify-center rounded-lg border ${isOffline
                  ? 'border-amber-300 bg-amber-100 text-amber-900'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  }`}
                aria-label={isOffline ? 'Offline Mode' : 'Online Mode'}
              >
                {isOffline ? <WifiOff className="h-4 w-4" /> : <Wifi className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => setShowCustomerView(true)}
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-600 text-white"
                aria-label="Customer View QR/PIN"
              >
                <QrCode className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setShowMobileSettings((v) => !v)}
                className={`flex h-9 w-9 items-center justify-center rounded-lg border ${showMobileSettings
                  ? 'border-indigo-400 bg-indigo-50 text-indigo-700'
                  : 'border-slate-300 bg-white text-slate-700'
                  }`}
                aria-label="Open Settings"
              >
                <SlidersHorizontal className="h-4 w-4" />
              </button>
            </div>

            {/* Desktop Inline Controls (md+) */}
            <div className="hidden flex-wrap items-center gap-2 md:flex">
              {!isInstalledPwa && (
                <button
                  type="button"
                  onClick={() => void handleInstallClick()}
                  className="flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Download className="h-3.5 w-3.5" /> Install App
                </button>
              )}

              <select
                aria-label="Speech Language"
                value={lang}
                onChange={(e) => setLang(e.target.value as SupportedLang)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
              >
                {SUPPORTED_LANGS.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>

              <select
                aria-label="STT Provider"
                aria-label="Voice AI Mode"
                value={sttMode}
                onChange={(e) => setSttMode(e.target.value as 'webspeech' | 'whisper')}
                onChange={(e) => setSttMode(e.target.value as 'whisper' | 'webspeech')}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
              >
                <option value="webspeech">STT: Chrome Web Speech (Live)</option>
                <option value="whisper">STT: Groq Whisper Large v3</option>
                <option value="whisper">AI Mode: Groq Whisper + LLM (Default)</option>
                <option value="webspeech">Browser STT: Chrome Web Speech</option>
              </select>

              <button
                type="button"
                onClick={() => setIsOffline((v) => !v)}
                className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${isOffline
                  ? 'border-amber-300 bg-amber-100 text-amber-900'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  }`}
              >
                {isOffline ? <WifiOff className="h-3.5 w-3.5" /> : <Wifi className="h-3.5 w-3.5" />}
                {isOffline ? 'Offline' : 'Online'}
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-700 hover:bg-slate-100"
                title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              >
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !muted;
                  setMuted(next);
                  ttsRef.current.setMuted(next);
                }}
                className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-700 hover:bg-slate-100"
                title={muted ? 'Unmute TTS' : 'Mute TTS'}
              >
                {muted ? <VolumeX className="h-4 w-4 text-rose-500" /> : <Volume2 className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={() => setShowCustomerView(true)}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <QrCode className="h-3.5 w-3.5" /> Customer View
              </button>

              <button
                type="button"
                onClick={() => setShowClearConfirm(true)}
                className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                title="Clear All Local Data"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Collapsible Mobile Settings Drawer (< md) */}
          {showMobileSettings && (
            <div className="space-y-2.5 border-t border-slate-200 bg-slate-50 px-3 py-3 md:hidden">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <select
                  aria-label="Mobile Speech Language"
                  value={lang}
                  onChange={(e) => setLang(e.target.value as SupportedLang)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700"
                >
                  {SUPPORTED_LANGS.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Mobile STT Provider"
                  aria-label="Mobile Voice AI Mode"
                  value={sttMode}
                  onChange={(e) => setSttMode(e.target.value as 'webspeech' | 'whisper')}
                  onChange={(e) => setSttMode(e.target.value as 'whisper' | 'webspeech')}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700"
                >
                  <option value="webspeech">STT: Chrome Web Speech</option>
                  <option value="whisper">STT: Whisper Fallback</option>
                  <option value="whisper">AI Mode: Groq Whisper + LLM (Default)</option>
                  <option value="webspeech">Browser STT: Chrome Web Speech</option>
                </select>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white py-2 text-xs font-semibold text-slate-700"
                >
                  {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                  {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = !muted;
                    setMuted(next);
                    ttsRef.current.setMuted(next);
                  }}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white py-2 text-xs font-semibold text-slate-700"
                >
                  {muted ? <VolumeX className="h-4 w-4 text-rose-500" /> : <Volume2 className="h-4 w-4" />}
                  {muted ? 'TTS Muted' : 'TTS Voice On'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMobileSettings(false);
                    setShowClearConfirm(true);
                  }}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 py-2 text-xs font-semibold text-rose-700"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Clear Data
                </button>
              </div>
            </div>
          )}
        </header>

        <main className="mx-auto max-w-6xl space-y-4 px-3 pt-4 sm:space-y-5 sm:px-4 sm:pt-5">
          {/* Voice Command Center */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col items-center gap-4 md:flex-row">
              <button
                type="button"
                onPointerDown={handleMicPointerDown}
                onPointerUp={handleMicPointerUp}
                onPointerCancel={handleMicPointerCancel}
                onContextMenu={(e) => e.preventDefault()}
                className={`flex h-16 w-16 shrink-0 select-none touch-none items-center justify-center rounded-full shadow-md transition ${isListening
                  ? 'animate-pulse bg-rose-600 text-white ring-4 ring-rose-200'
                  : 'bg-indigo-600 text-white hover:bg-indigo-700'
                  }`}
                aria-label="Tap or Hold for Continuous Voice"
                title="Tap to speak or Hold continuously for long speech"
              >
                {isListening ? <MicOff className="h-7 w-7" /> : <Mic className="h-7 w-7" />}
              </button>

              <div className="w-full flex-1 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900">
                      Boliye (Speak in Hindi / Hinglish / Regional Accent)
                    </span>
                    {(activeCustomerBadge || conversationTurnCount > 0) && (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                        Context: {activeCustomerBadge ?? 'Active chat'} ({conversationTurnCount} turns)
                        <button
                          type="button"
                          onClick={clearConversationContext}
                          className="rounded-full p-0.5 hover:bg-indigo-200/70"
                          title="Reset conversation context"
                          aria-label="Reset conversation context"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    )}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (manualInput.trim()) {
                        void handleTranscript(manualInput);
                        setManualInput('');
                      }
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="text"
                      value={manualInput}
                      onChange={(e) => setManualInput(e.target.value)}
                      placeholder='Type or speak: "Sajal ke naam 2 kilo chini 90 rupaye udhar likh do"'
                      className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
                    >
                      Process
                    </button>
                  </form>

                  {statusBanner && (
                    <p className="text-xs font-medium text-indigo-700">{statusBanner}</p>
                  )}
                  {llmQueue.length > 0 && (
                    <p className="text-xs font-medium text-amber-700">
                      Offline Queue: {llmQueue.length} unparsed utterance(s) queued for LLM sync when online.
                    </p>
                  )}
                </div>
              </div>

              {/* Live Wave Animation, Real-Time Native & Roman Transcript & Dialect/Language Detection */}
              <VoiceWaveBar
                isListening={isListening}
                liveTranscript={liveTranscript}
                nativeTranscript={liveNativeTranscript}
                romanTranscript={liveRomanTranscript}
                activeLang={lang}
                isInterim={isInterim}
                detectedDialect={detectedDialect}
              />

              {/* Pending Confirmation or Disambiguation Box */}
              {pendingDraft && (
                <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50 p-4">
                  {pendingDraft.action === 'DISAMBIGUATE' ? (
                    <div>
                      <p className="text-sm font-bold text-indigo-950">
                        {pendingDraft.hasDuplicateNames
                          ? 'Same Name Found — Select User Profile by Identification'
                          : 'Disambiguation Needed (50%–85% Match)'}
                      </p>
                      <p className="mt-1 text-sm text-indigo-800">
                        {pendingDraft.disambiguationPrompt}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {pendingDraft.customerMatch?.candidates
                          .filter((c) => c.score >= 0.5)
                          .slice(0, 3)
                          .map((cand) => (
                            <button
                              key={cand.entity.id}
                              type="button"
                              onClick={() => handleResolveDisambiguation(cand.entity.id)}
                              className="flex flex-col items-start rounded-lg border border-indigo-300 bg-white px-3.5 py-2 text-left transition hover:border-indigo-600 hover:bg-indigo-600 hover:text-white group"
                            >
                              <span className="text-xs font-bold">
                                {cand.entity.name} ({Math.round(cand.score * 100)}%)
                              </span>
                              <span className="text-[11px] text-slate-500 group-hover:text-indigo-100">
                                {[
                                  cand.entity.fatherOrSpouseName,
                                  cand.entity.addressOrLandmark,
                                  cand.entity.identifierTag,
                                  cand.entity.phone ? `••••${cand.entity.phone.slice(-4)}` : null,
                                ]
                                  .filter(Boolean)
                                  .join(' • ')}
                              </span>
                            </button>
                          ))}
                        <button
                          type="button"
                          onClick={() => {
                            setAddProfileInitialName(pendingDraft.customerName ?? '');
                            setShowAddProfileModal(true);
                          }}
                          className="flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                        >
                          <UserPlus className="h-3.5 w-3.5" /> Add New &quot;{pendingDraft.customerName}&quot;
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDraft(null)}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : pendingDraft.needsAmount ? (
                    <div className="space-y-3">
                      <div>
                        <span className="rounded bg-amber-200 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-900">
                          Amount Required
                        </span>
                        <p className="mt-1 text-base font-bold text-indigo-950">
                          {pendingDraft.disambiguationPrompt}
                        </p>
                      </div>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const val = Number(amountReplyInput);
                          if (val > 0) {
                            void handleTranscript(`${val} rupaye`);
                          }
                        }}
                        className="flex flex-wrap items-center gap-2"
                      >
                        <input
                          type="number"
                          min="1"
                          step="any"
                          value={amountReplyInput}
                          onChange={(e) => setAmountReplyInput(e.target.value)}
                          placeholder="Speak or enter ₹ amount"
                          className="w-44 rounded-xl border border-indigo-300 bg-white px-3 py-2 text-base font-bold text-slate-900 focus:border-indigo-500 focus:outline-none sm:text-sm"
                        />
                        <button
                          type="submit"
                          className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700"
                        >
                          Set Amount
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPendingDraft(null);
                            setAmountReplyInput('');
                          }}
                          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                        >
                          Cancel
                        </button>
                      </form>
                    </div>
                  ) : pendingDraft.action === 'AUTO_SELECT' ? (
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div>
                        <span className="rounded bg-indigo-200 px-2 py-0.5 text-[10px] font-bold uppercase text-indigo-900">
                          Awaiting Confirmation (Haan / Naa)
                        </span>
                        <p className="mt-1 text-base font-bold text-indigo-950">
                          {buildConfirmationPrompt(pendingDraft, lang)}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => commitDraft(pendingDraft)}
                          className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700"
                        >
                          <Check className="h-4 w-4" /> Haan (Likh Do)
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDraft(null)}
                          className="flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-700"
                        >
                          <X className="h-4 w-4" /> Naa (Cancel)
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-medium text-amber-900">
                        {pendingDraft.disambiguationPrompt}
                      </p>
                      <div className="flex gap-2">
                        {pendingDraft.needsProfileCreation && (
                          <button
                            type="button"
                            onClick={() => {
                              setAddProfileInitialName(pendingDraft.customerName ?? '');
                              setShowAddProfileModal(true);
                            }}
                            className="flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700"
                          >
                            <UserPlus className="h-3.5 w-3.5" /> Add User Profile
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setPendingDraft(null)}
                          className="rounded-lg border border-amber-300 bg-white px-3 py-1 text-xs font-semibold text-amber-900"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Large Visual Query Card */}
              {queryCard && (
                <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase text-emerald-700">
                      {queryCard.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => setQueryCard(null)}
                      className="text-xs font-semibold text-emerald-700 hover:underline"
                    >
                      Close
                    </button>
                  </div>
                  <div className="mt-1 text-2xl font-extrabold text-emerald-950 sm:text-3xl">
                    {queryCard.primaryValue}
                  </div>
                  <p className="mt-1 text-sm font-medium text-emerald-900">
                    {queryCard.spokenMessage}
                  </p>
                  <p className="mt-0.5 text-xs text-emerald-700">{queryCard.subtitle}</p>

                  {/* Today & Overall Credit/Debit Summary Grid */}
                  {queryCard.summaryStats && (
                    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <div className="rounded-lg border border-emerald-200 bg-white p-2.5">
                        <div className="text-[10px] font-bold uppercase text-slate-500">
                          {queryCard.periodLabel ? `${queryCard.periodLabel} Credit` : 'Today Sale / Credit'}
                        </div>
                        <div className="mt-0.5 text-base font-extrabold text-rose-700">
                          ₹{queryCard.summaryStats.todayUdhar.toLocaleString('en-IN')}
                        </div>
                      </div>
                      <div className="rounded-lg border border-emerald-200 bg-white p-2.5">
                        <div className="text-[10px] font-bold uppercase text-slate-500">
                          {queryCard.periodLabel ? `${queryCard.periodLabel} Received` : 'Today Received'}
                        </div>
                        <div className="mt-0.5 text-base font-extrabold text-emerald-700">
                          ₹{queryCard.summaryStats.todayJama.toLocaleString('en-IN')}
                        </div>
                      </div>
                      <div className="rounded-lg border border-emerald-200 bg-white p-2.5">
                        <div className="text-[10px] font-bold uppercase text-slate-500">
                          Overall Receivable
                        </div>
                        <div className="mt-0.5 text-base font-extrabold text-indigo-700">
                          ₹{queryCard.summaryStats.overallReceivable.toLocaleString('en-IN')}
                        </div>
                      </div>
                      <div className="rounded-lg border border-emerald-200 bg-white p-2.5">
                        <div className="text-[10px] font-bold uppercase text-slate-500">
                          Advances We Owe
                        </div>
                        <div className="mt-0.5 text-base font-extrabold text-amber-700">
                          ₹{queryCard.summaryStats.overallWeOwe.toLocaleString('en-IN')}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Pending Receivables Users List */}
                  {queryCard.pendingCustomers && queryCard.pendingCustomers.length > 0 && (
                    <div className="mt-3 max-h-60 space-y-2 overflow-y-auto">
                      {queryCard.pendingCustomers.map(({ customer, balance, daysOverdue }) => (
                        <div
                          key={customer.id}
                          className="flex items-center justify-between rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs"
                        >
                          <div>
                            <div className="font-bold text-slate-900">{customer.name}</div>
                            <div className="text-[11px] text-slate-500">
                              {[customer.fatherOrSpouseName, customer.addressOrLandmark, `${daysOverdue}d`]
                                .filter(Boolean)
                                .join(' • ')}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-sm font-extrabold text-rose-700">
                              ₹{balance.toLocaleString('en-IN')}
                            </div>
                            {customer.optInReminders && customer.phone && !customer.promisedPayDate && (
                              <button
                                type="button"
                                onClick={() => handleDraftReminderForCustomer(customer.id)}
                                className="text-[10px] font-bold text-indigo-600 hover:underline"
                              >
                                Draft Reminder
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
          </section>

          {/* Live 4-Stage Pipeline Visualizer (hidden for now; toggle SHOW_PIPELINE_TRACE) */}
          {SHOW_PIPELINE_TRACE && <PipelineVisualizer trace={latestTrace} />}

          {/* Proactive Insights Strip */}
          {insights.length > 0 && (
            <section className="space-y-2">
              <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Proactive Spoken Insights ({insights.length})
              </h2>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {insights.map((alert) => {
                  const isCritical = alert.severity === 'CRITICAL';
                  const cust = alert.customerId ? ledger.getCustomerById(alert.customerId) : undefined;
                  return (
                    <div
                      key={alert.id}
                      className={`flex flex-col justify-between gap-2 rounded-xl border p-3.5 ${isCritical
                        ? 'border-rose-200 bg-rose-50/70'
                        : 'border-amber-200 bg-amber-50/70'
                        }`}
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <span
                            className={`text-xs font-bold ${isCritical ? 'text-rose-800' : 'text-amber-900'
                              }`}
                          >
                            {alert.title}
                          </span>
                          <span className="rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                            {alert.kind === 'CREDIT_AGING' ? 'Aging' : 'Low Stock'}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-700">"{alert.spokenMessage}"</p>
                      </div>

                      {alert.kind === 'CREDIT_AGING' && cust && (
                        <div className="flex items-center justify-between pt-1">
                          {!cust.optInReminders ? (
                            <span className="text-[11px] font-semibold text-slate-500">
                              Opted-out of reminders
                            </span>
                          ) : cust.promisedPayDate ? (
                            <span className="text-[11px] font-semibold text-indigo-700">
                              Paused until promise: {cust.promisedPayDate}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleDraftReminderForCustomer(cust.id)}
                              className="flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                            >
                              <Send className="h-3 w-3" /> Draft Polite Reminder ({cust.preferredLang})
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Main Workspace Tabs (Desktop Horizontal Bar — hidden on mobile where Bottom Nav is used) */}
          <section>
            <div className="mb-3 hidden gap-2 border-b border-slate-200 pb-2 md:flex">
              <button
                type="button"
                onClick={() => setActiveTab('ledger')}
                className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold ${activeTab === 'ledger'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white text-slate-600 hover:bg-slate-100'
                  }`}
              >
                <BookOpen className="h-3.5 w-3.5" /> Ledger ({entries.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('profiles')}
                className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold ${activeTab === 'profiles'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white text-slate-600 hover:bg-slate-100'
                  }`}
              >
                <Users className="h-3.5 w-3.5" /> User Profiles ({customers.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('reminders')}
                className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold ${activeTab === 'reminders'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white text-slate-600 hover:bg-slate-100'
                  }`}
              >
                <Bell className="h-3.5 w-3.5" /> Reminder Approval Queue (
                {reminders.filter((r) => r.status === 'PENDING_APPROVAL').length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('stock')}
                className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold ${activeTab === 'stock'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white text-slate-600 hover:bg-slate-100'
                  }`}
              >
                <Package className="h-3.5 w-3.5" /> Kirana Stock ({products.length})
              </button>
            </div>

            {activeTab === 'ledger' && (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {/* Customer Balances */}
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900">Customer Khata Balances</h3>
                    <button
                      type="button"
                      onClick={() => {
                        setAddProfileInitialName('');
                        setShowAddProfileModal(true);
                      }}
                      className="flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
                    >
                      <UserPlus className="h-3 w-3" /> Add Profile
                    </button>
                  </div>
                  {customers.length === 0 ? (
                    <p className="rounded-lg bg-slate-50 p-4 text-center text-xs text-slate-500">
                      No user profiles yet. Speak a transaction or click &quot;Add Profile&quot; to create your first customer.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {customers.map((c) => {
                        const bal = ledger.getCustomerBalance(c.id);
                        const days = ledger.getOldestUnpaidUdharDays(c.id);
                        return (
                          <div
                            key={c.id}
                            className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2.5"
                          >
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-bold text-slate-900">{c.name}</span>
                                <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                                  {c.preferredLang}
                                </span>
                                {!c.optInReminders && (
                                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                    Opt-Out
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {[c.fatherOrSpouseName, c.addressOrLandmark, `PIN: ${c.pin}`]
                                  .filter(Boolean)
                                  .join(' • ')}{' '}
                                • {days > 0 ? `Oldest unpaid: ${days}d` : 'Clear'}
                                {c.promisedPayDate ? ` • Promised: ${c.promisedPayDate}` : ''}
                              </div>
                            </div>
                            <div className="text-right">
                              <div
                                className={`text-sm font-extrabold ${bal > 0
                                  ? 'text-rose-700'
                                  : bal < 0
                                    ? 'text-indigo-700'
                                    : 'text-emerald-700'
                                  }`}
                              >
                                {bal < 0
                                  ? `We Owe ₹${Math.abs(bal).toLocaleString('en-IN')}`
                                  : `₹${bal.toLocaleString('en-IN')}`}
                              </div>
                              {bal > 0 && c.optInReminders && !c.promisedPayDate && (
                                <button
                                  type="button"
                                  onClick={() => handleDraftReminderForCustomer(c.id)}
                                  className="mt-0.5 text-[11px] font-semibold text-indigo-600 hover:underline"
                                >
                                  Draft Reminder
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Ledger Entries */}
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <h3 className="mb-3 text-sm font-bold text-slate-900">
                    Ledger Entries
                  </h3>
                  {entries.length === 0 ? (
                    <p className="rounded-lg bg-slate-50 p-4 text-center text-xs text-slate-500">
                      No ledger entries yet. Speak or type a transaction to append the first SHA-256 hash-chained block.
                    </p>
                  ) : (
                    <div className="max-h-96 space-y-2 overflow-y-auto">
                      {[...entries].reverse().map((e) => (
                        <div
                          key={e.id}
                          className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-slate-900">
                              #{e.index} • {e.customerName}
                            </span>
                            <span
                              className={`rounded px-2 py-0.5 font-bold ${e.type === 'UDHAR'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-emerald-100 text-emerald-800'
                                }`}
                            >
                              {e.type === 'UDHAR' ? '+' : '-'}₹{e.amount.toLocaleString('en-IN')}{' '}
                              ({e.type})
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-600">"{e.rawTranscript}"</p>
                          <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-slate-400">
                            <span>SHA256: {e.hash.slice(0, 20)}…</span>
                            <span>{new Date(e.timestamp).toLocaleDateString('en-IN')}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'profiles' && (
              <UserProfilesTable
                profiles={customers}
                ledger={ledger}
                search={profileSearch}
                onSearchChange={setProfileSearch}
                onOpenAddProfile={() => {
                  setAddProfileInitialName('');
                  setShowAddProfileModal(true);
                }}
              />
            )}

            {activeTab === 'reminders' && (
              <ReminderQueue
                reminders={reminders}
                customers={customers}
                simulatedNow={simulatedNow}
                voiceReplyText={reminderVoiceReply}
                onApproveSend={handleApproveReminder}
                onLogPromise={handleLogPromise}
              />
            )}

            {activeTab === 'stock' && (
              <div className="space-y-3">
                {products.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
                    No products in stock yet. Add products as you stock your Kirana shop.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {products.map((p) => {
                      const low = p.stockQty <= p.lowStockThreshold;
                      return (
                        <div
                          key={p.id}
                          className={`rounded-xl border p-4 shadow-xs ${low ? 'border-amber-300 bg-amber-50/70' : 'border-slate-200 bg-white'
                            }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-bold text-slate-900">{p.name}</span>
                            <span className="text-xs font-semibold text-slate-600">
                              ₹{p.pricePerUnit}/{p.unit}
                            </span>
                          </div>
                          <div className="mt-2 flex items-baseline justify-between">
                            <span
                              className={`text-xl font-extrabold ${low ? 'text-amber-800' : 'text-slate-900'
                                }`}
                            >
                              {p.stockQty} {p.unit}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              Threshold: {p.lowStockThreshold} {p.unit}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-500">
                            Aliases: {p.aliases.slice(0, 4).join(', ')}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>
        </main>

        {/* Floating Live Wave & Transcript Overlay above Bottom Toolbar when a Modal is Open */}
        {isListening && (showAddProfileModal || showCustomerView) && (
          <div className="fixed inset-x-0 bottom-20 z-[60] mx-auto max-w-lg px-3">
            <VoiceWaveBar
              isListening={isListening}
              liveTranscript={liveTranscript}
              nativeTranscript={liveNativeTranscript}
              romanTranscript={liveRomanTranscript}
              activeLang={lang}
              isInterim={isInterim}
              detectedDialect={detectedDialect}
            />
          </div>
        )}

        {/* Global Fixed Bottom Toolbar with Center Voice Button (Always Visible on Every Screen & Modal) */}
        <nav
          aria-label="Global Bottom Navigation & Voice Bar"
          className="safe-bottom fixed inset-x-0 bottom-0 z-[60] border-t border-slate-200 bg-white/95 px-2 pt-1.5 shadow-[0_-4px_24px_rgba(15,23,42,0.10)] backdrop-blur-md"
        >
          <div className="mx-auto grid max-w-lg grid-cols-5 items-end gap-1">
            <button
              type="button"
              onClick={() => {
                setShowAddProfileModal(false);
                setShowCustomerView(false);
                setActiveTab('ledger');
              }}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-bold ${activeTab === 'ledger' && !showAddProfileModal && !showCustomerView
                ? 'text-indigo-600'
                : 'text-slate-500'
                }`}
            >
              <BookOpen className="h-5 w-5" />
              <span>Ledger</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShowAddProfileModal(false);
                setShowCustomerView(false);
                setActiveTab('profiles');
              }}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-bold ${activeTab === 'profiles' || showAddProfileModal ? 'text-indigo-600' : 'text-slate-500'
                }`}
            >
              <Users className="h-5 w-5" />
              <span>Profiles</span>
            </button>

            {/* Center Fixed Global Voice Button (Tap or Hold Continuously) */}
            <div className="flex flex-col items-center">
              <button
                type="button"
                onPointerDown={handleMicPointerDown}
                onPointerUp={handleMicPointerUp}
                onPointerCancel={handleMicPointerCancel}
                onContextMenu={(e) => e.preventDefault()}
                aria-label="Global Voice Button (Tap or Hold)"
                title="Tap to speak or Hold continuously to fill the current screen"
                className={`-mt-6 flex h-14 w-14 select-none touch-none items-center justify-center rounded-full shadow-lg transition active:scale-95 ${isListening
                  ? 'animate-pulse bg-rose-600 text-white ring-4 ring-rose-200'
                  : 'bg-indigo-600 text-white ring-4 ring-white hover:bg-indigo-700'
                  }`}
              >
                {isListening ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
              </button>
              <span className="mt-0.5 text-[10px] font-bold text-indigo-700">
                {isHoldToTalk
                  ? 'Holding…'
                  : isListening
                    ? 'Listening'
                    : showAddProfileModal
                      ? 'Fill Profile'
                      : showCustomerView
                        ? 'Speak PIN'
                        : activeTab === 'profiles'
                          ? 'Search'
                          : 'Bolo / Hold'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                setShowAddProfileModal(false);
                setShowCustomerView(false);
                setActiveTab('reminders');
              }}
              className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-bold ${activeTab === 'reminders' && !showAddProfileModal && !showCustomerView
                ? 'text-indigo-600'
                : 'text-slate-500'
                }`}
            >
              <Bell className="h-5 w-5" />
              {pendingReminderCount > 0 && (
                <span className="absolute right-3 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-extrabold text-white">
                  {pendingReminderCount}
                </span>
              )}
              <span>Remind</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShowAddProfileModal(false);
                setShowCustomerView(false);
                setActiveTab('stock');
              }}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-bold ${activeTab === 'stock' && !showAddProfileModal && !showCustomerView
                ? 'text-indigo-600'
                : 'text-slate-500'
                }`}
            >
              <Package className="h-5 w-5" />
              <span>Stock</span>
            </button>
          </div>
        </nav>

        {showInstallGuide && (
          <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-900/60 p-0 backdrop-blur-xs sm:items-center sm:p-4">
            <div className="safe-bottom w-full max-w-md rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl sm:p-6">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div className="flex items-center gap-2">
                  <Download className="h-5 w-5 text-indigo-600" />
                  <h2 className="text-base font-bold text-slate-900">Install Bol Khata App</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowInstallGuide(false)}
                  className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="mt-3 space-y-3 text-xs text-slate-700">
                <div className="rounded-xl border border-indigo-100 bg-indigo-50/70 p-3">
                  <div className="font-bold text-indigo-950">iPhone / iPad (Safari)</div>
                  <ol className="mt-1 list-decimal space-y-1 pl-4">
                    <li>Tap the <strong>Share</strong> icon (square with upward arrow) at the bottom of Safari.</li>
                    <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                    <li>Tap <strong>Add</strong> — Bol Khata will open like a native app!</li>
                  </ol>
                </div>
                <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 p-3">
                  <div className="font-bold text-emerald-950">Android (Chrome)</div>
                  <ol className="mt-1 list-decimal space-y-1 pl-4">
                    <li>Tap the <strong>⋮ Menu</strong> icon in the top-right of Chrome.</li>
                    <li>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                  </ol>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                className="mt-4 w-full rounded-xl bg-indigo-600 py-2.5 text-xs font-bold text-white hover:bg-indigo-700"
              >
                Got it
              </button>
            </div>
          </div>
        )}

        {showClearConfirm && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 backdrop-blur-xs sm:items-center sm:p-4">
            <div className="safe-bottom w-full max-w-md rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl sm:p-6">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-600">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Clear All Local Data?
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    This will permanently delete all local data from this device and cannot be undone:
                  </p>
                  <ul className="mt-2 space-y-1 rounded-lg bg-rose-50/70 p-2.5 text-xs font-medium text-rose-900">
                    <li>• {customers.length} user profile(s) (`user_profiles`)</li>
                    <li>• {entries.length} hash-chained ledger entry(ies)</li>
                    <li>• {products.length} product stock item(s)</li>
                    <li>• {reminders.length} reminder draft(s)</li>
                  </ul>
                </div>
              </div>

              <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setShowClearConfirm(false)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 sm:w-auto sm:py-2"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void ledger.resetAll().then(() => {
                      setShowClearConfirm(false);
                      setOnboardingDone(false);
                      setPendingDraft(null);
                      setQueryCard(null);
                      setLatestTrace(null);
                      setLiveTranscript('');
                      setDetectedDialect(null);
                      setStatusBanner('All local data cleared.');
                      refreshState();
                    });
                  }}
                  className="w-full rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-rose-700 sm:w-auto sm:py-2"
                >
                  Yes, Clear Everything
                </button>
              </div>
            </div>
          </div>
        )}

        {showAddProfileModal && (
          <AddUserProfileModal
            initialName={addProfileInitialName}
            activeLang={lang}
            voiceFillData={profileVoiceFill}
            pendingTransaction={
              pendingDraft && (pendingDraft.needsProfileCreation || pendingDraft.action === 'DISAMBIGUATE')
                ? pendingDraft
                : null
            }
            existingProfiles={customers}
            onClose={() => setShowAddProfileModal(false)}
            onCreateProfile={(input) => {
              const created = ledger.addCustomer(input);
              setShowAddProfileModal(false);
              refreshState();

              if (pendingDraft && (pendingDraft.intent === 'RECORD_UDHAR' || pendingDraft.intent === 'RECORD_JAMA')) {
                const updated: ParsedIntent = {
                  ...pendingDraft,
                  customerName: created.name,
                  action: 'AUTO_SELECT',
                  needsProfileCreation: false,
                  overallConfidence: 1.0,
                  customerMatch: {
                    query: created.name,
                    normalizedQuery: created.name.toLowerCase(),
                    action: 'AUTO_SELECT',
                    bestMatch: {
                      entity: created,
                      score: 1.0,
                      phoneticKey: created.name.toLowerCase(),
                      matchedTerm: created.name,
                    },
                    candidates: [],
                    confidence: 1.0,
                  },
                };
                const confirmText = buildConfirmationPrompt(updated);
                setPendingDraft(updated);
                setStatusBanner(`Profile created for ${created.name} (${created.fatherOrSpouseName ?? created.phone}). Confirm transaction below.`);
                void ttsRef.current.speak(confirmText, lang);
              } else {
                setStatusBanner(`New user profile saved for ${created.name} in user_profiles table.`);
              }
            }}
          />
        )}

        {showCustomerView && (
          <CustomerViewModal
            ledger={ledger}
            voiceUtterance={customerVoiceUtterance}
            onClose={() => setShowCustomerView(false)}
            onAskCustomerQuery={(customerId, transcript) => {
              const resp = executeVoiceQuery(
                {
                  intent: 'CUSTOMER_SELF_INQUIRY',
                  rawTranscript: transcript,
                  cleanedTranscript: transcript,
                  retractions: [],
                  customerMatch: null,
                  items: [],
                  overallConfidence: 1,
                  action: 'AUTO_SELECT',
                  usedLlmFallback: false,
                },
                ledger,
                { activeCustomerViewId: customerId, lang },
              );
              void ttsRef.current.speak(resp.spokenMessage, lang);
              return resp;
            }}
          />
        )}
      </div>
    );
  }
