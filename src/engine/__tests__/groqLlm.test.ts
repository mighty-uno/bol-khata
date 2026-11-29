import { describe, expect, it, vi } from 'vitest';
import {
  BOL_KHATA_JSON_SCHEMA,
  GROQ_GPT_OSS_20B_MODEL,
  GroqGptOssProvider,
} from '../llmFallback';
import { createTestLedger } from './testFixtures';
import { runSpeechPipeline } from '../speechPipeline';
import { BolKhataStorage } from '../../storage/db';

describe('Groq GPT-OSS 20B Text-to-JSON Provider', () => {
  it('calls Groq Chat Completions with model openai/gpt-oss-20b and strict json_schema', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                intent: 'RECORD_UDHAR',
                customerName: 'Sajal',
                items: [{ name: 'Chini', quantity: 2, unit: 'kilo' }],
                quantity: 2,
                unit: 'kilo',
                amount: 90,
                paymentType: 'UDHAR',
              }),
            },
          },
        ],
      }),
    });

    const provider = new GroqGptOssProvider({
      fetchFn: mockFetch as unknown as typeof fetch,
    });

    const result = await provider.extractStructuredIntent(
      'Sajal ke naam 2 kilo chini 90 rupaye udhar likh do',
    );

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('/api/groq-extract');

    const sentBody = JSON.parse(init.body);
    expect(sentBody.model).toBe(GROQ_GPT_OSS_20B_MODEL);
    expect(sentBody.response_format.type).toBe('json_schema');
    expect(sentBody.response_format.json_schema.strict).toBe(true);
    expect(sentBody.response_format.json_schema.name).toBe(BOL_KHATA_JSON_SCHEMA.name);

    expect(result).toEqual({
      intent: 'RECORD_UDHAR',
      customerName: 'Sajal',
      items: [{ name: 'Chini', quantity: 2, unit: 'kilo' }],
      quantity: 2,
      unit: 'kilo',
      amount: 90,
      paymentType: 'UDHAR',
    });
  });

  it('integrates Groq GPT-OSS 20B JSON output into speechPipeline with local phonetic entity matching', async () => {
    const ledger = createTestLedger();

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                intent: 'RECORD_UDHAR',
                customerName: 'Sajjal',
                items: [{ name: 'Cheeni', quantity: 3, unit: 'kilo' }],
                quantity: 3,
                unit: 'kilo',
                amount: 135,
                paymentType: 'UDHAR',
              }),
            },
          },
        ],
      }),
    });

    const provider = new GroqGptOssProvider({
      fetchFn: mockFetch as unknown as typeof fetch,
    });

    const { parsed, trace } = await runSpeechPipeline(
      'Sajjal ko 2 kilo nahi 3 kilo cheeni udhar de diya',
      {
        customers: ledger.getCustomers(),
        products: ledger.getProducts(),
        llmFallback: provider,
        preferGroqTextToJson: true,
        isOnline: () => true,
      },
    );

    expect(parsed.usedLlmFallback).toBe(true);
    expect(parsed.llmModel).toBe('openai/gpt-oss-20b');
    expect(parsed.customerName).toBe('Sajal'); // Matched locally from "Sajjal"
    expect(parsed.items[0]?.productName).toBe('Chini'); // Matched locally from "Cheeni"
    expect(parsed.amount).toBe(135);
    expect(trace.fumbleFix.llmJson?.amount).toBe(135);
  });

  it('falls back cleanly to local phonetic rules if Groq returns an error or device is offline', async () => {
    const ledger = createTestLedger();

    const failingFetch = vi.fn().mockRejectedValue(new Error('Network down'));
    const provider = new GroqGptOssProvider({
      fetchFn: failingFetch as unknown as typeof fetch,
    });

    const { parsed } = await runSpeechPipeline('Sajal ke 500... nahi 400 rupaye likho', {
      customers: ledger.getCustomers(),
      products: ledger.getProducts(),
      llmFallback: provider,
      preferGroqTextToJson: true,
      isOnline: () => true,
    });

    expect(parsed.usedLlmFallback).toBe(false);
    expect(parsed.customerName).toBe('Sajal');
    expect(parsed.amount).toBe(400);
    expect(parsed.action).toBe('AUTO_SELECT');
  });

  it('uses Groq GPT-OSS 20B to semantically repair ASR mishearings and identify language/dialect', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                correctedTranscript: 'meri kirana ki dukaan hai',
                nativeTranscript: 'मेरी किराना की दुकान है',
                romanTranscript: 'meri kirana ki dukaan hai',
                language: 'Hindi (Hinglish)',
                languageCode: 'hi-IN',
                dialect: 'North Indian Hinglish',
                confirmationPrompt: 'Humne aapki bhasha Hindi Hinglish pehchani hai, kya yeh sahi hai?',
                registrationPrompt: 'Apni dukaan ka naam, apna naam aur mobile number batayein.',
                confidence: 0.96,
              }),
            },
          },
        ],
      }),
    });

    const provider = new GroqGptOssProvider({
      fetchFn: mockFetch as unknown as typeof fetch,
    });

    const res = await provider.analyzeSpeechAndDialect('kiran ki dukan');
    expect(res?.correctedTranscript).toBe('meri kirana ki dukaan hai');
    expect(res?.languageCode).toBe('hi-IN');
    expect(res?.dialect).toBe('North Indian Hinglish');
    expect(res?.confirmationPrompt).toContain('Hindi Hinglish');
    expect(res?.registrationPrompt).toContain('dukaan');
  });

  it('uses Groq LLM by default and forwards multi-turn conversation history + active customer context', async () => {
    const ledger = createTestLedger();
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                intent: 'RECORD_JAMA',
                customerName: 'Sajal',
                items: [],
                quantity: null,
                unit: null,
                amount: 100,
                paymentType: 'CASH',
              }),
            },
          },
        ],
      }),
    });

    const provider = new GroqGptOssProvider({
      fetchFn: mockFetch as unknown as typeof fetch,
    });

    // Note: preferGroqTextToJson is NOT passed — LLM mode is default!
    const { parsed } = await runSpeechPipeline('usne 100 rupaye de diye', {
      customers: ledger.getCustomers(),
      products: ledger.getProducts(),
      llmFallback: provider,
      isOnline: () => true,
      conversation: {
        activeCustomerName: 'Sajal',
        lastIntent: 'BALANCE_INQUIRY',
        lockedLang: 'hi-IN',
        history: [
          {
            role: 'user',
            content: 'Sajal ka kitna baki hai?',
            timestamp: '2026-11-29T10:00:00Z',
          },
          {
            role: 'assistant',
            content: 'Sajal ka 400 rupaye baki hai.',
            timestamp: '2026-11-29T10:00:02Z',
            customerName: 'Sajal',
            intent: 'BALANCE_INQUIRY',
          },
        ],
      },
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const sentBody = JSON.parse(mockFetch.mock.calls[0][1].body);
    // System prompt + 2 history turns + current user turn = 4 messages
    expect(sentBody.messages).toHaveLength(4);
    expect(sentBody.messages[0].content).toContain('Active customer in current conversation: "Sajal"');
    expect(sentBody.messages[1]).toEqual({ role: 'user', content: 'Sajal ka kitna baki hai?' });
    expect(sentBody.messages[2]).toEqual({
      role: 'assistant',
      content: 'Sajal ka 400 rupaye baki hai.',
    });
    expect(sentBody.messages[3]).toEqual({ role: 'user', content: 'usne 100 rupaye de diye' });

    expect(parsed.usedLlmFallback).toBe(true);
    expect(parsed.intent).toBe('RECORD_JAMA');
    expect(parsed.customerName).toBe('Sajal');
    expect(parsed.amount).toBe(100);
  });

  it('retains pronoun and follow-up context locally even when offline', async () => {
    const ledger = createTestLedger();

    // Pronoun coreference offline ("usne 150 rupaye jama kiye" -> Sajal)
    const { parsed: jamaParsed } = await runSpeechPipeline('usne 150 rupaye jama kiye', {
      customers: ledger.getCustomers(),
      products: ledger.getProducts(),
      isOnline: () => false,
      conversation: {
        activeCustomerName: 'Sajal',
        lastIntent: 'BALANCE_INQUIRY',
        history: [],
      },
    });
    expect(jamaParsed.intent).toBe('RECORD_JAMA');
    expect(jamaParsed.customerName).toBe('Sajal');
    expect(jamaParsed.amount).toBe(150);

    // Follow-up balance query offline ("aur Vikas ka?")
    const { parsed: followUp } = await runSpeechPipeline('aur Vikas ka?', {
      customers: ledger.getCustomers(),
      products: ledger.getProducts(),
      isOnline: () => false,
      conversation: {
        activeCustomerName: 'Sajal',
        lastIntent: 'BALANCE_INQUIRY',
        history: [],
      },
    });
    expect(followUp.intent).toBe('BALANCE_INQUIRY');
    expect(followUp.customerName).toBe('Vikas');
  });
});
