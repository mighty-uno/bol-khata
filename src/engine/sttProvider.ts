import type { STTProvider, STTResult, SupportedLang } from '../types/domain';

interface SpeechRecognitionEventLike {
  resultIndex?: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [altIndex: number]: {
        transcript: string;
        confidence: number;
      };
    };
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

/**
 * Primary Chrome-based Web Speech API provider (`SpeechRecognition` / `webkitSpeechRecognition`).
 * Configured with `interimResults = true` so transcripts stream in real time as the user speaks,
 * defaulting to `hi-IN` (natively captures Hinglish well) with runtime language switching.
 * Hardened against timeouts, empty noise transcripts, and unhandled rejections.
 */
export class WebSpeechSTTProvider implements STTProvider {
  readonly name = 'ChromeWebSpeechAPI';
  private lang: SupportedLang;
  private recognition: SpeechRecognitionLike | null = null;
  private isListening = false;
  private isContinuousMode = false;
  private manualStop = false;
  private accumulatedPrefix = '';
  private lastTranscript = '';
  private deliveredFinal = false;

  constructor(defaultLang: SupportedLang = 'hi-IN') {
    this.lang = defaultLang;
  }

  private getConstructor(): SpeechRecognitionCtor | null {
    if (typeof window === 'undefined') return null;
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
  }

  isSupported(): boolean {
    return this.getConstructor() !== null;
  }

  setLanguage(lang: SupportedLang): void {
    this.lang = lang;
    if (this.recognition) {
      this.recognition.lang = lang;
    }
  }

  getLanguage(): SupportedLang {
    return this.lang;
  }

  private isMobileDevice(): boolean {
    if (typeof navigator === 'undefined') return false;
    return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  }

  async start(callbacks: {
    onResult: (result: STTResult) => void;
    onError: (error: string) => void;
    onEnd: () => void;
    continuous?: boolean;
  }): Promise<void> {
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      callbacks.onError(
        'Microphone requires HTTPS on mobile. Open the deployed HTTPS URL (e.g., Vercel) instead of HTTP.',
      );
      callbacks.onEnd();
      return;
    }

    const Ctor = this.getConstructor();
    if (!Ctor) {
      callbacks.onError(
        'Browser Speech Recognition is not supported here. Switch STT to "Groq Whisper Large v3" in settings.',
      );
      callbacks.onEnd();
      return;
    }

    try {
      if (this.recognition && this.isListening) {
        try {
          this.recognition.abort();
        } catch {
          // ignore
        }
      }
      const isMobile = this.isMobileDevice();
      this.isContinuousMode = Boolean(callbacks.continuous);
      this.manualStop = false;
      this.accumulatedPrefix = '';
      this.lastTranscript = '';
      this.deliveredFinal = false;

      const launchSession = () => {
        const rec = new Ctor();
        rec.lang = this.lang;
        // On Android Chrome, continuous=true causes duplicate/stalled recognition;
        // keep continuous=false on mobile and let onend seamlessly restart if holding!
        rec.continuous = isMobile ? false : this.isContinuousMode;
        rec.interimResults = true;
        rec.maxAlternatives = 1;

        rec.onresult = (event) => {
          try {
            let finalText = '';
            let interimText = '';
            let bestConfidence = 0.9;

            for (let i = 0; i < event.results.length; i++) {
              const res = event.results[i];
              const alt = res?.[0];
              if (!alt?.transcript) continue;
              if (typeof alt.confidence === 'number' && alt.confidence > 0) {
                bestConfidence = alt.confidence;
              }
              if (res.isFinal) {
                finalText += `${alt.transcript} `;
              } else {
                interimText += alt.transcript;
              }
            }

            const sessionCombined = `${finalText}${interimText}`.replace(/\s+/g, ' ').trim();
            const fullTranscript = `${this.accumulatedPrefix} ${sessionCombined}`
              .replace(/\s+/g, ' ')
              .trim();
            if (!fullTranscript) return;

            this.lastTranscript = fullTranscript;

            const isFinalEmission =
              !this.isContinuousMode &&
              finalText.trim().length > 0 &&
              interimText.trim().length === 0;

            if (isFinalEmission) {
              this.deliveredFinal = true;
            }

            callbacks.onResult({
              transcript: fullTranscript,
              confidence: bestConfidence,
              isFinal: isFinalEmission,
              lang: this.lang,
            });
          } catch {
            callbacks.onError('Speech result parsing error.');
          }
        };

        rec.onerror = (event) => {
          const code = event?.error ?? 'unknown';
          if (this.isContinuousMode && !this.manualStop && code === 'no-speech') {
            return;
          }
          this.isListening = false;
          if (code === 'no-speech') {
            callbacks.onError('Koi awaaz nahi sunai di (timeout). Dubara bolein.');
          } else if (code === 'not-allowed' || code === 'service-not-allowed') {
            callbacks.onError(
              'Microphone permission blocked. Allow mic in browser settings or switch to Groq Whisper.',
            );
          } else if (code === 'audio-capture') {
            callbacks.onError('Microphone busy or not found. Close other mic apps and tap again.');
          } else if (code === 'network') {
            callbacks.onError('Network error in speech service. Check internet or try again.');
          } else if (code !== 'aborted') {
            callbacks.onError(`Speech recognition error: ${code}`);
          }
        };

        rec.onend = () => {
          if (this.isContinuousMode && !this.manualStop) {
            this.accumulatedPrefix = this.lastTranscript;
            try {
              launchSession();
              return;
            } catch {
              // Fall through to finalize
            }
          }

          this.isListening = false;
          if (!this.deliveredFinal && this.lastTranscript.trim().length > 0) {
            this.deliveredFinal = true;
            callbacks.onResult({
              transcript: this.lastTranscript.trim(),
              confidence: 0.9,
              isFinal: true,
              lang: this.lang,
            });
          }
          callbacks.onEnd();
        };

        this.recognition = rec;
        this.isListening = true;
        // Start synchronously inside user gesture for iOS Safari & Android Chrome
        rec.start();
      };

      launchSession();
    } catch (err) {
      this.isListening = false;
      callbacks.onError(err instanceof Error ? err.message : 'Failed to start speech recognition');
      callbacks.onEnd();
    }
  }

  stop(): void {
    this.manualStop = true;
    if (this.recognition && this.isListening) {
      try {
        this.recognition.stop();
      } catch {
        // Ignore already-stopped errors
      }
    }
    this.isListening = false;
  }
}

