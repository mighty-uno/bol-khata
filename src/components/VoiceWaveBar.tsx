import { Globe2, Radio } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { DialectDetectionResult } from '../engine/dialectDetector';

interface VoiceWaveBarProps {
  isListening: boolean;
  liveTranscript: string;
  isInterim: boolean;
  detectedDialect: DialectDetectionResult | null;
}

const BAR_COUNT = 24;

/**
 * Live audio wave animation + real-time streaming transcript + dialect/language badge.
 * NOTE: Deliberately does NOT open a second `getUserMedia` mic stream, because Android Chrome
 * and iOS Safari enforce exclusive microphone access — a second stream kills SpeechRecognition.
 * Instead, animates smoothly at 60fps and boosts wave energy whenever live speech words arrive.
 */
export function VoiceWaveBar({
  isListening,
  liveTranscript,
  isInterim,
  detectedDialect,
}: VoiceWaveBarProps) {
  const [levels, setLevels] = useState<number[]>(() => Array(BAR_COUNT).fill(0.18));
  const rafRef = useRef<number | null>(null);
  const energyRef = useRef(0.65);

  // Surge wave amplitude whenever new spoken words arrive in real time
  useEffect(() => {
    if (isListening && liveTranscript) {
      energyRef.current = 1.0;
    }
  }, [isListening, liveTranscript]);

  useEffect(() => {
    if (!isListening) {
      setLevels(Array(BAR_COUNT).fill(0.18));
      return;
    }

    let cancelled = false;
    let phase = 0;

      const tick = () => {
        if (cancelled) return;
        phase += 0.14;
        // Gently decay speech surge back to lively listening idle
        energyRef.current = Math.max(0.55, energyRef.current * 0.96);
        const energy = energyRef.current;

        const next = Array.from({ length: BAR_COUNT }, (_, i) => {
          const centerWeight = 1 - Math.abs(i - BAR_COUNT / 2) / (BAR_COUNT / 2);
          const wave =
            0.25 +
            0.55 * Math.abs(Math.sin(phase + i * 0.42)) +
            0.2 * Math.abs(Math.cos(phase * 1.6 - i * 0.31));
          return Math.max(0.16, Math.min(1, wave * energy * (0.45 + 0.55 * centerWeight)));
        });
        setLevels(next);
        rafRef.current = requestAnimationFrame(tick);
      };

        tick();

      return () => {
        cancelled = true;
        if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      };
    }, [isListening]);

  if (!isListening && !liveTranscript) {
    return null;
  }

  return (
    <div className="mt-4 rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50 via-white to-violet-50 p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Radio
            className={`h-4 w-4 ${isListening ? 'animate-pulse text-rose-600' : 'text-emerald-600'
              }`}
          />
          <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
            {isListening ? 'Listening Live' : 'Captured Speech'}
          </span>
        </div>

        {/* Real-time Detected Language & Dialect Badge */}
        {detectedDialect && detectedDialect.confidence > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-2xs">
              <Globe2 className="h-3 w-3" />
              {detectedDialect.language} ({detectedDialect.languageCode})
            </span>
            <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-semibold text-violet-900">
              Dialect: {detectedDialect.dialect}
            </span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
              {Math.round(detectedDialect.confidence * 100)}%
            </span>
          </div>
        )}
      </div>

      {/* Wave Animation Bars */}
      {isListening && (
        <div
          aria-label="Live voice wave animation"
          className="mt-3 flex h-12 items-center justify-center gap-1 rounded-lg bg-slate-900/95 px-4 py-2"
        >
          {levels.map((lvl, idx) => (
            <span
              key={idx}
              className="w-1.5 rounded-full bg-gradient-to-t from-indigo-500 via-violet-400 to-cyan-300 transition-all duration-75"
              style={{ height: `${Math.round(lvl * 34)}px` }}
            />
          ))}
        </div>
      )}

      {/* Real-time Streaming Transcript */}
      <div className="mt-3 rounded-lg border border-indigo-100 bg-white px-3.5 py-2.5">
        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          {isInterim ? 'Real-Time Transcript (Speaking…)' : 'Final Transcript'}
        </div>
        <p
          className={`mt-1 text-base font-semibold ${isInterim ? 'italic text-indigo-700' : 'text-slate-900'
            }`}
        >
          {liveTranscript ? (
            <>
              “{liveTranscript}”
              {isInterim && (
                <span className="ml-1 inline-block h-4 w-0.5 animate-pulse bg-indigo-600 align-middle" />
              )}
            </>
          ) : (
            <span className="text-sm font-normal text-slate-400">
              Boliye… aapki awaaz aur bhasha/boli real-time mein pehchani ja rahi hai…
            </span>
          )}
        </p>
        {detectedDialect && detectedDialect.matchedCues.length > 0 && (
          <div className="mt-1.5 text-[11px] text-slate-500">
            Script: <span className="font-medium text-slate-700">{detectedDialect.script}</span> •
            Cues:{' '}
            <span className="font-mono text-indigo-700">
              {detectedDialect.matchedCues.join(', ')}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
