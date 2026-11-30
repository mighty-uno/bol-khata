# CLAUDE.md — Bol Khata

Project context distilled from README.md, application.md, WORKFLOW.md, DATA_FLOW.md and DECISIONS.md. Those files are the detailed source of truth; this file is the working summary.

## What this is
**Bol Khata** is an offline-first, voice-first credit ledger (*khata*) PWA for Indian kirana shopkeepers. They speak fast in Hindi, Hinglish, or Bhojpuri/Marathi/Tamil/Bengali-accented English, and they fumble words. The app turns their speech into confirmed, hash-chained UDHAR (credit) and JAMA (payment) entries. It also answers balance questions, raises proactive alerts, and drafts polite payment reminders that the shopkeeper must approve before anything is sent. It was built as a hackathon project, so the demo mode and judge-facing visualizations matter.

## Stack and commands
- React 18 + TypeScript + Vite 6 + Tailwind v4, lucide-react icons. Tests use Vitest with jsdom.
- `npm run dev` runs the dev server. `npm test` runs `vitest run`, the unit and E2E lifecycle suite. `npm run build` runs `tsc -b && vite build`.
- Deployed on Vercel (`vercel.json`): SPA rewrites, `sw.js` served with no caching, and edge functions in `api/`.

## Secrets and LLM proxy
- `LLM_API_KEY` (or `GROQ_API_KEY`) is a Groq key. It must **never** reach the browser bundle.
- In dev, middleware in `vite.config.ts` reads the key from `src/.env` or `.env` (both gitignored) and serves `POST /api/groq-extract` and `POST /api/groq-stt`.
- In prod, the Vercel edge functions `api/groq-extract.ts` and `api/groq-stt.ts` read the key from `process.env`.
- If you change one proxy, change its twin as well (the middleware in `vite.config.ts` and the edge function in `api/`).
- Models: Groq `openai/gpt-oss-20b` with a strict `json_schema` for text-to-JSON, and Groq Whisper large-v3 for the optional STT fallback.

## Pipeline (see DATA_FLOW.md for the full diagram)
Mic → `STTProvider` → retraction/fumble cleanup → intent and slot resolution → phonetic + Levenshtein entity match against the local DB → confidence gate → TTS confirmation → hash-chained ledger write → stock deduction → insights → reminder drafts → approval queue → WhatsApp/SMS deep link.

The confidence gate is the core rule and appears all over the code and tests:
- **> 85%**: auto-select the entity and go to spoken confirmation.
- **50–85%**, or **several profiles share the name** (`hasDuplicateNames`): Disambiguation Mode. Never auto-select. Show `S/o`, landmark, tag and the last 4 digits of the phone.
- **< 50%**: `needsProfileCreation`. Open the Add User Profile modal before committing.
- LLM output is **always** re-validated through the local phonetic matcher and gate. Never trust the LLM directly.

## Module map
| File | Responsibility |
|---|---|
| `src/engine/sttProvider.ts` | `STTProvider` interface. `WebSpeechSTTProvider` is the primary (Chrome, `interimResults=true`, default `hi-IN`, can switch to `en-IN`/`mr-IN`/`ta-IN`/`bn-IN`). Also `WhisperSTTProvider` and `SimulatedSTTProvider` (for demo and tests). |
| `src/engine/dialectDetector.ts` | `detectLanguageAndDialect()` uses Unicode script plus regional lexicons to detect Hindi, Hinglish, Bhojpuri, Marathi, Tanglish, Banglish and Indian English. |
| `src/engine/fumbleResolver.ts` | Indian phonetic normalizer (v/w, s/sh, z/j, aa/a, ee/i, oo/u, ph/f, aspirate softening, repeated-letter collapse, Devanagari→Latin), Levenshtein matcher, retraction parser and confidence gate. |
| `src/engine/slangLexicon.ts` | Slang → canonical keyword rewrite (e.g. "लौटाए"/"parat dile"/"ferot dilo" → `diye`). Built-ins for every language plus shopkeeper-added custom slang (localStorage). Runs first in the pipeline. No UI; add custom slang via `addCustomSlang()`. |
| `src/engine/speechPipeline.ts` | Turns a transcript into an intent and emits a `PipelineTrace` for the UI visualizer. |
| `src/engine/voiceConfirm.ts` | `speechSynthesis` readback and the Haan/Naa parser. |
| `src/engine/llmFallback.ts` | Groq extractor called through `/api/groq-extract`. When offline it queues to `pendingLlmQueue`. |
| `src/engine/ledgerEngine.ts` | Append-only SHA-256 hash chain, `verifyChainIntegrity()`, balances, stock, store registration. |
| `src/engine/queryEngine.ts` | Balance and ledger questions, plus Customer View lookups. |
| `src/engine/insightsEngine.ts` | Deterministic credit-aging alerts (warning at ≥14 days, critical at ≥21 days) and low-stock alerts. |
| `src/engine/reminderService.ts` | Reminder drafts, quiet hours, opt-out, and `parsePromiseDate()`. |
| `src/storage/db.ts` | IndexedDB (`DB_VERSION = 2`) with stores `user_profiles` (indexed by name and phone) and `app_state`. Falls back to in-memory storage under Node/Vitest. |
| `src/types/domain.ts` | `UserProfile`, `Product`, `LedgerEntry`, `PipelineTrace`, `SupportedLang`. |
| `src/components/` | `SplashAndOnboarding`, `VoiceWaveBar` (Web Audio wave and live transcript), `PipelineVisualizer`, `AddUserProfileModal`, `UserProfilesTable`, `ReminderQueue`, `CustomerViewModal`. |
| `src/engine/__tests__/` | fumble, dialectDetector, groqLlm, insightsAndReminders, queryAnalytics, userProfiles, e2eLifecycle, and `testFixtures.ts`. |

