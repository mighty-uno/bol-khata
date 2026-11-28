# Architectural Decisions (ADR) — Bol Khata

This document records the core engineering, product, and architectural decisions for **Bol Khata**, a voice-first, offline-capable Kirana voice ledger designed for Indian shopkeepers speaking Hindi, Hinglish, and regional-accented English.

---

## ADR-001: Hybrid Speech-to-JSON Pipeline (Groq GPT-OSS 20B + Local Phonetic Fallback)
- **Decision**: Pair **Groq `openai/gpt-oss-20b`** (via strict `json_schema` structured outputs) for Text-to-JSON transaction extraction when online with a deterministic local fallback pipeline (`Phonetic Normalizer` → `Retraction/Fumble Parser` → `Fuzzy Entity Matcher`) that runs 100% offline.
- **Security & Architecture**:
  - `LLM_API_KEY` in `src/.env` is read **server-side** by a Vite dev-server middleware (`POST /api/groq-extract` in `vite.config.ts`) and forwarded to `https://api.groq.com/openai/v1/chat/completions`, keeping the Groq API key out of the browser bundle.
  - Every JSON output from `openai/gpt-oss-20b` (`{ intent, customerName, items[], quantity, unit, amount, paymentType }`) is still validated against the shop's local `customers` and `products` DB using our phonetic matcher and confidence gate (`>85%`, `50–85%`, `<50%`).
  - When offline (or if Groq is unreachable), the app seamlessly falls back to 100% local phonetic matching + IndexedDB and queues unparsed requests without throwing.

## ADR-002: Pluggable `STTProvider` Abstraction (Chrome Web Speech API Primary)
- **Decision**: Use **Chrome-based Web Speech API** (`WebSpeechSTTProvider` with `interimResults = true`) as the **primary voice recognition provider**, behind a pluggable `STTProvider` interface with fallback/testing implementations:
  1. `WebSpeechSTTProvider` **(Primary)**: Uses Chrome's native `SpeechRecognition` / `webkitSpeechRecognition` defaulting to `hi-IN` (captures Hinglish well) with runtime language switching (`en-IN`, `mr-IN`, `ta-IN`, `bn-IN`) and **real-time interim transcript streaming** (`interimResults = true`).
  2. `WhisperSTTProvider` **(Optional Noisy-Shop Fallback)**: Ready-to-plug adapter for `whisper-large-v3` / `indic-whisper` via Groq or a self-hosted local endpoint.
  3. `SimulatedSTTProvider`: Deterministic transcript injector powering the Hackathon Demo Mode and automated tests without requiring microphone permissions.
- **Live Voice UX & Real-Time Dialect Detection (`VoiceWaveBar.tsx` + `dialectDetector.ts`)**:
  - Clicking the voice button immediately renders a reactive **Web Audio API wave animation** (`AnalyserNode` with smooth animated fallback).
  - As the user speaks, interim transcripts render in real time while `detectLanguageAndDialect()` identifies the speaker's **language & regional dialect** (Hindi, Hinglish, Bhojpuri/Purvanchali, Marathi/Bambaiya, Tanglish/Tamil, Banglish/Bengali, Indian English) from Unicode scripts and regional lexicons.
- **Rationale**: Zero API-key friction, zero per-minute STT cost, instant real-time streaming feedback in Chrome, and guaranteed zero unhandled promise rejections on mic timeouts or empty noise transcripts.

## ADR-003: Indian Phonetic Normalizer + Levenshtein Hybrid Matcher
- **Decision**: Build a custom phonetic normalizer (`fumbleResolver.ts`) tailored to Indian accents and STT confusions (`v/w`, `s/sh`, `z/j`, `aa/a`, `ee/i`, `oo/u`, `ph/f`, aspirated consonant softening, repeated-letter collapse, and Devanagari-to-Latin transliteration for common Hindi vocabulary/numerals).
- **Confidence Thresholds**:
  - **`> 85%`**: Auto-select entity and proceed to spoken TTS confirmation.
  - **`50% – 85%`**: Trigger **Disambiguation Mode** (e.g., *"Kya aap Sajal ki baat kar rahe hain, ya Sujal ki?"*).
  - **`< 50%`**: Ask the shopkeeper to repeat or confirm creating a new customer/product.
- **Rationale**: Standard English Soundex/Metaphone fails on Indian names (`Sajal`/`Sejal`/`Sajjal`, `Vikas`/`Wikas`, `Zoya`/`Joya`) and grocery terms (`cheeni`/`chini`, `aata`/`atta`, `chawal`/`chaval`).

