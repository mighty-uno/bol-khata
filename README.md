# Bol Khata — Voice-First Kirana Ledger

**Bol Khata** is an offline-first, voice-powered credit ledger (*Khata*) built for Indian Kirana shopkeepers. It combines a low-cost hybrid Speech-to-Intent pipeline, Indian phonetic fumble correction, mid-sentence retraction parsing, a tamper-proof SHA-256 hash-chained ledger, proactive spoken insights, and a respectful shopkeeper-gated reminder workflow.

## Documentation
- [DECISIONS.md](./DECISIONS.md) — Architectural Decision Records (ADRs)
- [DATA_FLOW.md](./DATA_FLOW.md) — End-to-end data flow diagrams & schemas
- [WORKFLOW.md](./WORKFLOW.md) — Shopkeeper, Customer View, Reminder & Demo workflows
- [application.md](./application.md) — Original project objectives & deliverables

## Quick Start
```bash
npm install
npm run dev      # Start local dev server
npm test         # Run full unit + E2E lifecycle test suite
npm run build    # Type-check and build production bundle
```

## Deploy to Vercel
1. Push this repo to GitHub and import it in **Vercel** (auto-configured via `vercel.json`).
2. In **Vercel Project Settings → Environment Variables**, add:
   - `LLM_API_KEY` = your Groq API key (used server-side by `api/groq-extract.ts` and `api/groq-stt.ts`).
3. Deploy — HTTPS is enabled automatically so PWA installation, Chrome Web Speech API, and offline Service Worker work out of the box.

## Run with Docker
```bash
# Put LLM_API_KEY=<your Groq key> in src/.env or .env (optional; app works offline without it)
docker compose up --build        # → http://localhost:8080  (change with BOL_KHATA_PORT=xxxx)
```
The image builds the app, then runs `server/index.mjs`, a server with no dependencies that serves `dist/` and mounts the same `api/*.ts` handlers Vercel uses. The key is read at runtime and never baked into the image. The microphone, PWA install and service worker need **HTTPS or localhost**, so put an HTTPS reverse proxy in front when using it from other devices.

## Key Modules
- `src/engine/sttProvider.ts` — `STTProvider` interface (`WebSpeechSTTProvider` primary with Chrome real-time `interimResults`, plus `WhisperSTTProvider` and `SimulatedSTTProvider`)
- `src/engine/dialectDetector.ts` — Real-time Indian language & regional dialect detector (Hindi, Hinglish, Bhojpuri, Marathi, Tamil/Tanglish, Bengali/Banglish, Indian English)
- `src/components/VoiceWaveBar.tsx` — Live Web Audio API reactive wave animation, streaming transcript display, and detected dialect badge
- `src/engine/fumbleResolver.ts` — Indian phonetic normalizer, Levenshtein fuzzy matcher, mid-sentence retraction parser, confidence gate (`>85%`, `50-85%`, `<50%`)
- `src/engine/speechPipeline.ts` — End-to-end transcript-to-intent orchestrator with live `PipelineTrace`
- `src/engine/voiceConfirm.ts` — `speechSynthesis` TTS confirmation loop & Haan/Naa parser
- `src/engine/llmFallback.ts` — Groq `openai/gpt-oss-20b` strict `json_schema` Text-to-JSON extractor (proxied server-side via `/api/groq-extract` using `LLM_API_KEY` from `src/.env`) with offline queueing
- `src/engine/ledgerEngine.ts` — Tamper-proof SHA-256 hash-chained ledger & stock tracker
- `src/engine/queryEngine.ts` — Voice balance/ledger inquiry & Customer View verification
- `src/engine/insightsEngine.ts` — Deterministic credit aging (14d/21d) & low-stock alerts
- `src/engine/reminderService.ts` — Gatekeeper reminder drafts, quiet hours (9 PM–9 AM), opt-out compliance & Hinglish promise-to-pay date parser
- `src/storage/db.ts` — Offline-first IndexedDB persistence with in-memory fallback
