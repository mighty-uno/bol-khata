import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Globe2,
  Mic,
  MicOff,
  RotateCcw,
  Store,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  detectLanguageAndDialect,
  type DialectDetectionResult,
} from '../engine/dialectDetector';
import { GroqGptOssProvider } from '../engine/llmFallback';
import { WebSpeechSTTProvider, WhisperSTTProvider } from '../engine/sttProvider';
import { parseConfirmationResponse, VoiceConfirmEngine } from '../engine/voiceConfirm';
import type { STTProvider, StoreProfile, SupportedLang } from '../types/domain';
import { VoiceWaveBar } from './VoiceWaveBar';

interface SplashAndOnboardingProps {
  isDbReady: boolean;
  existingStore: StoreProfile | null;
  onComplete: (store: StoreProfile) => void;
  onRegisterStore: (input: {
    shopName: string;
    ownerName: string;
    phone: string;
    cityOrArea?: string;
    detectedLanguage: SupportedLang;
    detectedDialect: string;
    sampleUtterance?: string;
  }) => StoreProfile;
}

const LANG_OPTIONS: Array<{ code: SupportedLang; label: string }> = [
  { code: 'hi-IN', label: 'हिन्दी / Hinglish (hi-IN)' },
  { code: 'en-IN', label: 'English India (en-IN)' },
  { code: 'mr-IN', label: 'मराठी (mr-IN)' },
  { code: 'ta-IN', label: 'தமிழ் (ta-IN)' },
  { code: 'bn-IN', label: 'বাংলা (bn-IN)' },
];

interface DialectRegistrationCopy {
  stepTag: string;
  heading: string;
  spokenPrompt: string;
  speakBtn: string;
  shopLabel: string;
  shopPlaceholder: string;
  ownerLabel: string;
  ownerPlaceholder: string;
  phoneLabel: string;
  phonePlaceholder: string;
  areaLabel: string;
  areaPlaceholder: string;
  submitLabel: string;
}

