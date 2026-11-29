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
});
