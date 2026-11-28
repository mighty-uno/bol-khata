# User & System Workflows — Bol Khata

This document describes the operational workflows implemented in **Bol Khata**.

---

## 0. PWA Splash Screen, Store Registration & Voice Language Detection
1. **Splash Screen**: On launch, Bol Khata displays a full-screen mobile-first PWA splash screen while loading IndexedDB and checking `ledger.isStoreRegistered()`.
2. **Returning Store**: If `storeProfile` exists, the splash greets the owner (`Welcome back, <ownerName> • <shopName>`), restores their saved language, and enters the app.
3. **First-Time Onboarding (Unregistered Store)**:
   - **Step 1 — Speak to Identify Language**: Asks the shopkeeper to speak a sample sentence; shows live audio wave animation, real-time transcript, and runs `detectLanguageAndDialect()` to auto-configure their language and regional dialect.
   - **Step 2 — Store Registration**: Collects Store Name, Owner Name, Mobile Number, and optional Area/City, persists `StoreProfile` to IndexedDB, and opens the Khata.

---

## 1. Shopkeeper Voice Entry Workflow (Udhar / Jama)
1. **Trigger**: Shopkeeper taps the microphone (or types a command). A live audio wave animation appears immediately.
2. **Real-Time Capture & Dialect Detection**: Chrome Web Speech API (`hi-IN` default, switchable to `en-IN`, `mr-IN`, `ta-IN`, `bn-IN`) streams interim transcripts in real time while `dialectDetector.ts` identifies the spoken language and regional dialect (e.g., Hinglish, Bhojpuri, Marathi, Tanglish, Banglish, Indian English).
3. **Fumble & Retraction Cleanup**:
   - Mid-sentence corrections (`"2 kilo... nahi 3 kilo chini"`, `"500... nahi 400 rupaye"`) are resolved before entity matching.
   - Spoken customer names and grocery items are phonetically normalized and fuzzy-matched against local DB.
4. **Profile Existence & Same-Name Identification Gate**:
   - **Unique Match (`> 85%`)**: System speaks confirmation: *"Sajal ke naam 2 kilo chini, 90 rupaye udhar likh dun? Haan ya Naa bolein."*
   - **Multiple Profiles Share the Same Name (e.g., two `Rahul`s) or `50% – 85%` Ambiguity**: System enters **Disambiguation Mode**, speaks identifying details (*"Ek se zyada Rahul mile hain: Rahul (S/o Mohan Lal, Station Road) ya Rahul (S/o Dinesh Tiwari, Gali No. 4)?"*), and shows profile picker cards with `S/o`, landmark, tag, and last 4 digits of phone.
   - **Profile Does Not Exist (`< 50%`)**: System flags `needsProfileCreation`, speaks a prompt, and opens the **Add User Profile** modal (capturing Name, Phone, Father/Spouse Name, Address/Landmark, Tag) so the profile is saved to the separate `user_profiles` table before confirming and recording the transaction.
5. **Confirmation Loop**:
   - **Accept** (`"haan"`, `"ha"`, `"ok"`, `"theek hai"`, `"likh do"`): Appends SHA-256 hash-chained entry to `ledgerEngine`, deducts product stock, and runs `insightsEngine`.
   - **Reject** (`"naa"`, `"nahi"`, `"ruko"`, `"galat"`): Cancels draft without touching ledger.

---

## 2. Voice Balance & Ledger Inquiry Workflow
- Supported natural Hinglish queries:
  - *"Sajal ka kitna baaki hai?"* → Customer net unpaid balance (`Total Udhar - Total Jama`).
  - *"Aaj kitna udhar hua?"* → Sum of all `UDHAR` entries recorded today.
  - *"Sajal ne pichli baar kab paise diye the?"* → Most recent `JAMA` payment date and amount.
- System responds with both **TTS audio** and a **large high-contrast visual card**.

---

## 3. Customer View (QR / PIN Verification Mode)
1. Shopkeeper clicks **Customer View** on the device (or hands device to customer in locked view).
2. Customer scans/selects their QR token or enters their 4-digit PIN (e.g., Sajal: `1234`).
3. Customer can tap mic or ask *"Mera kitna hisaab hai?"*.
4. System displays **only** that customer's balance, itemized transaction history, and cryptographic SHA-256 chain integrity badge (`Tamper-Proof Verified`).

---

## 4. Proactive Insights & Respectful Reminder Workflow
1. **Post-Transaction Check (`insightsEngine.ts`)**:
   - **Credit Aging**: Checks oldest unpaid udhar age. Flags warnings at `>= 14 days` and critical alerts at `>= 21 days` (e.g., *"Sajal ka 1,200 rupaye udhar teen hafte se badh raha hai"*).
   - **Low Stock**: Checks updated product inventory against `lowStockThreshold` (e.g., *"Chini 3 kilo bachi hai, kal tak khatam ho jayegi"*).
2. **Reminder Drafting (`reminderService.ts`)**:
   - Enforces **Quiet Hours** (`21:00 – 09:00` blocked).
   - Enforces **Opt-Out** (`optInReminders === false` excluded).
   - Enforces **Promise-to-Pay Pause** (`promisedPayDate >= today` paused).
   - Drafts polite message in customer's `preferredLang` (`hi-IN`, `en-IN`, `mr-IN`, `ta-IN`, `bn-IN`) and places it in the **Approval Queue**.
3. **Shopkeeper Gatekeeper Approval**:
   - Shopkeeper reviews draft in Approval Queue and either taps **"Approve & Send via WhatsApp"** or says **"Bhej do"**.
   - Opens WhatsApp/SMS deep-link payload and marks reminder as `SENT`.
4. **Promise-to-Pay Logging**:
   - Shopkeeper pastes or speaks customer reply (e.g., *"Sunday ko dunga"* or *"Agle mahine ki 5 tarikh ko"*).
   - `parsePromiseDate()` resolves the relative date, saves `promisedPayDate` on the customer, and pauses pending reminders until that date passes.

---

## 5. Offline & Edge-Case Hardening Workflow
- **Offline Mode**: When offline (or when the UI Offline toggle is enabled), all phonetic matching, ledger writes, hash verification, insights, and reminder drafting continue locally using IndexedDB. Any utterance requiring LLM fallback is safely queued in `pendingLlmQueue` without throwing errors.
- **Speech Timeouts / Noise**: Empty transcripts, `no-speech` errors, or aborted recognition sessions resolve cleanly with zero unhandled promise rejections.