function getDialectRegistrationCopy(
  langCode: SupportedLang,
  dialect?: string,
  groqPrompt?: string,
): DialectRegistrationCopy {
  const d = (dialect ?? '').toLowerCase();

  if (d.includes('bhojpuri') || d.includes('purvanchal')) {
    return {
      stepTag: 'Step 2 of 2 • Bhojpuri Setup',
      heading: 'Apan dukaan ke jaankari batayi',
      spokenPrompt:
        groqPrompt || 'Apan dukaan ke naam, apan naam aur mobile number batayi.',
      speakBtn: 'Bol ke bhari (Mic dabayein)',
      shopLabel: 'Dukaan ke Naam *',
      shopPlaceholder: 'Jaise: Sharma Kirana Dukaan',
      ownerLabel: 'Aapke Naam *',
      ownerPlaceholder: 'Jaise: Himanshu Sharma',
      phoneLabel: 'Mobile Number *',
      phonePlaceholder: '10 ank ke mobile number',
      areaLabel: 'Mohalla / Shahar (Optional)',
      areaPlaceholder: 'Jaise: Main Bazaar, Varanasi',
      submitLabel: 'Khata Shuru Kari',
    };
  }

  if (d.includes('marathi') || d.includes('bambaiya') || langCode === 'mr-IN') {
    return {
      stepTag: 'Step 2 of 2 • Marathi Setup',
      heading: 'Tumchya dukanachi mahiti sanga',
      spokenPrompt:
        groqPrompt || 'Tumchya dukanache naav, tumche naav ani mobile number sanga.',
      speakBtn: 'Bolun mahiti bhara (Mic)',
      shopLabel: 'Dukanache Naav *',
      shopPlaceholder: 'Udaharan: Patil Kirana Store',
      ownerLabel: 'Malakache Naav *',
      ownerPlaceholder: 'Udaharan: Ramesh Patil',
      phoneLabel: 'Mobile Number *',
      phonePlaceholder: '10 anki mobile number',
      areaLabel: 'Bhag / Shahar (Optional)',
      areaPlaceholder: 'Udaharan: Shivaji Chowk, Pune',
      submitLabel: 'Khata Suru Kara',
    };
  }

  if (d.includes('tanglish') || langCode === 'ta-IN') {
    return {
      stepTag: 'Step 2 of 2 • Tamil Setup',
      heading: 'Ungal kadai vivarangal sollunga',
      spokenPrompt:
        groqPrompt || 'Ungal kadai peyar, ungal peyar matrum mobile number sollunga.',
      speakBtn: 'Pesi nirappunga (Mic)',
      shopLabel: 'Kadai Peyar *',
      shopPlaceholder: 'Ex: Karthik Maligai Kadai',
      ownerLabel: 'Ungal Peyar *',
      ownerPlaceholder: 'Ex: Karthik',
      phoneLabel: 'Mobile Number *',
      phonePlaceholder: '10 digit mobile number',
      areaLabel: 'Idam / Oor (Optional)',
      areaPlaceholder: 'Ex: Temple Street, Chennai',
      submitLabel: 'Kanakku Thodangunga',
    };
  }

  if (d.includes('banglish') || langCode === 'bn-IN') {
    return {
      stepTag: 'Step 2 of 2 • Bengali Setup',
      heading: 'Apnar dokaner tothyo bolun',
      spokenPrompt:
        groqPrompt || 'Apnar dokaner naam, apnar naam ar mobile number bolun.',
      speakBtn: 'Bole puron korun (Mic)',
      shopLabel: 'Dokaner Naam *',
      shopPlaceholder: 'Jemon: Sen Mudikhana',
      ownerLabel: 'Apnar Naam *',
      ownerPlaceholder: 'Jemon: Subhajit Sen',
      phoneLabel: 'Mobile Number *',
      phonePlaceholder: '10 digit mobile number',
      areaLabel: 'Elaka / Shohor (Optional)',
      areaPlaceholder: 'Jemon: Salt Lake, Kolkata',
      submitLabel: 'Khata Shuru Korun',
    };
  }

  if (langCode === 'en-IN') {
    return {
      stepTag: 'Step 2 of 2 • Store Setup',
      heading: 'Tell us your store details',
      spokenPrompt:
        groqPrompt || 'Please share your store name, your name, and mobile number.',
      speakBtn: 'Speak details to auto-fill',
      shopLabel: 'Store Name *',
      shopPlaceholder: 'e.g., Sharma Grocery Store',
      ownerLabel: 'Owner Name *',
      ownerPlaceholder: 'e.g., Himanshu Sharma',
      phoneLabel: 'Mobile Number *',
      phonePlaceholder: '10-digit mobile number',
      areaLabel: 'Area / City (Optional)',
      areaPlaceholder: 'e.g., Main Market, Indore',
      submitLabel: 'Save & Open Khata',
    };
  }

  // Default Hindi / Hinglish
  return {
    stepTag: 'Step 2 of 2 • Hinglish Setup',
    heading: 'Apni dukaan ki jaankari batayein',
    spokenPrompt:
      groqPrompt || 'Apni dukaan ka naam, apna naam aur mobile number batayein.',
    speakBtn: 'Bol kar bharein (Mic dabayein)',
    shopLabel: 'Dukaan ka Naam *',
    shopPlaceholder: 'Jaise: Sharma Kirana Store',
    ownerLabel: 'Aapka Naam *',
    ownerPlaceholder: 'Jaise: Himanshu Sharma',
    phoneLabel: 'Mobile Number *',
    phonePlaceholder: '10 ank ka mobile number',
    areaLabel: 'Mohalla / Shahar (Optional)',
    areaPlaceholder: 'Jaise: Main Bazaar, Indore',
    submitLabel: 'Save karein aur Khata kholein',
  };
}