export interface WhisperConfig {
  endpointUrl: string;
  apiKey?: string;
  model?: 'whisper-large-v3' | 'indic-whisper' | string;
  /** When true, omits forced `language` so Whisper Large v3 auto-detects spoken Indian language */
  autoDetectLanguage?: boolean;
}

function pickSupportedAudioMime(): { mimeType: string; ext: string } {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return { mimeType: 'audio/webm', ext: 'webm' };
  }
  const candidates: Array<{ mimeType: string; ext: string }> = [
    { mimeType: 'audio/webm;codecs=opus', ext: 'webm' },
    { mimeType: 'audio/webm', ext: 'webm' },
    { mimeType: 'audio/mp4', ext: 'm4a' },
    { mimeType: 'audio/ogg;codecs=opus', ext: 'ogg' },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
  }
  return { mimeType: '', ext: 'webm' };
}

/**
 * Primary Groq AI Audio Provider (`whisper-large-v3` via `/api/groq-stt`).
 * Works reliably on mobile (iOS Safari + Android Chrome) and desktop without browser STT quirks.
 */
export class WhisperSTTProvider implements STTProvider {
  readonly name = 'Groq Whisper Large v3';
  private lang: SupportedLang;
  private config: WhisperConfig;
  private mediaRecorder: MediaRecorder | null = null;
  private activeStream: MediaStream | null = null;
  private activeExt = 'webm';
  private activeMime = 'audio/webm';
  private maxRecordTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(config: WhisperConfig, defaultLang: SupportedLang = 'hi-IN') {
    this.config = {
      model: 'whisper-large-v3',
      ...config,
    };
    this.lang = defaultLang;
  }

  isSupported(): boolean {
    return (
      typeof navigator !== 'undefined' &&
      typeof navigator.mediaDevices?.getUserMedia === 'function' &&
      typeof MediaRecorder !== 'undefined'
    );
  }

  setLanguage(lang: SupportedLang): void {
    this.lang = lang;
  }

  getLanguage(): SupportedLang {
    return this.lang;
  }

