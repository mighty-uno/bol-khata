import { describe, expect, it, vi } from 'vitest';
import { detectLanguageAndDialect } from '../dialectDetector';
import { getDualScriptTranscript } from '../scriptDisplay';
import { WebSpeechSTTProvider } from '../sttProvider';

describe('Real-Time Language & Dialect Detector', () => {
  it('detects Hinglish / Romanized Hindi', () => {
    const res = detectLanguageAndDialect('Sajal ke naam 2 kilo chini 90 rupaye udhar likh do');
    expect(res.languageCode).toBe('hi-IN');
    expect(res.dialect).toContain('Hinglish');
    expect(res.confidence).toBeGreaterThanOrEqual(0.8);
  });

  it('detects Devanagari Hindi', () => {
    const res = detectLanguageAndDialect('सजल के नाम 2 किलो चीनी 90 रुपये उधार लिखो');
    expect(res.language).toBe('Hindi');
    expect(res.languageCode).toBe('hi-IN');
    expect(res.script).toBe('Devanagari');
  });

  it('detects Bhojpuri / Purvanchali dialect cues', () => {
    const res = detectLanguageAndDialect('Hamra ketna baki ba bhaiya likh da');
    expect(res.dialect).toBe('Bhojpuri / Purvanchali');
    expect(res.languageCode).toBe('hi-IN');
    expect(res.matchedCues.length).toBeGreaterThan(0);
  });

  it('detects Marathi / Bambaiya dialect (Romanized & Devanagari)', () => {
    const roman = detectLanguageAndDialect('Bhau maza kiti baki ahe?');
    expect(roman.language).toBe('Marathi');
    expect(roman.languageCode).toBe('mr-IN');
    expect(roman.dialect).toBe('Marathi / Bambaiya');

    const dev = detectLanguageAndDialect('भाऊ माझं किती बाकी आहे?');
    expect(dev.language).toBe('Marathi');
    expect(dev.languageCode).toBe('mr-IN');
  });

  it('detects Tamil script and Tanglish', () => {
    const scriptRes = detectLanguageAndDialect('எவ்வளவு பாக்கி உள்ளது?');
    expect(scriptRes.language).toBe('Tamil');
    expect(scriptRes.languageCode).toBe('ta-IN');
    expect(scriptRes.script).toBe('Tamil');

    const tanglish = detectLanguageAndDialect('Anna evlo kanakku baakki irukku?');
    expect(tanglish.language).toBe('Tamil');
    expect(tanglish.dialect).toBe('Tanglish / Tamil-accented');
  });

  it('detects Bengali script and Banglish', () => {
    const scriptRes = detectLanguageAndDialect('আমার কত টাকা বাকি আছে?');
    expect(scriptRes.language).toBe('Bengali');
    expect(scriptRes.languageCode).toBe('bn-IN');
    expect(scriptRes.script).toBe('Bengali');

    const banglish = detectLanguageAndDialect('Dada amar koto taka baki ache?');
    expect(banglish.language).toBe('Bengali');
    expect(banglish.dialect).toBe('Banglish / Bengali-accented');

    // Bengali phonetically transcribed into Devanagari by Chrome hi-IN ASR
    const devBengali = detectLanguageAndDialect('आमी तोमार भालोबाशी');
    expect(devBengali.language).toBe('Bengali');
    expect(devBengali.languageCode).toBe('bn-IN');
  });

  it('produces BOTH Native script and English/Roman text for live speech transcripts', () => {
    const fromRoman = getDualScriptTranscript('Sajal ke naam 2 kilo chini udhar', 'hi-IN');
    expect(fromRoman.nativeText).toContain('सजल');
    expect(fromRoman.nativeText).toContain('चीनी');
    expect(fromRoman.romanText).toBe('Sajal ke naam 2 kilo chini udhar');

    const fromDev = getDualScriptTranscript('मेरी किराना की दुकान है', 'hi-IN');
    expect(fromDev.nativeText).toBe('मेरी किराना की दुकान है');
    expect(fromDev.romanText.toLowerCase()).toContain('kirana');
  });

  it('detects Indian English', () => {
    const res = detectLanguageAndDialect('How much pending balance today please?', 'en-IN');
    expect(res.language).toBe('English (India)');
    expect(res.languageCode).toBe('en-IN');
  });
});

