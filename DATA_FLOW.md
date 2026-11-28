# Data Flow & Architecture — Bol Khata

This document details how audio, transcripts, entities, ledger hashes, proactive insights, and reminders flow through **Bol Khata**.

---

## 1. End-to-End Voice-to-Ledger Pipeline

```mermaid
flowchart TD
    A["Shopkeeper Speech (Mic + Live Wave Animation)"] --> B["STTProvider (Chrome Web Speech API interimResults=true / Whisper Fallback)"]
    B -->|"Interim Stream"| B2["Real-Time Transcript UI + Dialect/Language Detector (dialectDetector.ts)"]
    B -->|"Final Transcript"| C["Retraction & Fumble Parser + Groq GPT-OSS 20B Text→JSON (/api/groq-extract)"]
    C -->|"Structured JSON / Cleaned Transcript"| D["Intent & Slot Resolver (speechPipeline.ts)"]
    D --> E["Phonetic + Levenshtein Entity Matcher (Local DB)"]
    E --> F{"Confidence Score"}
    F -->|"> 85% (Auto-Select)"| G["Spoken TTS Confirmation Loop (voiceConfirm.ts)"]
    F -->|"50% - 85% (Ambiguous)"| H["Disambiguation TTS Prompt ('Sajal ya Sujal?')"]
    F -->|"< 50% or Parse Failure"| I{"Online?"}
    I -->|"Yes"| J["LLM Fallback (Strict JSON Schema)"]
    I -->|"No (Offline)"| K["Queue Fallback + Prompt Shopkeeper to Repeat/Add"]
    J --> G
    H -->|"Shopkeeper Clarifies"| G
    G -->|"Haan / Ok / Likh do"| L["Deterministic Ledger Engine (SHA-256 Hash Chain)"]
    G -->|"Naa / Nahi / Galat"| M["Discard Draft & Reset"]
    L --> N["IndexedDB Local Persistence + Stock Deduction"]
    N --> O["Proactive Insights Engine (insightsEngine.ts)"]
    O -->|"Aging > 14/21d"| P["Reminder Draft Generator (reminderService.ts)"]
    O -->|"Low Stock"| Q["Spoken & Visual Stock Alert"]
    P --> R{"Quiet Hours (9PM-9AM) or Opt-Out or Active Promise?"}
    R -->|"Blocked"| S["Suppress / Pause Reminder"]
    R -->|"Allowed"| T["Approval Queue UI (Tap or Voice 'Bhej do')"]
    T -->|"Approved"| U["WhatsApp / SMS Deep-Link Payload"]
```

---

## 2. Core Data Models (`src/types/domain.ts`)

### `UserProfile` (Separate `user_profiles` IndexedDB Table)
| Field | Type | Description |
|---|---|---|
| `id` | `string` | Unique profile primary key (`keyPath: 'id'`) |
| `name` | `string` | Customer display name (indexed `by_name`, non-unique) |
| `phone` | `string` | 10-digit Indian phone number (unique identifier, indexed `by_phone`) |
| `fatherOrSpouseName` | `string?` | Identifying relation (e.g., `"S/o Mohan Lal"`) |
| `addressOrLandmark` | `string?` | Mohalla / landmark (e.g., `"Station Road"`, `"Gali No. 4"`) |
| `identifierTag` | `string?` | Shop / profession tag (e.g., `"Auto Wale"`, `"Teacher Ji"`) |
| `preferredLang` | `SupportedLang` | `'hi-IN' \| 'en-IN' \| 'mr-IN' \| 'ta-IN' \| 'bn-IN'` |
| `optInReminders` | `boolean` | Hard gate for reminder generation |
| `pin` | `string` | 4-digit PIN for Customer View verification |
| `qrToken` | `string` | Scannable token for Customer View QR mode |
| `promisedPayDate` | `string \| null` | ISO date (`YYYY-MM-DD`); pauses reminders until passed |
| `lastPromiseText` | `string \| null` | Raw customer reply (e.g., `"Sunday ko dunga"`) |

### `Product`
| Field | Type | Description |
|---|---|---|
| `id` | `string` | Unique product identifier |
| `name` | `string` | Canonical grocery name (e.g., `"Chini"`) |
| `aliases` | `string[]` | Common spoken variants (e.g., `["cheeni", "sugar", "shakkar"]`) |
| `unit` | `string` | Default unit (`"kilo"`, `"litre"`, `"packet"`, `"piece"`) |
| `pricePerUnit` | `number` | Default INR unit price |
| `stockQty` | `number` | Current remaining stock |
| `lowStockThreshold` | `number` | Threshold triggering proactive low-stock alert |

### `LedgerEntry` (Tamper-Proof Hash Chain)
| Field | Type | Description |
|---|---|---|
| `id` | `string` | Unique entry ID |
| `index` | `number` | Monotonic sequence number (`0, 1, 2, ...`) |
| `timestamp` | `string` | ISO-8601 timestamp |
| `customerId` | `string` | Linked customer |
| `type` | `'UDHAR' \| 'JAMA'` | Credit given (`UDHAR`) or payment received (`JAMA`) |
| `items` | `LedgerItem[]` | Optional itemized list `{ productId, productName, quantity, unit, lineTotal }` |
| `amount` | `number` | Transaction amount in INR |
| `paymentType` | `'UDHAR' \| 'CASH' \| 'UPI'` | Payment classification |
| `rawTranscript` | `string` | Original voice input for auditability |
| `prevHash` | `string` | SHA-256 hash of previous ledger entry (`"GENESIS"` for index 0) |
| `hash` | `string` | `SHA256(index\|timestamp\|customerId\|type\|amount\|prevHash)` |

### `PipelineTrace` (Live UI Visualizer)
Every processed utterance produces a `PipelineTrace` object powering the on-screen visualizer:
1. **`rawTranscript`**: Exact input from STT or Demo Scenario.
2. **`fumbleFix`**: Normalized text, detected retractions (`500 -> 400`), phonetic keys, matched customer/product with confidence score (`0–100%`).
3. **`ledgerHash`**: Resulting SHA-256 hash preview (once confirmed and committed) or `"PENDING_CONFIRMATION"`.
4. **`ttsConfirmation`**: Exact spoken readback string and confirmation state (`AWAITING_CONFIRMATION`, `DISAMBIGUATING`, `CONFIRMED`, `REJECTED`, `ANSWERED`).

---

## 3. Query & Customer View Data Flow

```mermaid
sequenceDiagram
    participant U as Shopkeeper / Customer
    participant SP as SpeechPipeline
    participant QE as QueryEngine
    participant LE as LedgerEngine
    participant TTS as VoiceConfirm (TTS)

    U->>SP: "Sajal ka kitna baaki hai?"
    SP->>QE: intent=BALANCE_INQUIRY, customer=Sajal (conf=100%)
    QE->>LE: getCustomerBalance("cust_sajal") + verifyChainIntegrity()
    LE-->>QE: { balance: 1200, validChain: true, lastEntry }
    QE-->>TTS: Speak "Sajal ka kul 1,200 rupaye baaki hai."
    QE-->>U: Render large visual Balance Card + Verified Hash Badge
```