  async transcribeBlob(audioBlob: Blob): Promise<STTResult> {
    const formData = new FormData();
    formData.append('file', audioBlob, `audio.${this.activeExt}`);
    formData.append('model', this.config.model ?? 'whisper-large-v3');
    if (!this.config.autoDetectLanguage) {
      formData.append('language', this.lang.split('-')[0]);
    }
    formData.append(
      'prompt',
      'Indian Kirana shop ledger: kirana ki dukaan, udhar, jama, khata, rupaye, kilo, chini, atta, chawal, dal, tel, baaki, hisaab.',
    );

    const headers: Record<string, string> = {};
    if (this.config.apiKey) {
      headers['Authorization'] = `Bearer ${this.config.apiKey}`;
    }

    const res = await fetch(this.config.endpointUrl, {
      method: 'POST',
      headers,
      body: formData,
    });

    if (!res.ok) {
      throw new Error(`Whisper endpoint returned HTTP ${res.status}`);
    }

    const data = (await res.json()) as { text?: string };
    return {
      transcript: (data.text ?? '').trim(),
      confidence: 0.95,
      isFinal: true,
      lang: this.lang,
    };
  }

  async start(callbacks: {
    onResult: (result: STTResult) => void;
    onError: (error: string) => void;
    onEnd: () => void;
    continuous?: boolean;
  }): Promise<void> {
    if (!this.isSupported()) {
      callbacks.onError('MediaRecorder not supported in this environment.');
      callbacks.onEnd();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.activeStream = stream;
      const chunks: BlobPart[] = [];
      const picked = pickSupportedAudioMime();
      this.activeMime = picked.mimeType || 'audio/webm';
      this.activeExt = picked.ext;
      const recorder = picked.mimeType
        ? new MediaRecorder(stream, { mimeType: picked.mimeType })
        : new MediaRecorder(stream);
      this.mediaRecorder = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = async () => {
        if (this.maxRecordTimer) {
          clearTimeout(this.maxRecordTimer);
          this.maxRecordTimer = null;
        }
        try {
          const blob = new Blob(chunks, { type: recorder.mimeType || this.activeMime });
          if (blob.size < 400) {
            callbacks.onError('Koi awaaz record nahi hui. Mic dabakar thoda saaf bolein.');
            return;
          }
          const result = await this.transcribeBlob(blob);
          if (!result.transcript) {
            callbacks.onError('Koi awaaz samajh nahi aayi. Kripya dubara bolein.');
          } else {
            callbacks.onResult(result);
          }
        } catch (err) {
          callbacks.onError(err instanceof Error ? err.message : 'Whisper transcription failed');
        } finally {
          this.cleanupStream();
          callbacks.onEnd();
        }
      };

      recorder.start();
      // Safety cap (30s) so an unstopped tap-recording never leaks microphone indefinitely
      this.maxRecordTimer = setTimeout(() => {
        this.stop();
      }, 30000);
    } catch (err) {
      this.cleanupStream();
      callbacks.onError(err instanceof Error ? err.message : 'Microphone access failed');
      callbacks.onEnd();
    }
  }

  stop(): void {
    if (this.maxRecordTimer) {
      clearTimeout(this.maxRecordTimer);
      this.maxRecordTimer = null;
    }
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.stop();
      } catch {
        this.cleanupStream();
      }
    }
  }

  private cleanupStream(): void {
    if (this.activeStream) {
      for (const track of this.activeStream.getTracks()) {
        track.stop();
      }
      this.activeStream = null;
    }
  }
}

/**
 * Deterministic STTProvider for Hackathon Demo Mode and automated tests.
 */
export class SimulatedSTTProvider implements STTProvider {
  readonly name = 'SimulatedSTT';
  private lang: SupportedLang;
  private activeCallbacks: {
    onResult: (result: STTResult) => void;
    onError: (error: string) => void;
    onEnd: () => void;
  } | null = null;

  constructor(defaultLang: SupportedLang = 'hi-IN') {
    this.lang = defaultLang;
  }

  isSupported(): boolean {
    return true;
  }

  setLanguage(lang: SupportedLang): void {
    this.lang = lang;
  }

  getLanguage(): SupportedLang {
    return this.lang;
  }

  async start(callbacks: {
    onResult: (result: STTResult) => void;
    onError: (error: string) => void;
    onEnd: () => void;
  }): Promise<void> {
    this.activeCallbacks = callbacks;
  }

  emitTranscript(transcript: string, confidence = 0.95): void {
    if (!this.activeCallbacks) return;
    const clean = transcript.trim();
    if (!clean) {
      this.activeCallbacks.onError('Empty transcript ignored.');
      this.activeCallbacks.onEnd();
      return;
    }
    this.activeCallbacks.onResult({
      transcript: clean,
      confidence,
      isFinal: true,
      lang: this.lang,
    });
    this.activeCallbacks.onEnd();
  }

  stop(): void {
    this.activeCallbacks?.onEnd();
    this.activeCallbacks = null;
  }
}
