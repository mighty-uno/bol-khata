import { afterEach, describe, expect, it } from 'vitest';
import {
  BUILT_IN_SLANG,
  addCustomSlang,
  canonicalizeSlang,
  clearCustomSlang,
  loadCustomSlang,
  removeCustomSlang,
} from '../slangLexicon';
import { runSpeechPipeline } from '../speechPipeline';
import { createTestLedger } from './testFixtures';

function fixtures() {
  const ledger = createTestLedger(new Date('2026-11-27T11:00:00+05:30'));
  return { customers: ledger.getCustomers(), products: ledger.getProducts() };
}

afterEach(() => clearCustomSlang());

describe('Slang lexicon canonicalizer', () => {
  it('rewrites Devanagari slang "लौटाए" to the canonical JAMA keyword', () => {
    const res = canonicalizeSlang('सजल ने मुझे 1000 रुपये लौटाए');
    expect(res.text).toBe('सजल ने मुझे 1000 रुपये diye');
    expect(res.replacements[0]).toMatchObject({ phrase: 'लौटाए', meaning: 'JAMA', lang: 'hindi' });
  });

  it('prefers the longest phrase and matches whole words only', () => {
    expect(canonicalizeSlang('Sajal ne 500 lauta diye').text).toBe('Sajal ne 500 diye');
    // "kadan" (Tamil) must not fire inside a longer word
    expect(canonicalizeSlang('Kadanbari ke 200 udhar likho').replacements).toHaveLength(0);
  });

  it('is case-insensitive for Latin slang and leaves plain text untouched', () => {
    expect(canonicalizeSlang('Sajal ne 300 LAUTAYE').text).toBe('Sajal ne 300 diye');
    expect(canonicalizeSlang('Sajal ke 400 udhar likho').replacements).toHaveLength(0);
  });

  it.each([
    ['Sajal ne 500 lautaye', 'hinglish'],
    ['Sajal 500 de gail', 'bhojpuri'],
    ['Sajal ne 500 parat dile', 'marathi'],
    ['Sajal 500 thiruppi koduthaan', 'tamil'],
    ['Sajal 500 ferot dilo', 'bengali'],
    ['Sajal paid back 500', 'english'],
  ])('detects JAMA slang in %s (%s)', (text, lang) => {
    const res = canonicalizeSlang(text);
    expect(res.replacements[0]).toMatchObject({ meaning: 'JAMA', lang });
  });

  it('has built-in coverage for every supported language', () => {
    const langs = new Set(BUILT_IN_SLANG.map((e) => e.lang));
    for (const l of ['hindi', 'hinglish', 'bhojpuri', 'marathi', 'tamil', 'bengali', 'english']) {
      expect(langs.has(l as never)).toBe(true);
    }
  });
});

describe('Slang → speech pipeline', () => {
  it('records "सजल ने मुझे 1000 रुपये लौटाए" as JAMA ₹1000 for Sajal', async () => {
    const { parsed, trace } = await runSpeechPipeline('सजल ने मुझे 1000 रुपये लौटाए', {
      ...fixtures(),
      preferGroqTextToJson: false,
    });
    expect(parsed.intent).toBe('RECORD_JAMA');
    expect(parsed.amount).toBe(1000);
    expect(parsed.customerName).toBe('Sajal');
    expect(parsed.paymentType).toBe('CASH');
    expect(trace.fumbleFix.slangReplacements?.[0].phrase).toBe('लौटाए');
    expect(trace.rawTranscript).toBe('सजल ने मुझे 1000 रुपये लौटाए');
  });

  it('maps UDHAR slang ("khate mein chadha do") to RECORD_UDHAR', async () => {
    const { parsed } = await runSpeechPipeline('Sajal ke 250 khate mein chadha do', {
      ...fixtures(),
      preferGroqTextToJson: false,
    });
    expect(parsed.intent).toBe('RECORD_UDHAR');
    expect(parsed.amount).toBe(250);
  });

  it('maps BALANCE slang ("bakaya") to a balance inquiry', async () => {
    const { parsed } = await runSpeechPipeline('Sajal ka kitna bakaya hai?', {
      ...fixtures(),
      preferGroqTextToJson: false,
    });
    expect(parsed.intent).toBe('BALANCE_INQUIRY');
  });

  it('keeps retraction working after slang rewrite', async () => {
    const { parsed } = await runSpeechPipeline('Sajal ne 500 nahi 400 lautaye', {
      ...fixtures(),
      preferGroqTextToJson: false,
    });
    expect(parsed.intent).toBe('RECORD_JAMA');
    expect(parsed.amount).toBe(400);
  });

  it('sends slang-resolved text to the LLM', async () => {
    let seen = '';
    await runSpeechPipeline('Sajal ne 700 lautaye', {
      ...fixtures(),
      llmFallback: {
        model: 'stub',
        extractStructuredIntent: async (t: string) => {
          seen = t;
          return null;
        },
      } as never,
      isOnline: () => true,
    });
    expect(seen).toBe('Sajal ne 700 diye');
  });
});

describe('Custom (shopkeeper-taught) slang', () => {
  it('lets the shopkeeper add a new slang word that the pipeline then understands', async () => {
    const before = await runSpeechPipeline('Sajal 600 thama gaya', { ...fixtures(), preferGroqTextToJson: false });
    expect(before.parsed.intent).not.toBe('RECORD_JAMA');

    const res = addCustomSlang({ phrase: 'thama gaya', meaning: 'JAMA', lang: 'hinglish' });
    expect(res.ok).toBe(true);
    expect(loadCustomSlang()).toHaveLength(1);

    const after = await runSpeechPipeline('Sajal 600 thama gaya', { ...fixtures(), preferGroqTextToJson: false });
    expect(after.parsed.intent).toBe('RECORD_JAMA');
    expect(after.parsed.amount).toBe(600);
    expect(after.trace.fumbleFix.slangReplacements?.[0].source).toBe('custom');
  });

  it('supports CUSTOM replacements (e.g. product slang)', () => {
    addCustomSlang({ phrase: 'meetha', meaning: 'CUSTOM', lang: 'hinglish', canonical: 'chini' });
    expect(canonicalizeSlang('2 kilo meetha').text).toBe('2 kilo chini');
  });

  it('custom entries override built-ins and can be removed', () => {
    addCustomSlang({ phrase: 'kadan', meaning: 'CUSTOM', lang: 'tamil', canonical: 'karz' });
    expect(canonicalizeSlang('kadan').text).toBe('karz');
    removeCustomSlang('kadan');
    expect(canonicalizeSlang('kadan').text).toBe('udhar');
  });

  it('refuses to redefine protected core words or empty input', () => {
    expect(addCustomSlang({ phrase: 'nahi', meaning: 'JAMA', lang: 'hindi' }).ok).toBe(false);
    expect(addCustomSlang({ phrase: 'haan', meaning: 'UDHAR', lang: 'hindi' }).ok).toBe(false);
    expect(addCustomSlang({ phrase: '  ', meaning: 'JAMA', lang: 'hindi' }).ok).toBe(false);
    expect(addCustomSlang({ phrase: 'xyz', meaning: 'CUSTOM', lang: 'hindi' }).ok).toBe(false);
  });
});
