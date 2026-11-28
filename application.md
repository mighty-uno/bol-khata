# Role & Objective
Build the Voice-to-Intent and Fumble-Correction Engine for **Bol Khata**. Kirana shopkeepers speak rapidly in Hindi, Hinglish, Bhojpuri/Marathi/Tamil-accented English, and often fumble words (e.g., saying "cheeni" as "chini", "Sajal" as "Sajjal" or "Sejal", or mid-sentence corrections like "2 kilo... nahi 3 kilo chini").

# Architecture & Low-Cost Hybrid Pipeline
1. **Speech-to-Text (STT) Layer**:
   - Primary: Browser Web Speech API configured with `hi-IN` (which natively captures Hinglish well) + language switcher (`en-IN`, `mr-IN`, `ta-IN`, `bn-IN`).
   - Fallback/Provider Interface: Create an abstract `STTProvider` interface ready to plug in open-source Whisper (`whisper-large-v3` / `indic-whisper` via Groq or local endpoint) for noisy shop environments.
2. **Custom Phonetic & Fuzzy Matcher (`fumbleResolver.ts`)**:
   - Build a phonetic normalizer for Indian names and grocery items (mapping common STT confusions: `v/w`, `s/sh`, `z/j`, `aa/a`, `ee/i`, `oo/u`).
   - Match spoken customer names and items against the shop's local `customers` and `products` DB using Levenshtein distance + phonetic keys BEFORE calling any LLM.
3. **Self-Correction & Fumble Parser**:
   - Handle mid-sentence retractions (keywords: *"nahi"*, *"matlab"*, *"sorry"*, *"galti se"*, *"cancel"*). Example: *"Sajal ke 500... nahi 400 rupaye likho"* -> extracts `400`.
   - **Confidence Thresholding**:
     - `> 85% match`: Auto-select entity and move to spoken confirmation.
     - `50% - 85% match` (Fumble/Ambiguity): Trigger **Disambiguation Mode**. E.g., if "Sejal" is heard and DB has "Sajal" and "Sujal", ask via TTS: *"Kya aap Sajal ki baat kar rahe hain, ya Sujal ki?"*
     - `< 50% match`: Ask user to repeat or confirm adding a new customer/item.
4. **LLM Fallback (Structured Output Only)**:
   - Only invoke the LLM when rule-based regex + phonetic matching fails to extract `{ intent, customerName, items[], quantity, unit, amount, paymentType }`. Force strict JSON schema output.

# Deliverables for Step 2
1. Implement `fumbleResolver.ts` and `speechPipeline.ts`.
2. Build a Text-to-Speech (TTS) confirmation loop (`voiceConfirm.ts`) using `speechSynthesis` (`hi-IN` / `en-IN` voices) that reads back parsed entries: *"Sajal ke naam 2 kilo chini, 90 rupaye udhar likh dun? Haan ya Naa bolein."*
3. Listen for confirmation keywords (*"haan"*, *"ha"*, *"ok"*, *"theek hai"*, *"likh do"*) vs rejection (*"naa"*, *"nahi"*, *"ruko"*, *"galat"*).
4. Write a comprehensive test suite (`fumble.test.ts`) with 20+ noisy Hinglish transcripts covering accent typos, mid-sentence corrections, homophones, and confirmation/rejection flows.


# Role & Objective
Implement the Voice Query Engine, Proactive Insights, and Respectful Reminder Workflow for **Bol Khata**.

# Features to Build
1. **Voice Balance & Ledger Inquiry**:
   - Parse queries like *"Sajal ka kitna baaki hai?"*, *"Aaj kitna udhar hua?"*, or *"Sajal ne pichli baar kab paise diye the?"*.
   - Query `ledgerEngine.ts` and respond via spoken TTS + large visual card in the shopkeeper's language.
   - Add a **"Customer View" QR/PIN mode** on the shop's device so a customer can ask *"Mera kitna hisaab hai?"* and verify their own tamper-proof ledger.
2. **Proactive Spoken Insights (`insightsEngine.ts`)**:
   - Run deterministic checks after every transaction:
     - **Credit Aging Alert**: Flag if a customer's unpaid balance exceeds 14 or 21 days (*"Sajal ka 1,200 rupaye udhar teen hafte se badh raha hai"*).
     - **Low Stock Alert**: Trigger when product stock drops below threshold (*"Chini 3 kilo bachi hai, kal tak khatam ho jayegi"*).
3. **Respectful Reminder & Promise-to-Pay Tracker (`reminderService.ts`)**:
   - **Shopkeeper Gatekeeper**: Generate polite reminder drafts (WhatsApp/SMS deep-link or message payload) in the customer's `preferredLang`, NEVER sending automatically without explicit shopkeeper tap/voice approval.
   - **Quiet Hours & Opt-Out**: Block reminder generation between 9:00 PM and 9:00 AM, and strictly exclude customers with `optInReminders === false`.
   - **Reply / Promise Parser**: Allow shopkeeper to log or paste customer replies like *"Sunday ko dunga"* or *"Agle mahine ki 5 tarikh ko"*. Parse relative dates into a `promisedPayDate` field and pause reminders until that date.

# Deliverables for Step 3
1. Implement `insightsEngine.ts` and `reminderService.ts`.
2. Build the Approval Queue UI where shopkeepers review pending reminders with one-tap "Approve & Send via WhatsApp" or voice command *"Bhej do"*.
3. Write unit tests verifying quiet-hours enforcement, opt-out compliance, relative date parsing ("Sunday ko dunga"), and aging alerts.


# Role & Objective
Integrate all modules of **Bol Khata**, build an interactive Demo/Test Harness for hackathon judges, and run full end-to-end verification.

# Deliverables for Step 4
1. **Hackathon Demo Mode (Simulated Voice & Noise Tester)**:
   - Since live hackathon venues are noisy and mic permissions can be tricky on stage, add a collapsible **"Test Voice Scenarios"** drawer on screen with one-click simulated audio/transcript triggers (e.g., *Clean Hindi Entry*, *Fumbled Name + Mid-sentence Correction*, *Balance Check*, *Customer Promise Reply*).
   - Visually display the step-by-step pipeline on screen: `Raw Transcript` -> `Phonetic Fumble Fix` -> `Deterministic Ledger Hash` -> `TTS Confirmation`.
2. **End-to-End Test Suite (Playwright / Vitest)**:
   - Test complete lifecycle: Record udhar -> Fumble correction -> Confirm with "Haan" -> Trigger 3-week aging insight -> Approve polite reminder -> Log "Sunday ko dunga" -> Record partial Jama payment -> Verify final balance and hash integrity.
3. **Edge-Case Hardening**:
   - Handle offline mode gracefully (queue LLM fallback if offline, rely 100% on local phonetic matching + IndexedDB).
   - Ensure zero unhandled promise rejections when speech recognition times out or background noise triggers empty transcripts.
