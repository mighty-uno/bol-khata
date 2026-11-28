import { describe, expect, it } from 'vitest';
import { LedgerEngine } from '../ledgerEngine';
import { executeVoiceQuery } from '../queryEngine';
import { runSpeechPipeline } from '../speechPipeline';
import { BolKhataStorage } from '../../storage/db';

describe('Negative Balance (We Owe), Today Credit/Debit Summary & Pending Receivables List', () => {
  it('speaks in the same dialect that shop owes money when customer overpaid (negative balance)', async () => {
    const ledger = new LedgerEngine(new BolKhataStorage({ memoryOnly: true }));
    const sajal = ledger.addCustomer({
      id: 'cust_sajal',
      name: 'Sajal',
      fatherOrSpouseName: 'S/o Rajesh',
    });

    // Sajal bought ₹300 udhar and deposited ₹500 jama -> balance is -200 (shop owes Sajal ₹200!)
    ledger.recordTransaction({
      customerId: sajal.id,
      type: 'UDHAR',
      amount: 300,
      rawTranscript: 'Sajal ke 300 udhar',
    });
    ledger.recordTransaction({
      customerId: sajal.id,
      type: 'JAMA',
      amount: 500,
      rawTranscript: 'Sajal ne 500 jama kiye',
    });

    expect(ledger.getCustomerBalance(sajal.id)).toBe(-200);

    const { parsed } = await runSpeechPipeline('Sajal ka kitna baaki hai?', {
      customers: ledger.getCustomers(),
      products: ledger.getProducts(),
    });

    // Hinglish
    const hinglishCard = executeVoiceQuery(parsed, ledger, {
      lang: 'hi-IN',
      dialect: 'North Indian Hinglish',
    });
    expect(hinglishCard.primaryValue).toBe('We Owe ₹200');
    expect(hinglishCard.spokenMessage).toContain('wapas dene hain');
    expect(hinglishCard.spokenMessage).toContain('200');

    // Bhojpuri dialect
    const bhojpuriCard = executeVoiceQuery(parsed, ledger, {
      lang: 'hi-IN',
      dialect: 'Bhojpuri / Purvanchali',
    });
    expect(bhojpuriCard.spokenMessage).toContain('baaki naikhe');
    expect(bhojpuriCard.spokenMessage).toContain('200');

    // English
    const enCard = executeVoiceQuery(parsed, ledger, {
      lang: 'en-IN',
      dialect: 'Indian English',
    });
    expect(enCard.spokenMessage).toContain('we owe Sajal 200 rupees');
  });

  it('answers today credit/sale, received/debit, and overall summary query', async () => {
    const now = new Date('2026-11-28T15:00:00+05:30');
    const ledger = new LedgerEngine(new BolKhataStorage({ memoryOnly: true }));
    const sajal = ledger.addCustomer({ id: 'c1', name: 'Sajal', fatherOrSpouseName: 'S/o A' });
    const vikas = ledger.addCustomer({ id: 'c2', name: 'Vikas', fatherOrSpouseName: 'S/o B' });

    // Older entry
    ledger.recordTransaction({
      customerId: sajal.id,
      type: 'UDHAR',
      amount: 1000,
      rawTranscript: 'old udhar',
      timestamp: new Date('2026-11-20T11:00:00+05:30').toISOString(),
    });
    // Today's entries
    ledger.recordTransaction({
      customerId: vikas.id,
      type: 'UDHAR',
      amount: 450,
      rawTranscript: 'today sale',
      timestamp: now.toISOString(),
    });
    ledger.recordTransaction({
      customerId: sajal.id,
      type: 'JAMA',
      amount: 300,
      rawTranscript: 'today received',
      timestamp: now.toISOString(),
    });

    const { parsed } = await runSpeechPipeline(
      'Tell me about todays credit and debit and overall amount',
      {
        customers: ledger.getCustomers(),
        products: ledger.getProducts(),
      },
    );
    expect(parsed.intent).toBe('TODAY_SUMMARY_INQUIRY');

    const card = executeVoiceQuery(parsed, ledger, { lang: 'en-IN', now });
    expect(card.kind).toBe('TODAY_SUMMARY');
    expect(card.summaryStats?.todayUdhar).toBe(450);
    expect(card.summaryStats?.todayJama).toBe(300);
    expect(card.summaryStats?.overallReceivable).toBe(1150); // 700 (Sajal) + 450 (Vikas)
    expect(card.spokenMessage).toContain('450');
    expect(card.spokenMessage).toContain('300');
    expect(card.spokenMessage).toContain('1,150');
  });

  it('returns only users with positive pending receivables sorted highest first', async () => {
    const ledger = new LedgerEngine(new BolKhataStorage({ memoryOnly: true }));
    const sajal = ledger.addCustomer({ id: 'c1', name: 'Sajal', fatherOrSpouseName: 'S/o A' });
    const vikas = ledger.addCustomer({ id: 'c2', name: 'Vikas', fatherOrSpouseName: 'S/o B' });
    const zoya = ledger.addCustomer({ id: 'c3', name: 'Zoya', fatherOrSpouseName: 'D/o C' });

    ledger.recordTransaction({ customerId: sajal.id, type: 'UDHAR', amount: 300, rawTranscript: 'u' });
    ledger.recordTransaction({ customerId: vikas.id, type: 'UDHAR', amount: 800, rawTranscript: 'u' });
    // Zoya overpaid (balance -100) -> must NOT appear in pending receivables list!
    ledger.recordTransaction({ customerId: zoya.id, type: 'JAMA', amount: 100, rawTranscript: 'j' });

    const { parsed } = await runSpeechPipeline(
      'Show me list of all users which have pending money to be received',
      {
        customers: ledger.getCustomers(),
        products: ledger.getProducts(),
      },
    );
    expect(parsed.intent).toBe('PENDING_USERS_INQUIRY');

    const card = executeVoiceQuery(parsed, ledger, { lang: 'hi-IN' });
    expect(card.kind).toBe('PENDING_USERS');
    expect(card.pendingCustomers).toHaveLength(2);
    expect(card.pendingCustomers?.[0].customer.name).toBe('Vikas');
    expect(card.pendingCustomers?.[0].balance).toBe(800);
    expect(card.pendingCustomers?.[1].customer.name).toBe('Sajal');
    expect(card.pendingCustomers?.[1].balance).toBe(300);
    expect(card.spokenMessage).toContain('Vikas');
    expect(card.spokenMessage).toContain('Sajal');
    expect(card.spokenMessage).not.toContain('Zoya');
  });

  it('answers last month, last year, and specific date credit/debit queries', async () => {
    const now = new Date('2026-11-28T15:00:00+05:30');
    const ledger = new LedgerEngine(new BolKhataStorage({ memoryOnly: true }));
    const sajal = ledger.addCustomer({ id: 'c1', name: 'Sajal', fatherOrSpouseName: 'S/o A' });

    // Last year (2025)
    ledger.recordTransaction({
      customerId: sajal.id,
      type: 'UDHAR',
      amount: 2500,
      rawTranscript: '2025 sale',
      timestamp: new Date('2025-07-10T12:00:00+05:30').toISOString(),
    });
    // Last month (Oct 2026)
    ledger.recordTransaction({
      customerId: sajal.id,
      type: 'UDHAR',
      amount: 900,
      rawTranscript: 'oct sale',
      timestamp: new Date('2026-10-15T12:00:00+05:30').toISOString(),
    });
    ledger.recordTransaction({
      customerId: sajal.id,
      type: 'JAMA',
      amount: 400,
      rawTranscript: 'oct received',
      timestamp: new Date('2026-10-20T12:00:00+05:30').toISOString(),
    });
    // Specific date: 15 November 2026
    ledger.recordTransaction({
      customerId: sajal.id,
      type: 'UDHAR',
      amount: 350,
      rawTranscript: '15 nov sale',
      timestamp: new Date('2026-11-15T14:00:00+05:30').toISOString(),
    });

    // 1. Last month
    const qLastMonth = await runSpeechPipeline('Pichle mahine ka credit aur debit batao', {
      customers: ledger.getCustomers(),
      products: ledger.getProducts(),
    });
    expect(qLastMonth.parsed.intent).toBe('PERIOD_SUMMARY_INQUIRY');
    const resLastMonth = executeVoiceQuery(qLastMonth.parsed, ledger, { lang: 'hi-IN', now });
    expect(resLastMonth.kind).toBe('PERIOD_SUMMARY');
    expect(resLastMonth.summaryStats?.todayUdhar).toBe(900);
    expect(resLastMonth.summaryStats?.todayJama).toBe(400);

    // 2. Last year
    const qLastYear = await runSpeechPipeline('Last year ka total sale batao', {
      customers: ledger.getCustomers(),
      products: ledger.getProducts(),
    });
    expect(qLastYear.parsed.intent).toBe('PERIOD_SUMMARY_INQUIRY');
    const resLastYear = executeVoiceQuery(qLastYear.parsed, ledger, { lang: 'en-IN', now });
    expect(resLastYear.summaryStats?.todayUdhar).toBe(2500);
    expect(resLastYear.periodLabel).toContain('2025');

    // 3. Specific date (15 November)
    const qSpecific = await runSpeechPipeline('15 November ka hisaab batao', {
      customers: ledger.getCustomers(),
      products: ledger.getProducts(),
    });
    expect(qSpecific.parsed.intent).toBe('PERIOD_SUMMARY_INQUIRY');
    const resSpecific = executeVoiceQuery(qSpecific.parsed, ledger, { lang: 'hi-IN', now });
    expect(resSpecific.summaryStats?.todayUdhar).toBe(350);
    expect(resSpecific.entries).toHaveLength(1);
  });
});