## ADR-004: Mid-Sentence Self-Correction (Retraction) Parser
- **Decision**: Parse retraction markers (`nahi`, `matlab`, `sorry`, `galti se`, `cancel` and Devanagari equivalents) right-to-left over clause boundaries so corrections replace only the intended slot (quantity, amount, item, or customer) while preserving earlier valid context.
- **Example**:
  - `"Sajal ke 500... nahi 400 rupaye likho"` → preserves `Sajal`, replaces `500` with `400`.
  - `"2 kilo... nahi 3 kilo chini"` → preserves `chini`, replaces `2 kilo` with `3 kilo`.

## ADR-005: Tamper-Proof Hash-Chained Ledger (`ledgerEngine.ts`)
- **Decision**: Store every transaction (`UDHAR` / `JAMA`) as an append-only ledger entry linked to the previous entry via a deterministic SHA-256 hash (`prevHash` → `hash`).
- **Rationale**: Builds mutual trust between shopkeepers and customers. In **Customer View (QR / PIN Mode)**, a customer can ask *"Mera kitna hisaab hai?"* and independently see that their ledger chain is cryptographically intact (`verifyChainIntegrity()`).

## ADR-006: Respectful Reminder Gatekeeper (`reminderService.ts`)
- **Decision**: Reminders are **never** auto-sent. Every reminder enters an Approval Queue and requires explicit shopkeeper action (one-tap "Approve & Send via WhatsApp" or voice command `"Bhej do"`).
- **Hard Guardrails**:
  1. **Quiet Hours**: Strictly block reminder generation between **9:00 PM (21:00)** and **9:00 AM (09:00)**.
  2. **Opt-Out Compliance**: Strictly exclude customers with `optInReminders === false`.
  3. **Promise-to-Pay Pause**: Parse relative date replies (`"Sunday ko dunga"`, `"Agle mahine ki 5 tarikh ko"`, `"Kal dunga"`) into `promisedPayDate` and automatically pause reminders until after that date.
  4. **Customer Language**: Draft messages in each customer's `preferredLang`.

## ADR-007: Offline-First Persistence (Separate `user_profiles` Table + IndexedDB)
- **Decision**: Maintain a dedicated **`user_profiles`** IndexedDB object store (`DB_VERSION = 2`, indexed by `name` and `phone`) separate from ledger/inventory state (`app_state`), with automatic in-memory fallback for Node/Vitest.
- **Same-Name & Missing-Profile Identification Rules**:
  - Every user profile stores unique identification fields: `phone` (10-digit unique mobile), `fatherOrSpouseName` (e.g., `S/o Mohan Lal`), `addressOrLandmark`, and `identifierTag` (e.g., `Auto Wale`).
  - Before recording a transaction, the pipeline verifies whether the user profile exists in `user_profiles`:
    - **Not found (`needsProfileCreation: true`)**: Prompts the shopkeeper with an **Add User Profile** modal pre-filled with the spoken name and pending transaction before committing.
    - **Multiple profiles share the same name (`hasDuplicateNames: true`)**: Never auto-selects; forces **Disambiguation Mode** displaying each profile's `S/o`, landmark, tag, and last 4 phone digits (plus an option to add a new profile with the same name).
- **Rationale**: In Indian Kirana shops, multiple customers routinely share the same first name (e.g., two `Rahul`s). Separating `user_profiles` and requiring identifying metadata prevents misattributed credit entries.

## ADR-008: Mobile-First PWA Architecture → Desktop Responsive
- **Decision**: Build Bol Khata as an installable **Progressive Web App** (`public/manifest.webmanifest`, `public/sw.js`, `public/icon.svg`, `beforeinstallprompt` install button, iOS/Android safe-area insets) designed **mobile-first** for one-handed counter use, scaling up smoothly to tablet and desktop viewports.
- **Responsive Breakpoint Strategy**:
  - **Mobile (`< 768px`)**: Single-row compact app bar + collapsible settings drawer, bottom navigation bar (`Ledger`, `Profiles`, `Reminders`, `Stock`) with a raised **center Push-to-Talk Voice FAB** at thumb reach, stacked User Profile cards (zero horizontal scroll), and bottom-sheet modals.
  - **Desktop (`>= 768px`)**: Inline top-bar controls, horizontal tab strip, 2-column ledger/balance grid, 4-column pipeline trace, and full multi-column User Profiles table.
