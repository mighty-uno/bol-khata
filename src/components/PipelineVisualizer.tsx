import { ArrowRight, CheckCircle2, HelpCircle, ShieldCheck, Sparkles, Volume2 } from 'lucide-react';
import type { PipelineTrace } from '../types/domain';

interface PipelineVisualizerProps {
  trace: PipelineTrace | null;
}

export function PipelineVisualizer({ trace }: PipelineVisualizerProps) {
  if (!trace) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-center text-sm text-slate-500">
        Tap the microphone or type a command above to watch the live 4-stage voice-to-ledger pipeline.
      </div>
    );
  }

  const hashIsReal =
    trace.ledgerHash !== 'PENDING_CONFIRMATION' &&
    trace.ledgerHash !== 'QUERY_ONLY' &&
    trace.ledgerHash !== 'NOT_COMMITTED';

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Live Voice-to-Ledger Pipeline Trace
        </h3>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
          Confidence: {trace.fumbleFix.confidence}% ({trace.fumbleFix.action})
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
        {/* Stage 1: Raw Transcript */}
        <div className="relative rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-600">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-800 text-[10px] text-white">1</span>
            Raw Transcript
          </div>
          <p className="text-sm font-medium text-slate-900">"{trace.rawTranscript}"</p>
          <ArrowRight className="hidden md:block absolute -right-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-slate-400" />
        </div>

        {/* Stage 2: Phonetic Fumble Fix */}
        <div className="relative rounded-lg border border-indigo-200 bg-indigo-50/50 p-3">
          <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-indigo-700">
            <Sparkles className="h-4 w-4" />
            2. Phonetic Fumble Fix
          </div>
          <p className="text-xs font-medium text-slate-800">
            Clean: <span className="text-indigo-900">"{trace.fumbleFix.cleanedTranscript}"</span>
          </p>
          {(trace.fumbleFix.slangReplacements?.length ?? 0) > 0 && (
            <div className="mt-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-medium text-emerald-900">
              Slang: {trace.fumbleFix.slangReplacements!.map((s) => `"${s.phrase}" → "${s.canonical}" (${s.meaning})`).join('; ')}
            </div>
          )}
          {trace.fumbleFix.retractions.length > 0 && (
            <div className="mt-1 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900">
              Retracted: {trace.fumbleFix.retractions.map((r) => `"${r.retractedFragment}" → "${r.replacementFragment}"`).join('; ')}
            </div>
          )}
          <div className="mt-1 space-y-0.5 text-[11px] text-slate-600">
            <div>Customer: {trace.fumbleFix.customerMatchSummary}</div>
            <div>Items: {trace.fumbleFix.itemMatchSummary}</div>
            {trace.fumbleFix.usedLlmFallback && trace.fumbleFix.llmJson && (
              <div className="mt-1.5 rounded border border-indigo-200 bg-white p-1.5">
                <div className="text-[10px] font-bold uppercase text-indigo-700">
                  Groq Text→JSON ({trace.fumbleFix.llmModel ?? 'openai/gpt-oss-20b'})
                </div>
                <pre className="mt-0.5 overflow-x-auto font-mono text-[10px] text-slate-700">
                  {JSON.stringify(trace.fumbleFix.llmJson, null, 2)}
                </pre>
              </div>
            )}
            {trace.fumbleFix.queuedOfflineLlm && (
              <div className="font-semibold text-amber-700">Offline: LLM fallback queued</div>
            )}
          </div>
          <ArrowRight className="hidden md:block absolute -right-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-slate-400" />
        </div>

        {/* Stage 3: Deterministic Ledger Hash */}
        <div className="relative rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
          <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
            <ShieldCheck className="h-4 w-4" />
            3. Ledger SHA-256 Hash
          </div>
          {hashIsReal ? (
            <div>
              <div className="flex items-center gap-1 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Committed & Chained
              </div>
              <code className="mt-1 block break-all rounded bg-emerald-100/80 px-1.5 py-1 font-mono text-[10px] text-emerald-900">
                {trace.ledgerHash.slice(0, 24)}…
              </code>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <HelpCircle className="h-3.5 w-3.5 text-slate-400" />
              {trace.ledgerHash}
            </div>
          )}
          <ArrowRight className="hidden md:block absolute -right-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-slate-400" />
        </div>

        {/* Stage 4: TTS Confirmation */}
        <div className="rounded-lg border border-violet-200 bg-violet-50/50 p-3">
          <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-violet-700">
            <Volume2 className="h-4 w-4" />
            4. TTS Confirmation
          </div>
          <p className="text-xs font-medium text-slate-800">"{trace.ttsConfirmation.spokenText}"</p>
          <span className="mt-1.5 inline-block rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-violet-800">
            {trace.ttsConfirmation.status}
          </span>
        </div>
      </div>
    </div>
  );
}