describe('Chrome WebSpeechSTTProvider Real-Time Interim Streaming', () => {
  it('streams interim transcripts in real time and finalizes cleanly', async () => {
    const holder: { instance: MockSpeechRecognition | null } = { instance: null };

    class MockSpeechRecognition {
      lang = '';
      continuous = false;
      interimResults = false;
      maxAlternatives = 1;
      onresult: ((ev: unknown) => void) | null = null;
      onerror: ((ev: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start = vi.fn();
      stop = vi.fn();
      abort = vi.fn();
      constructor() {
        holder.instance = this;
      }
    }

    const win = window as unknown as { webkitSpeechRecognition?: unknown };
    const prev = win.webkitSpeechRecognition;
    win.webkitSpeechRecognition = MockSpeechRecognition;

    try {
      const provider = new WebSpeechSTTProvider('hi-IN');
      const received: Array<{ transcript: string; isFinal: boolean }> = [];

      await provider.start({
        onResult: (r) => received.push({ transcript: r.transcript, isFinal: r.isFinal }),
        onError: () => {},
        onEnd: () => {},
      });

      expect(holder.instance?.interimResults).toBe(true);
      expect(holder.instance?.lang).toBe('hi-IN');

      // Emit interim transcript while user is speaking
      holder.instance?.onresult?.({
        results: {
          length: 1,
          0: { isFinal: false, 0: { transcript: 'Sajal ke naam', confidence: 0.7 } },
        },
      });

      // Emit final transcript
      holder.instance?.onresult?.({
        results: {
          length: 1,
          0: { isFinal: true, 0: { transcript: 'Sajal ke naam 90 rupaye udhar', confidence: 0.94 } },
        },
      });

      expect(received).toEqual([
        { transcript: 'Sajal ke naam', isFinal: false },
        { transcript: 'Sajal ke naam 90 rupaye udhar', isFinal: true },
      ]);
    } finally {
      win.webkitSpeechRecognition = prev;
    }
  });

  it('listens continuously in hold-to-talk mode and finalizes accumulated transcript on stop()', async () => {
    const holder: { instance: MockContinuousRec | null } = { instance: null };

    class MockContinuousRec {
      lang = '';
      continuous = false;
      interimResults = false;
      maxAlternatives = 1;
      onresult: ((ev: unknown) => void) | null = null;
      onerror: ((ev: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start = vi.fn();
      stop = vi.fn(() => {
        this.onend?.();
      });
      abort = vi.fn();
      constructor() {
        holder.instance = this;
      }
    }

    const win = window as unknown as { webkitSpeechRecognition?: unknown };
    const prev = win.webkitSpeechRecognition;
    win.webkitSpeechRecognition = MockContinuousRec;

    try {
      const provider = new WebSpeechSTTProvider('hi-IN');
      const received: Array<{ transcript: string; isFinal: boolean }> = [];

      await provider.start({
        continuous: true,
        onResult: (r) => received.push({ transcript: r.transcript, isFinal: r.isFinal }),
        onError: () => {},
        onEnd: () => {},
      });

      expect(holder.instance?.continuous).toBe(true);

      // Phrase 1 while still holding
      holder.instance?.onresult?.({
        results: {
          length: 1,
          0: { isFinal: true, 0: { transcript: 'Sajal ke naam 2 kilo chini', confidence: 0.9 } },
        },
      });
      // Still not finalized because user is holding the button
      expect(received[received.length - 1]).toEqual({
        transcript: 'Sajal ke naam 2 kilo chini',
        isFinal: false,
      });

      // User releases button -> stop() emits single final result
      provider.stop();
      expect(received[received.length - 1]).toEqual({
        transcript: 'Sajal ke naam 2 kilo chini',
        isFinal: true,
      });
    } finally {
      win.webkitSpeechRecognition = prev;
    }
  });
});
