import { describe, expect, it } from 'vitest';
import { runProactiveInsights } from '../insightsEngine';
import { createTestLedger } from './testFixtures';
import {
  approveReminderDraft,
  checkReminderEligibility,
  createReminderDraft,
  isQuietHours,
  logCustomerPromiseReply,
  parsePromiseDate,
} from '../reminderService';
import { BolKhataStorage } from '../../storage/db';

describe('Proactive Insights & Respectful Reminder Service', () => {
  const fixedDaytime = new Date('2026-11-27T11:30:00+05:30'); // Friday 11:30 AM

  it('enforces Quiet Hours strictly between 9:00 PM (21:00) and 9:00 AM (09:00)', () => {
    expect(isQuietHours(new Date('2026-11-27T21:00:00'))).toBe(true);
    expect(isQuietHours(new Date('2026-11-27T23:45:00'))).toBe(true);
    expect(isQuietHours(new Date('2026-11-27T02:15:00'))).toBe(true);
    expect(isQuietHours(new Date('2026-11-27T08:59:00'))).toBe(true);

    expect(isQuietHours(new Date('2026-11-27T09:00:00'))).toBe(false);
    expect(isQuietHours(new Date('2026-11-27T14:30:00'))).toBe(false);
    expect(isQuietHours(new Date('2026-11-27T20:59:00'))).toBe(false);
  });

  it('blocks reminder generation during quiet hours even for opted-in overdue customers', () => {
    const ledger = createTestLedger(fixedDaytime);
    const sajal = ledger.getCustomerById('cust_sajal')!;
    const nightTime = new Date('2026-11-27T22:15:00');

    const { draft, eligibility } = createReminderDraft(sajal, 1000, 23, nightTime);
    expect(draft).toBeNull();
    expect(eligibility.allowed).toBe(false);
    expect(eligibility.reason).toBe('QUIET_HOURS');
  });

  it('strictly excludes customers with optInReminders === false', () => {
    const ledger = createTestLedger(fixedDaytime);
    const ramesh = ledger.getCustomerById('cust_ramesh')!;
    expect(ramesh.optInReminders).toBe(false);

    const { draft, eligibility } = createReminderDraft(ramesh, 500, 25, fixedDaytime);
    expect(draft).toBeNull();
    expect(eligibility.allowed).toBe(false);
    expect(eligibility.reason).toBe('OPTED_OUT');
  });

  it('drafts polite reminders in customer preferredLang and requires explicit shopkeeper approval', () => {
    const ledger = createTestLedger(fixedDaytime);
    const sajal = ledger.getCustomerById('cust_sajal')!;
    const vikas = ledger.getCustomerById('cust_vikas')!;

    const resHi = createReminderDraft(sajal, 1000, 23, fixedDaytime);
    expect(resHi.draft).not.toBeNull();
    expect(resHi.draft!.status).toBe('PENDING_APPROVAL'); // Never auto-sent
    expect(resHi.draft!.messageText).toContain('नमस्ते Sajal जी');
    expect(resHi.draft!.whatsappUrl).toContain('https://wa.me/');

    const resEn = createReminderDraft(vikas, 650, 16, fixedDaytime);
    expect(resEn.draft).not.toBeNull();
    expect(resEn.draft!.messageText).toContain('gentle reminder');

    // Explicit approval moves to APPROVED_SENT
    ledger.addReminderDraft(resHi.draft!);
    const approved = approveReminderDraft(ledger, resHi.draft!.id, fixedDaytime);
    expect(approved?.status).toBe('APPROVED_SENT');
    expect(approved?.sentAt).toBeDefined();
  });

  it('parses Hinglish relative promise-to-pay replies accurately', () => {
    // Reference: Friday, 2026-11-27
    const sunday = parsePromiseDate('Sunday ko dunga', fixedDaytime);
    expect(sunday.promisedPayDate).toBe('2026-11-29');

    const kal = parsePromiseDate('Kal de dunga bhaiya', fixedDaytime);
    expect(kal.promisedPayDate).toBe('2026-11-28');

    const parso = parsePromiseDate('Parso dunga', fixedDaytime);
    expect(parso.promisedPayDate).toBe('2026-11-29');

    const nextMonth5 = parsePromiseDate('Agle mahine ki 5 tarikh ko', fixedDaytime);
    expect(nextMonth5.promisedPayDate).toBe('2026-12-05');

    const date15 = parsePromiseDate('15 tarikh ko dunga', fixedDaytime);
    expect(date15.promisedPayDate).toBe('2026-12-15');
  });

  it('pauses pending and future reminders once a customer promise-to-pay is logged', () => {
    const ledger = createTestLedger(fixedDaytime);
    const sajal = ledger.getCustomerById('cust_sajal')!;

    const { draft } = createReminderDraft(sajal, 1000, 23, fixedDaytime);
    ledger.addReminderDraft(draft!);

    const parsed = logCustomerPromiseReply(ledger, sajal.id, 'Sunday ko dunga', fixedDaytime);
    expect(parsed.promisedPayDate).toBe('2026-11-29');

    // Existing pending reminder is paused
    expect(ledger.getReminders()[0].status).toBe('PAUSED_PROMISE');

    // New reminder before Sunday is blocked
    const eligBefore = checkReminderEligibility(sajal, 1000, new Date('2026-11-28T11:00:00'));
    expect(eligBefore.allowed).toBe(false);
    expect(eligBefore.reason).toBe('PROMISE_ACTIVE');

    // Reminder after Sunday is allowed again
    const eligAfter = checkReminderEligibility(sajal, 1000, new Date('2026-11-30T11:00:00'));
    expect(eligAfter.allowed).toBe(true);
  });

  it('generates Credit Aging alerts (>14d warning, >21d critical) and Low Stock alerts', () => {
    const ledger = createTestLedger(fixedDaytime);

    // Deduct 2 kilo Chini (5 -> 3, threshold is 4)
    ledger.recordTransaction({
      customerId: 'cust_sajal',
      type: 'UDHAR',
      items: [{ productId: 'prod_chini', productName: 'Chini', quantity: 2, unit: 'kilo', lineTotal: 90 }],
      amount: 90,
      rawTranscript: 'Sajal ke naam 2 kilo chini 90 rupaye udhar',
      timestamp: fixedDaytime.toISOString(),
    });

    const alerts = runProactiveInsights(ledger, { now: fixedDaytime });
    const sajalAging = alerts.find((a) => a.kind === 'CREDIT_AGING' && a.customerId === 'cust_sajal');
    const vikasAging = alerts.find((a) => a.kind === 'CREDIT_AGING' && a.customerId === 'cust_vikas');
    const chiniStock = alerts.find((a) => a.kind === 'LOW_STOCK' && a.productId === 'prod_chini');

    expect(sajalAging?.severity).toBe('CRITICAL');
    expect(sajalAging?.spokenMessage).toContain('teen hafte');
    expect(vikasAging?.severity).toBe('WARNING');
    expect(chiniStock?.spokenMessage).toContain('Chini 3 kilo bachi hai');
  });
});