## Invariants: do not break
1. **The ledger is append-only.** `hash = SHA256(index|timestamp|customerId|type|amount|prevHash)`, and entry 0 has `prevHash = "GENESIS"`. Never mutate or delete past entries. Corrections are new entries.
2. **Reminders are never sent automatically.** The shopkeeper must tap "Approve & Send via WhatsApp" or say "Bhej do". Then the reminder is marked `SENT`.
3. **Quiet hours:** no reminder generation from 21:00 to 09:00.
4. **Opt-out:** exclude every customer with `optInReminders === false`.
5. **Promise-to-pay pause:** while `promisedPayDate >= today`, reminders stay paused. The parser handles inputs like "Sunday ko dunga", "Kal dunga" and "Agle mahine ki 5 tarikh ko". Reminders are drafted in the customer's `preferredLang`.
6. **Offline-first:** matching, ledger writes, hash checks, insights and reminders all work without the network. LLM calls queue instead of throwing.
7. **Zero unhandled promise rejections**, including on STT `no-speech`, aborted sessions, or empty or noisy transcripts.
8. **Same-name safety:** never attribute credit to an ambiguous profile. `phone` is the unique identifier, not `name`.
9. **A rejected confirmation never touches the ledger.**

## Vocabulary (used in code, tests and TTS strings)
- **Retraction markers:** nahi, matlab, sorry, galti se, cancel, plus their Devanagari forms. They are parsed right-to-left so that only the corrected slot changes. Examples: "500... nahi 400" gives 400, and "2 kilo... nahi 3 kilo chini" gives 3 kilo.
- **Confirm words:** haan, ha, ok, theek hai, likh do. **Reject words:** naa, nahi, ruko, galat.
- **Queries:** "Sajal ka kitna baaki hai?" (balance = total udhar − total jama), "Aaj kitna udhar hua?" (today's UDHAR total), "Sajal ne pichli baar kab paise diye the?" (last JAMA).
- **`paymentType`:** `UDHAR | CASH | UPI`. **Entry `type`:** `UDHAR | JAMA`.
- **`PipelineTrace` states:** `AWAITING_CONFIRMATION`, `DISAMBIGUATING`, `CONFIRMED`, `REJECTED`, `ANSWERED`. The ledger hash reads `PENDING_CONFIRMATION` until the entry is committed.

## User-facing flows (see WORKFLOW.md)
- **Splash and onboarding:** on first run the shopkeeper speaks a sample sentence to detect language and dialect, then registers the store (`StoreProfile`). A returning user is greeted by name.
- **Customer View:** a customer unlocks it with a QR token or a 4-digit PIN (demo: Sajal = `1234`). It shows only that customer's balance, history and a "Tamper-Proof Verified" badge.
- **Demo drawer ("Test Voice Scenarios"):** one-click simulated transcripts, shown as Raw Transcript → Phonetic Fumble Fix → Ledger Hash → TTS Confirmation. Keep it working because judges rely on it.
- **E2E lifecycle test path:** record udhar → fumble fix → "Haan" → 3-week aging insight → approve reminder → "Sunday ko dunga" → partial jama → final balance and hash integrity checked.

## UI layout
- Mobile-first PWA (`public/manifest.webmanifest`, `public/sw.js`, `beforeinstallprompt`, safe-area insets).
- **Below 768px:** compact app bar, bottom nav (Ledger, Profiles, Reminders, Stock) with a raised center push-to-talk FAB, stacked profile cards with no horizontal scroll, and bottom-sheet modals.
- **768px and up:** inline top bar, tab strip, 2-column ledger grid, 4-column pipeline trace, full profiles table.
