import { describe, expect, it } from 'vitest';
import {
  matchCustomer,
  matchProduct,
  phoneticNormalize,
  resolveRetractions,
} from '../fumbleResolver';
import { runSpeechPipeline } from '../speechPipeline';
import { buildConfirmationPrompt, parseConfirmationResponse } from '../voiceConfirm';
import { createTestLedger } from './testFixtures';

function setupFixtures() {
  const ledger = createTestLedger(new Date('2026-11-27T11:00:00+05:30'));
  return {
    customers: ledger.getCustomers(),
    products: ledger.getProducts(),
  };
}

describe('Phonetic Normalizer & Fumble Resolver (25+ Noisy Hinglish Cases)', () => {
  it('normalizes Indian accent confusions (v/w, s/sh, z/j, aa/a, ee/i, oo/u)', () => {
    expect(phoneticNormalize('Cheeni')).toBe(phoneticNormalize('Chini'));
    expect(phoneticNormalize('Wikas')).toBe(phoneticNormalize('Vikas'));
    expect(phoneticNormalize('Joya')).toBe(phoneticNormalize('Zoya'));
    expect(phoneticNormalize('Sajjal')).toBe(phoneticNormalize('Sajal'));
    expect(phoneticNormalize('Shakar')).toBe(phoneticNormalize('Sakar'));
    expect(phoneticNormalize('Doodh')).toBe(phoneticNormalize('Dudh'));
    expect(phoneticNormalize('Aata')).toBe(phoneticNormalize('Atta'));
    expect(phoneticNormalize('Chaval')).toBe(phoneticNormalize('Chawal'));
  });

  const noisyTranscriptCases: Array<{
    name: string;
    transcript: string;
    expectedIntent: string;
    expectedCustomer?: string;
    expectedAction: 'AUTO_SELECT' | 'DISAMBIGUATE' | 'UNKNOWN';
    expectedAmount?: number;
    expectedItem?: string;
    expectedQty?: number;
  }> = [
    {
      name: '1. Clean Hindi/Hinglish udhar entry',
      transcript: 'Sajal ke naam 2 kilo chini 90 rupaye udhar likh do',
      expectedIntent: 'RECORD_UDHAR',
      expectedCustomer: 'Sajal',
      expectedAction: 'AUTO_SELECT',
      expectedAmount: 90,
      expectedItem: 'Chini',
      expectedQty: 2,
    },
    {
      name: '2. Double-letter fumbled name (Sajjal -> Sajal)',
      transcript: 'Sajjal ke naam 150 rupaye udhar likho',
      expectedIntent: 'RECORD_UDHAR',
      expectedCustomer: 'Sajal',
      expectedAction: 'AUTO_SELECT',
      expectedAmount: 150,
    },
    {
      name: '3. Mid-sentence amount retraction with "nahi"',
      transcript: 'Sajal ke 500... nahi 400 rupaye likho',
      expectedIntent: 'RECORD_UDHAR',
      expectedCustomer: 'Sajal',
      expectedAction: 'AUTO_SELECT',
      expectedAmount: 400,
    },
    {
      name: '4. Mid-sentence quantity retraction ("2 kilo... nahi 3 kilo chini")',
      transcript: 'Sajal ke naam 2 kilo... nahi 3 kilo chini udhar',
      expectedIntent: 'RECORD_UDHAR',
      expectedCustomer: 'Sajal',
      expectedAction: 'AUTO_SELECT',
      expectedItem: 'Chini',
      expectedQty: 3,
      expectedAmount: 135, // 3 * 45 auto-calculated
    },
    {
      name: '5. v/w accent swap (Wikas -> Vikas) + ee/i swap (cheeni -> Chini)',
      transcript: 'Wikas ke naam 2 kilo cheeni udhar likh do',
      expectedIntent: 'RECORD_UDHAR',
      expectedCustomer: 'Vikas',
      expectedAction: 'AUTO_SELECT',
      expectedItem: 'Chini',
      expectedQty: 2,
      expectedAmount: 90,
    },
    {
      name: '6. z/j accent swap (Joya -> Zoya) + oo/u swap (dudh -> Doodh)',
      transcript: 'Joya ke naam 2 litre dudh udhar likho',
      expectedIntent: 'RECORD_UDHAR',
      expectedCustomer: 'Zoya',
      expectedAction: 'AUTO_SELECT',
      expectedItem: 'Doodh',
      expectedQty: 2,
      expectedAmount: 120,
    },
    {
      name: '7. s/sh confusion (Rames -> Ramesh) + aa/a (daal -> Dal)',
      transcript: 'Rames ke naam 1 kilo daal 140 rupaye udhar',
      expectedIntent: 'RECORD_UDHAR',
      expectedCustomer: 'Ramesh',
      expectedAction: 'AUTO_SELECT',
      expectedItem: 'Dal',
      expectedQty: 1,
      expectedAmount: 140,
    },
    {
      name: '8. Ambiguous fumbled name "Sejal" -> triggers DISAMBIGUATE (Sajal vs Sujal)',
      transcript: 'Sejal ke 200 rupaye udhar likho',
      expectedIntent: 'RECORD_UDHAR',
      expectedAction: 'DISAMBIGUATE',
      expectedAmount: 200,
    },
    {
      name: '9. Retraction with "matlab"',
      transcript: 'Vikas ke 300 matlab 250 rupaye udhar likho',
      expectedIntent: 'RECORD_UDHAR',
      expectedCustomer: 'Vikas',
      expectedAction: 'AUTO_SELECT',
      expectedAmount: 250,
    },
    {
      name: '10. Retraction with "sorry"',
      transcript: 'Zoya ke 600 sorry 450 rupaye udhar',
      expectedIntent: 'RECORD_UDHAR',
      expectedCustomer: 'Zoya',
      expectedAction: 'AUTO_SELECT',
      expectedAmount: 450,
    },
    {
      name: '11. Retraction with "galti se"',
      transcript: 'Sajal ke 800 rupaye galti se 350 rupaye likho',
      expectedIntent: 'RECORD_UDHAR',
      expectedCustomer: 'Sajal',
      expectedAction: 'AUTO_SELECT',
      expectedAmount: 350,
    },
    {
      name: '12. Retraction with "cancel"',
      transcript: 'Ramesh ke 2 kilo... cancel 5 kilo aata udhar',
      expectedIntent: 'RECORD_UDHAR',
      expectedCustomer: 'Ramesh',
      expectedAction: 'AUTO_SELECT',
      expectedItem: 'Atta',
      expectedQty: 5,
      expectedAmount: 200,
    },
    {
      name: '13. Customer name retraction ("Vikas nahi Sajal")',
      transcript: 'Vikas nahi Sajal ke 300 rupaye udhar likho',
      expectedIntent: 'RECORD_UDHAR',
      expectedCustomer: 'Sajal',
      expectedAction: 'AUTO_SELECT',
      expectedAmount: 300,
    },
    {
      name: '14. Devanagari script input (सजल के नाम 2 किलो चीनी 90 रुपये उधार)',
      transcript: 'सजल के नाम 2 किलो चीनी 90 रुपये उधार लिखो',
      expectedIntent: 'RECORD_UDHAR',
      expectedCustomer: 'Sajal',
      expectedAction: 'AUTO_SELECT',
      expectedItem: 'Chini',
      expectedQty: 2,
      expectedAmount: 90,
    },
    {
      name: '15. Spoken Hindi number word ("do kilo chaval")',
      transcript: 'Karthik ke naam do kilo chaval udhar likho',
      expectedIntent: 'RECORD_UDHAR',
      expectedCustomer: 'Karthik',
      expectedAction: 'AUTO_SELECT',
      expectedItem: 'Chawal',
      expectedQty: 2,
      expectedAmount: 130,
    },
    {
      name: '16. Tamil-accented aspirated consonant drop (Kartik -> Karthik)',
      transcript: 'Kartik ke naam 1 litre tel 150 rupaye udhar',
      expectedIntent: 'RECORD_UDHAR',
      expectedCustomer: 'Karthik',
      expectedAction: 'AUTO_SELECT',
      expectedItem: 'Tel',
      expectedQty: 1,
      expectedAmount: 150,
    },
    {
      name: '17. Unknown customer (< 50% match) asks to repeat or add new',
      transcript: 'Brijmohan ke 250 rupaye udhar likho',
      expectedIntent: 'RECORD_UDHAR',
      expectedAction: 'UNKNOWN',
      expectedAmount: 250,
    },
    {
      name: '18. Jama (cash payment received)',
      transcript: 'Sajal ne 500 rupaye cash jama kiye',
      expectedIntent: 'RECORD_JAMA',
      expectedCustomer: 'Sajal',
      expectedAction: 'AUTO_SELECT',
      expectedAmount: 500,
    },
    {
      name: '19. Jama via UPI',
      transcript: 'Vikas ne 300 rupaye upi se diye',
      expectedIntent: 'RECORD_JAMA',
      expectedCustomer: 'Vikas',
      expectedAction: 'AUTO_SELECT',
      expectedAmount: 300,
    },
    {
      name: '20. Balance inquiry with fumbled name',
      transcript: 'Sajjal ka kitna baaki hai?',
      expectedIntent: 'BALANCE_INQUIRY',
      expectedCustomer: 'Sajal',
      expectedAction: 'AUTO_SELECT',
    },
    {
      name: '21. Today udhar inquiry',
      transcript: 'Aaj kitna udhar hua?',
      expectedIntent: 'TODAY_UDHAR_INQUIRY',
      expectedAction: 'AUTO_SELECT',
    },
    {
      name: '22. Last payment inquiry',
      transcript: 'Sajal ne pichli baar kab paise diye the?',
      expectedIntent: 'LAST_PAYMENT_INQUIRY',
      expectedCustomer: 'Sajal',
      expectedAction: 'AUTO_SELECT',
    },
    {
      name: '23. Customer View self inquiry',
      transcript: 'Mera kitna hisaab hai?',
      expectedIntent: 'CUSTOMER_SELF_INQUIRY',
      expectedAction: 'AUTO_SELECT',
    },
    {
      name: '24. Voice approve reminder command',
      transcript: 'Bhej do',
      expectedIntent: 'APPROVE_REMINDER',
      expectedAction: 'AUTO_SELECT',
    },
  ];

  for (const tc of noisyTranscriptCases) {
    it(tc.name, async () => {
      const { customers, products } = setupFixtures();
      const { parsed } = await runSpeechPipeline(tc.transcript, { customers, products });

      expect(parsed.intent).toBe(tc.expectedIntent);
      expect(parsed.action).toBe(tc.expectedAction);
      if (tc.expectedCustomer) {
        expect(parsed.customerName).toBe(tc.expectedCustomer);
      }
      if (tc.expectedAmount !== undefined) {
        expect(parsed.amount).toBe(tc.expectedAmount);
      }
      if (tc.expectedItem) {
        expect(parsed.items[0]?.productName).toBe(tc.expectedItem);
      }
      if (tc.expectedQty !== undefined) {
        expect(parsed.items[0]?.quantity).toBe(tc.expectedQty);
      }
    });
  }

  it('produces exact Hinglish disambiguation prompt for "Sejal" (Sajal vs Sujal)', () => {
    const { customers } = setupFixtures();
    const res = matchCustomer('Sejal', customers);
    expect(res.action).toBe('DISAMBIGUATE');
    expect(res.disambiguationPrompt).toContain('Sajal');
    expect(res.disambiguationPrompt).toContain('Sujal');
  });

  it('matches homophone/alias product "shakkar" and "sugar" to Chini', () => {
    const { products } = setupFixtures();
    const r1 = matchProduct('shakar', products);
    const r2 = matchProduct('sugar', products);
    expect(r1.action).toBe('AUTO_SELECT');
    expect(r1.bestMatch?.entity.name).toBe('Chini');
    expect(r2.action).toBe('AUTO_SELECT');
    expect(r2.bestMatch?.entity.name).toBe('Chini');
  });

  it('parses confirmation keywords ("haan", "ha", "ok", "theek hai", "likh do") vs rejection ("naa", "nahi", "ruko", "galat")', () => {
    for (const yes of ['haan', 'ha', 'ok', 'theek hai', 'likh do', 'हाँ', 'ठीक है']) {
      expect(parseConfirmationResponse(yes)).toBe('CONFIRM');
    }
    for (const no of ['naa', 'nahi', 'ruko', 'galat', 'cancel', 'नहीं', 'गलत']) {
      expect(parseConfirmationResponse(no)).toBe('REJECT');
    }
    expect(parseConfirmationResponse('kuch aur baat')).toBe('UNKNOWN');
  });

  it('builds natural Hinglish TTS confirmation prompt', async () => {
    const { customers, products } = setupFixtures();
    const { parsed } = await runSpeechPipeline(
      'Sajal ke naam 2 kilo chini 90 rupaye udhar likh do',
      { customers, products },
    );
    const prompt = buildConfirmationPrompt(parsed);
    expect(prompt).toBe(
      'Sajal ke naam 2 kilo Chini, 90 rupaye udhar likh dun? Haan ya Naa bolein.',
    );
  });

  it('records retraction details cleanly', () => {
    const res = resolveRetractions('2 kilo... nahi 3 kilo chini');
    expect(res.cleaned).toBe('3 kilo chini');
    expect(res.retractions).toHaveLength(1);
    expect(res.retractions[0].retractedFragment).toBe('2 kilo');
  });
});