export function SplashAndOnboarding({
  isDbReady,
  existingStore,
  onComplete,
  onRegisterStore,
}: SplashAndOnboardingProps) {
  const [phase, setPhase] = useState<'splash' | 'voice_lang' | 'register'>('splash');
  const [isListening, setIsListening] = useState(false);
  const [sampleText, setSampleText] = useState('');
  const [nativeSampleText, setNativeSampleText] = useState('');
  const [romanSampleText, setRomanSampleText] = useState('');
  const [isInterim, setIsInterim] = useState(false);
  const [speechError, setSpeechError] = useState('');
  const [detected, setDetected] = useState<DialectDetectionResult | null>(null);
  const [selectedLang, setSelectedLang] = useState<SupportedLang>('hi-IN');
  const [confirmPromptText, setConfirmPromptText] = useState('');
  const [groqRegPrompt, setGroqRegPrompt] = useState('');
  const [awaitingLangConfirm, setAwaitingLangConfirm] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [isListeningReg, setIsListeningReg] = useState(false);
  const [isHoldingReg, setIsHoldingReg] = useState(false);
  const [regTranscript, setRegTranscript] = useState('');
  const [regIsInterim, setRegIsInterim] = useState(false);
  const regHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const regHoldingRef = useRef(false);
  const regDownAtRef = useRef(0);
  const regWasListeningOnDownRef = useRef(false);

  // Store registration fields
  const [shopName, setShopName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [cityOrArea, setCityOrArea] = useState('');
  const [formError, setFormError] = useState('');

  const stt = useMemo<STTProvider>(() => {
    const whisper = new WhisperSTTProvider(
      {
        endpointUrl: '/api/groq-stt',
        model: 'whisper-large-v3',
        // Auto-detect spoken language in Step 1; lock to confirmed language in Step 2
        autoDetectLanguage: phase !== 'register',
      },
      selectedLang,
    );
    if (whisper.isSupported()) return whisper;
    return new WebSpeechSTTProvider(selectedLang);
  }, [phase, selectedLang]);
  const groq = useMemo(() => new GroqGptOssProvider(), []);
  const ttsRef = useRef<VoiceConfirmEngine>(new VoiceConfirmEngine());
  const phaseRef = useRef<'splash' | 'voice_lang' | 'register'>('splash');
  phaseRef.current = phase;
  const awaitingConfirmRef = useRef(false);
  awaitingConfirmRef.current = awaitingLangConfirm;

  const regCopy = useMemo(
    () => getDialectRegistrationCopy(selectedLang, detected?.dialect, groqRegPrompt),
    [selectedLang, detected?.dialect, groqRegPrompt],
  );

  // Speak registration instructions in the confirmed dialect when entering Step 2
  useEffect(() => {
    if (phase === 'register') {
      void ttsRef.current.speak(regCopy.spokenPrompt, selectedLang);
    }
  }, [phase, regCopy.spokenPrompt, selectedLang]);

  const buildFallbackDialectQuestion = (
    languageName: string,
    langCode: SupportedLang,
    dialect?: string,
  ): string => {
    const d = (dialect ?? '').toLowerCase();
    if (d.includes('bhojpuri') || d.includes('purvanchal')) {
      return 'Raua Bhojpuri bolat bani, ka ee sahi ba? Haan ya Naa boli.';
    }
    if (d.includes('marathi') || d.includes('bambaiya') || langCode === 'mr-IN') {
      return `Tumchi bhasha ${languageName} olakhli aahe, he barobar aahe ka? Ho ki Nahi bola.`;
    }
    if (d.includes('tanglish') || langCode === 'ta-IN') {
      return `Ungal mozhi ${languageName} ena kandariyappattathu, ithu sariya? Aam allathu Illai sollunga.`;
    }
    if (d.includes('banglish') || langCode === 'bn-IN') {
      return `Apnar bhasha ${languageName} shonakto hoyeche, eta ki thik ache? Haan ba Naa bolun.`;
    }
    if (langCode === 'en-IN') {
      return `We detected your language as ${languageName}. Is this correct? Say Yes or No.`;
    }
    return `Humne aapki bhasha ${languageName} pehchani hai, kya yeh sahi hai? Haan ya Naa bolein.`;
  };

  const refineWithGroq = async (rawText: string, fallbackDialect: DialectDetectionResult) => {
    setAnalyzing(true);
    let finalDialect = fallbackDialect;
    let promptInDialect = buildFallbackDialectQuestion(
      fallbackDialect.language,
      fallbackDialect.languageCode,
      fallbackDialect.dialect,
    );

    try {
      const ai = await groq.analyzeSpeechAndDialect(rawText);
      if (ai) {
        setSampleText(ai.correctedTranscript);
        setNativeSampleText(ai.nativeTranscript);
        setRomanSampleText(ai.romanTranscript);
        setSelectedLang(ai.languageCode);
        finalDialect = {
          language: ai.language,
          languageCode: ai.languageCode,
          dialect: ai.dialect,
          script: /[\u0900-\u097F]/.test(ai.correctedTranscript) ? 'Devanagari' : 'Latin / Hinglish',
          confidence: ai.confidence,
          matchedCues: ['Groq GPT-OSS 20B'],
        };
        setDetected(finalDialect);
        if (ai.confirmationPrompt) {
          promptInDialect = ai.confirmationPrompt;
        }
        if (ai.registrationPrompt) {
          setGroqRegPrompt(ai.registrationPrompt);
        }
      }
    } finally {
      setAnalyzing(false);
      setConfirmPromptText(promptInDialect);
      setAwaitingLangConfirm(true);
      awaitingConfirmRef.current = true;
      await ttsRef.current.speak(promptInDialect, finalDialect.languageCode);
        // Hands-free loop: auto-reopen mic only for WebSpeech (Whisper uses tap/hold-to-release)
        if (
          phaseRef.current === 'voice_lang' &&
          awaitingConfirmRef.current &&
          stt.name === 'WebSpeechSTT'
        ) {
          void startListeningForConfirmReply();
        }
      }
    };

    const startListeningForConfirmReply = async () => {
      if (!stt.isSupported()) return;
      setSpeechError('');
      setIsListening(true);
      setIsInterim(true);

      await stt.start({
        onResult: (res) => {
          if (!res.isFinal) return;
          const decision = parseConfirmationResponse(res.transcript);
          setIsListening(false);
          setIsInterim(false);
          if (decision === 'CONFIRM') {
            setAwaitingLangConfirm(false);
            setPhase('register');
          } else if (decision === 'REJECT') {
            void handleSpeakSample(true);
          } else {
            // User spoke a different phrase/language directly — re-analyze it
            setSampleText(res.transcript);
            const d = detectLanguageAndDialect(res.transcript, selectedLang);
            setDetected(d);
            setSelectedLang(d.languageCode);
            void refineWithGroq(res.transcript, d);
          }
        },
        onError: (err) => {
          setIsListening(false);
          setIsInterim(false);
          setSpeechError(err);
        },
        onEnd: () => {
          setIsListening(false);
          setIsInterim(false);
        },
      });
    };

    // Phase 1: Brief PWA splash while validating store registration in IndexedDB
    useEffect(() => {
      if (!isDbReady || phase !== 'splash') return;
      const timer = setTimeout(() => {
        if (existingStore) {
          onComplete(existingStore);
        } else {
          setPhase('voice_lang');
        }
      }, 1100);
      return () => clearTimeout(timer);
    }, [isDbReady, existingStore, phase, onComplete]);

    const handleSpeakSample = async (forceFreshSample = false) => {
      if (isListening && !forceFreshSample) {
        stt.stop();
        setIsListening(false);
        setIsInterim(false);
        return;
      }

      ttsRef.current.cancel();
      setSpeechError('');

      const isConfirmReplyMode = awaitingLangConfirm && !forceFreshSample;
      if (forceFreshSample) {
        setAwaitingLangConfirm(false);
        setDetected(null);
        setConfirmPromptText('');
        setSampleText('');
      } else if (!isConfirmReplyMode) {
        setSampleText('');
      }

      setIsListening(true);
      setIsInterim(true);

      await stt.start({
        onResult: (res) => {
          // If already awaiting language confirmation, listen for "Haan" / "Naa"
          if (isConfirmReplyMode && res.isFinal) {
            const decision = parseConfirmationResponse(res.transcript);
            if (decision === 'CONFIRM') {
              setIsListening(false);
              setIsInterim(false);
              setPhase('register');
              return;
            }
            if (decision === 'REJECT') {
              setIsListening(false);
              setIsInterim(false);
              setAwaitingLangConfirm(false);
              setDetected(null);
              setConfirmPromptText('');
              setSampleText('');
              return;
            }
          }

          setSampleText(res.transcript);
          const resDialect = detectLanguageAndDialect(res.transcript, selectedLang);
          setDetected(resDialect);
          setSelectedLang(resDialect.languageCode);
          if (res.isFinal) {
            setIsInterim(false);
            setIsListening(false);
            void refineWithGroq(res.transcript, resDialect);
          }
        },
        onError: (err) => {
          setIsListening(false);
          setIsInterim(false);
          setSpeechError(err);
        },
        onEnd: () => {
          setIsListening(false);
          setIsInterim(false);
        },
      });
    };

    const handleSampleTextChange = (val: string) => {
      setSampleText(val);
      setIsInterim(false);
      if (val.trim().length > 1) {
        const d = detectLanguageAndDialect(val, selectedLang);
        setDetected(d);
        setSelectedLang(d.languageCode);
        setConfirmPromptText(buildFallbackDialectQuestion(d.language, d.languageCode, d.dialect));
        setAwaitingLangConfirm(true);
      } else {
        setDetected(null);
        setConfirmPromptText('');
        setAwaitingLangConfirm(false);
      }
    };

    const handleRegisterSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      const cleanPhone = phone.replace(/\D/g, '');
      if (!shopName.trim()) {
        setFormError('Please enter your Store / Dukaan name.');
        return;
      }
      if (!ownerName.trim()) {
        setFormError('Please enter Shopkeeper / Owner name.');
        return;
      }
      if (cleanPhone.length < 10) {
        setFormError('Please enter a valid 10-digit mobile number.');
        return;
      }

      setFormError('');
      const registered = onRegisterStore({
        shopName: shopName.trim(),
        ownerName: ownerName.trim(),
        phone: cleanPhone,
        cityOrArea: cityOrArea.trim(),
        detectedLanguage: selectedLang,
        detectedDialect: detected?.dialect ?? 'Colloquial Hinglish',
        sampleUtterance: sampleText.trim() || undefined,
      });
      onComplete(registered);
    };

    // ── PHASE 1: PWA SPLASH SCREEN ──
    if (phase === 'splash') {
      return (
        <div className="safe-top safe-bottom flex min-h-dvh flex-col items-center justify-center bg-gradient-to-br from-indigo-700 via-indigo-600 to-violet-700 px-6 text-white">
          <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-white/15 shadow-2xl ring-1 ring-white/25 backdrop-blur-md">
            <BookOpen className="h-10 w-10 text-white" />
          </div>
          <h1 className="mt-5 text-3xl font-extrabold tracking-tight">Bol Khata</h1>

          {/* Animated Splash Wave */}
          <div className="mt-6 flex h-8 items-center gap-1.5">
            {[0.4, 0.85, 1, 0.7, 0.95, 0.5, 0.8].map((h, i) => (
              <span
                key={i}
                className="w-1.5 animate-pulse rounded-full bg-emerald-300"
                style={{
                  height: `${Math.round(h * 28)}px`,
                  animationDelay: `${i * 110}ms`,
                }}
              />
            ))}
          </div>

          <p className="mt-5 text-xs font-medium text-indigo-100">
            {!isDbReady
              ? 'Loading offline ledger…'
              : existingStore
                ? `Welcome back, ${existingStore.ownerName} • ${existingStore.shopName}`
                : 'Checking store registration…'}
          </p>
        </div>
      );
    }

    // ── PHASE 2A: VOICE LANGUAGE & DIALECT IDENTIFICATION ──
    if (phase === 'voice_lang') {
      return (
        <div className="safe-top safe-bottom flex min-h-dvh flex-col justify-between bg-slate-50 px-4 py-6 sm:items-center sm:justify-center">
          <div className="mx-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-lg sm:p-6">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white">
                <Globe2 className="h-5 w-5" />
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600">
                  Step 1 of 2 • Voice Setup
                </span>
                <h2 className="text-lg font-extrabold text-slate-900">
                  Boliye — Identify Your Language
                </h2>
              </div>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-slate-600">
              Tap the mic and speak a sentence in your natural language/dialect so Bol Khata automatically configures your voice &amp; accent:
            </p>

            <div className="mt-2.5 rounded-xl bg-indigo-50/80 p-3 text-xs text-indigo-950">
              <div className="font-semibold">Try saying:</div>
              <p className="mt-0.5 italic text-indigo-800">
                “Namaste, meri kirana dukaan hai” / “Bhau mazhi dukaan aahe” / “Hamra dukaan ba”
              </p>
            </div>

            {/* Big Center Mic Button */}
            <div className="mt-5 flex flex-col items-center">
              <button
                type="button"
                onClick={() => void handleSpeakSample()}
                aria-label="Speak to identify language"
                className={`flex h-20 w-20 items-center justify-center rounded-full shadow-lg transition active:scale-95 ${isListening
                    ? 'animate-pulse bg-rose-600 text-white ring-8 ring-rose-100'
                    : 'bg-indigo-600 text-white ring-8 ring-indigo-50 hover:bg-indigo-700'
                  }`}
              >
                {isListening ? <MicOff className="h-8 w-8" /> : <Mic className="h-8 w-8" />}
              </button>
              <span className="mt-2 text-xs font-bold text-slate-700">
                {isListening ? 'Listening… Tap to stop' : 'Tap Mic & Speak'}
              </span>
            </div>

            {/* Live Wave Animation + Real-Time Native & Roman Transcript + Dialect Badge */}
            <VoiceWaveBar
              isListening={isListening}
              liveTranscript={sampleText}
              nativeTranscript={nativeSampleText}
              romanTranscript={romanSampleText}
              activeLang={selectedLang}
              isInterim={isInterim}
              detectedDialect={detected}
            />

            {speechError && (
              <p className="mt-2 text-center text-xs font-medium text-rose-600">{speechError}</p>
            )}

            {analyzing && (
              <p className="mt-3 text-center text-xs font-semibold text-indigo-600">
                Analyzing language &amp; dialect…
              </p>
            )}

            {/* Language Confirmation Prompt Card */}
            {awaitingLangConfirm && detected && !analyzing && (
              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                  Confirm Detected Language
                </div>
                <p className="mt-1 text-sm font-bold text-emerald-950">
                  {confirmPromptText ||
                    buildFallbackDialectQuestion(detected.language, selectedLang, detected.dialect)}
                </p>
                <p className="mt-0.5 text-xs text-emerald-800">
                  Language: <strong>{detected.language} ({selectedLang})</strong> • Dialect:{' '}
                  <strong>{detected.dialect}</strong>
                </p>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={() => setPhase('register')}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-700"
                  >
                    <Check className="h-4 w-4" /> Haan, Confirm ({selectedLang})
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSpeakSample(true)}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3.5 py-2.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Speak Again
                  </button>
                </div>
              </div>
            )}

            {/* Type fallback & Language override */}
            <div className="mt-4 space-y-2.5 border-t border-slate-100 pt-4">
              <input
                type="text"
                value={sampleText}
                onChange={(e) => handleSampleTextChange(e.target.value)}
                placeholder="Or type a sample sentence in your language…"
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base focus:border-indigo-500 focus:outline-none sm:text-sm"
              />

              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-600">Or choose manually:</label>
                <select
                  value={selectedLang}
                  onChange={(e) => {
                    const code = e.target.value as SupportedLang;
                    setSelectedLang(code);
                    const found = LANG_OPTIONS.find((l) => l.code === code);
                    const langLabel = found?.label.split(' (')[0] ?? code;
                    setDetected({
                      language: langLabel,
                      languageCode: code,
                      dialect: 'Manual Selection',
                      script: 'Latin / Hinglish',
                      confidence: 1,
                      matchedCues: ['User selected'],
                    });
                    setConfirmPromptText(buildFallbackDialectQuestion(langLabel, code));
                    setAwaitingLangConfirm(true);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
                >
                  {LANG_OPTIONS.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {!awaitingLangConfirm && (
              <button
                type="button"
                onClick={() => setPhase('register')}
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Skip Voice &amp; Continue with {selectedLang} <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      );
    }

    const startRegListening = async (continuous: boolean) => {
      stt.setLanguage(selectedLang);
      setIsListeningReg(true);
      setIsHoldingReg(continuous);
      setRegIsInterim(true);
      setRegTranscript('');
      setFormError('');

      await stt.start({
        continuous,
        onResult: (res) => {
          setRegTranscript(res.transcript);
          if (res.isFinal) {
            setIsListeningReg(false);
            setIsHoldingReg(false);
            setRegIsInterim(false);
            void groq.extractRegistrationDetails(res.transcript, selectedLang).then((ext) => {
              if (!ext) return;
              if (ext.shopName) setShopName(ext.shopName);
              if (ext.ownerName) setOwnerName(ext.ownerName);
              if (ext.phone) setPhone(ext.phone);
              if (ext.cityOrArea) setCityOrArea(ext.cityOrArea);
            });
          } else {
            setRegIsInterim(true);
          }
        },
        onError: (err) => {
          setIsListeningReg(false);
          setIsHoldingReg(false);
          setRegIsInterim(false);
          setFormError(err);
        },
        onEnd: () => {
          setIsListeningReg(false);
          setIsHoldingReg(false);
          setRegIsInterim(false);
        },
      });
    };

    /**
     * Step 2 Voice Button: supports BOTH quick tap AND continuous press-and-hold!
     * Starts synchronously on pointerDown for mobile compatibility.
     */
    const handleRegPointerDown = () => {
      regDownAtRef.current = Date.now();
      regWasListeningOnDownRef.current = isListeningReg;
      if (isListeningReg) {
        stt.stop();
        setIsListeningReg(false);
        setIsHoldingReg(false);
        setRegIsInterim(false);
        return;
      }

      ttsRef.current.cancel();
      regHoldingRef.current = false;
      void startRegListening(true);

      regHoldTimerRef.current = setTimeout(() => {
        regHoldingRef.current = true;
        setIsHoldingReg(true);
      }, 350);
    };

    const handleRegPointerUp = () => {
      if (regHoldTimerRef.current) {
        clearTimeout(regHoldTimerRef.current);
        regHoldTimerRef.current = null;
      }
      if (regWasListeningOnDownRef.current) {
        regWasListeningOnDownRef.current = false;
        return;
      }
      if (regHoldingRef.current || Date.now() - regDownAtRef.current >= 350) {
        regHoldingRef.current = false;
        setIsHoldingReg(false);
        stt.stop();
      }
    };

    const handleRegPointerCancel = () => {
      if (regHoldTimerRef.current) {
        clearTimeout(regHoldTimerRef.current);
        regHoldTimerRef.current = null;
      }
      if (regHoldingRef.current) {
        regHoldingRef.current = false;
        setIsHoldingReg(false);
        stt.stop();
      }
    };

    // ── PHASE 2B: STORE / SHOPKEEPER REGISTRATION (IN CONFIRMED DIALECT) ──
    return (
      <div className="safe-top safe-bottom flex min-h-dvh flex-col justify-between bg-slate-50 px-4 py-6 sm:items-center sm:justify-center">
        <div className="mx-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-lg sm:p-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <Store className="h-5 w-5" />
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                {regCopy.stepTag}
              </span>
              <h2 className="text-lg font-extrabold text-slate-900">
                {regCopy.heading}
              </h2>
            </div>
          </div>

          <p className="mt-2.5 rounded-xl bg-emerald-50/80 px-3 py-2 text-xs font-semibold text-emerald-950">
            “{regCopy.spokenPrompt}”
          </p>

          <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl bg-indigo-50 px-3 py-2 text-xs text-indigo-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-indigo-600" />
            <span>
              Saved Preference: <strong>{selectedLang}</strong>
              {detected ? ` • ${detected.dialect}` : ''}
            </span>
            <button
              type="button"
              onClick={() => setPhase('voice_lang')}
              className="ml-auto text-[11px] font-bold text-indigo-700 underline"
            >
              Change
            </button>
          </div>

          {/* Continuous Hold-to-Talk or Tap Voice Auto-Fill Button in Confirmed Language */}
          <button
            type="button"
            onPointerDown={handleRegPointerDown}
            onPointerUp={handleRegPointerUp}
            onPointerCancel={handleRegPointerCancel}
            onContextMenu={(e) => e.preventDefault()}
            className={`mt-3 flex w-full select-none touch-none items-center justify-center gap-2 rounded-xl border py-3 text-xs font-bold transition ${isListeningReg
                ? 'animate-pulse border-rose-300 bg-rose-600 text-white shadow-md'
                : 'border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
              }`}
          >
            {isListeningReg ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            {isHoldingReg
              ? 'Holding & Listening Continuously… Release when done'
              : isListeningReg
                ? 'Listening… Tap to stop'
                : `${regCopy.speakBtn} (Tap or Hold)`}
          </button>

          <VoiceWaveBar
            isListening={isListeningReg}
            liveTranscript={regTranscript}
            activeLang={selectedLang}
            isInterim={regIsInterim}
            detectedDialect={detected}
          />

          <form onSubmit={handleRegisterSubmit} className="mt-4 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {regCopy.shopLabel}
              </label>
              <input
                type="text"
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder={regCopy.shopPlaceholder}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base focus:border-indigo-500 focus:outline-none sm:text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {regCopy.ownerLabel}
              </label>
              <input
                type="text"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder={regCopy.ownerPlaceholder}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base focus:border-indigo-500 focus:outline-none sm:text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {regCopy.phoneLabel}
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={regCopy.phonePlaceholder}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base focus:border-indigo-500 focus:outline-none sm:text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {regCopy.areaLabel}
              </label>
              <input
                type="text"
                value={cityOrArea}
                onChange={(e) => setCityOrArea(e.target.value)}
                placeholder={regCopy.areaPlaceholder}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base focus:border-indigo-500 focus:outline-none sm:text-sm"
              />
            </div>

            {formError && <p className="text-xs font-semibold text-rose-600">{formError}</p>}

            <button
              type="submit"
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white shadow-sm active:scale-[0.99] hover:bg-emerald-700"
            >
              {regCopy.submitLabel} <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>
    );
  }
