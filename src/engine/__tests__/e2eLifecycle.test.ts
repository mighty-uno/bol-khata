import { describe, expect, it } from 'vitest';
import { runProactiveInsights } from '../insightsEngine';
import { createTestLedger } from './testFixtures';
import { executeVoiceQuery } from '../queryEngine';
import {
  approveReminderDraft,
  createReminderDraft,
  logCustomerPromiseReply,
} from '../reminderService';
import { runSpeechPipeline } from '../speechPipeline';
import { SimulatedSTTProvider, WebSpeechSTTProvider } from '../sttProvider';
import { BolKhataStorage } from '../../storage/db';

describe('Bol Khata End-to-End Lifecycle & Edge-Case Hardening', () => {
  it('completes full lifecycle: Udhar -> Fumble Fix -> Haan Confirm -> 3-Week Aging Insight -> Approve Reminder -> Sunday Promise -> Partial Jama -> Verified Balance & Hash Integrity', async () => {
    const now = new Date('2026-11-27T11:00:00+05:30');
    const ledger = createTestLedger(now);

    // Initial Sajal balance from seed: 1200 udhar (23 days ago) - 200 jama = 1000
    expect(ledger.getCustomerBalance('cust_sajal')).toBe(1000);

    // Step 1: Voice Udhar with fumbled name + mid-sentence correction
    const step1 = await runSpeechPipeline('Sajjal ke 500... nahi 400 rupaye likho', {
      customers: ledger.getCustomers(),
      products: ledger.getProducts(),
    });
    expect(step1.parsed.intent).toBe('RECORD_UDHAR');
    expect(step1.parsed.customerName).toBe('Sajal');
    expect(step1.parsed.amount).toBe(400);
    expect(step1.parsed.action).toBe('AUTO_SELECT');

    // Step 2: Confirm with "Haan"
    const confirmStep = await runSpeechPipeline('Haan', {
      customers: ledger.getCustomers(),
      products: ledger.getProducts(),
      awaitingConfirmation: true,
    });
    expect(confirmStep.parsed.intent).toBe('CONFIRM_YES');

    // Commit to tamper-proof ledger
    const udharEntry = ledger.recordTransaction({
      customerId: step1.parsed.customerMatch!.bestMatch!.entity.id,
      type: 'UDHAR',
      amount: step1.parsed.amount!,
      rawTranscript: step1.parsed.rawTranscript,
      timestamp: now.toISOString(),
    });
    expect(udharEntry.hash).toHaveLength(64);
    expect(ledger.getCustomerBalance('cust_sajal')).toBe(1400);

    // Step 3: Trigger 3-week aging insight
    const insights = runProactiveInsights(ledger, { now });
    const sajalCritical = insights.find(
      (i) => i.kind === 'CREDIT_AGING' && i.customerId === 'cust_sajal',
    );
    expect(sajalCritical).toBeDefined();
    expect(sajalCritical!.severity).toBe('CRITICAL');
    expect(sajalCritical!.amountDue).toBe(1400);

    // Step 4: Draft & Approve polite reminder via shopkeeper gatekeeper
    const sajal = ledger.getCustomerById('cust_sajal')!;
    const { draft } = createReminderDraft(sajal, 1400, sajalCritical!.daysOverdue!, now);
    expect(draft).not.toBeNull();
    ledger.addReminderDraft(draft!);

    const voiceApprove = await runSpeechPipeline('Bhej do', {
      customers: ledger.getCustomers(),
      products: ledger.getProducts(),
    });
    expect(voiceApprove.parsed.intent).toBe('APPROVE_REMINDER');

    const sent = approveReminderDraft(ledger, draft!.id, now);
    expect(sent?.status).toBe('APPROVED_SENT');

    // Step 5: Log customer reply "Sunday ko dunga" -> pauses reminders
    const promiseRes = logCustomerPromiseReply(ledger, sajal.id, 'Sunday ko dunga', now);
    expect(promiseRes.promisedPayDate).toBe('2026-11-29');
    expect(ledger.getCustomerById('cust_sajal')!.promisedPayDate).toBe('2026-11-29');

    // Step 6: Record partial Jama payment via voice
    const jamaStep = await runSpeechPipeline('Sajal ne 300 rupaye cash jama kiye', {
      customers: ledger.getCustomers(),
      products: ledger.getProducts(),
    });
    expect(jamaStep.parsed.intent).toBe('RECORD_JAMA');
    expect(jamaStep.parsed.amount).toBe(300);

    ledger.recordTransaction({
      customerId: 'cust_sajal',
      type: 'JAMA',
      amount: 300,
      paymentType: 'CASH',
      rawTranscript: jamaStep.parsed.rawTranscript,
      timestamp: now.toISOString(),
    });

    // Step 7: Verify final balance (1400 - 300 = 1100) via Voice Query & Customer View + SHA-256 chain integrity
    expect(ledger.getCustomerBalance('cust_sajal')).toBe(1100);

    const balanceQuery = await runSpeechPipeline('Sajal ka kitna baaki hai?', {
      customers: ledger.getCustomers(),
      products: ledger.getProducts(),
    });
    const card = executeVoiceQuery(balanceQuery.parsed, ledger, { now });
    expect(card.primaryValue).toBe('₹1,100');
    expect(card.chainVerified).toBe(true);

    // Customer View PIN verification
    const pinCust = ledger.getCustomerByPinOrQr('1234');
    expect(pinCust?.id).toBe('cust_sajal');

    // Verify full SHA-256 chain integrity
    expect(ledger.verifyChainIntegrity().valid).toBe(true);

    // Verify tamper detection catches any unauthorized modification
    const entries = ledger.getEntries();
    entries[entries.length - 1].amount = 99999; // Simulate tampering
    const tamperedCheck = ledger.verifyChainIntegrity();
    expect(tamperedCheck.valid).toBe(false);
    expect(tamperedCheck.brokenAtIndex).toBe(entries.length - 1);
  });

  it('handles offline mode gracefully by queueing LLM fallback without throwing', async () => {
    const ledger = createTestLedger();

    const { parsed, trace } = await runSpeechPipeline('kuch ajeeb si baat bol di', {
      customers: ledger.getCustomers(),
      products: ledger.getProducts(),
      isOnline: () => false,
      onQueueOfflineLlm: (t) => ledger.enqueueOfflineLlmRequest(t),
    });

    expect(parsed.queuedOfflineLlm).toBe(true);
    expect(trace.ttsConfirmation.status).toBe('QUEUED_OFFLINE');
    expect(ledger.getLlmQueue()).toHaveLength(1);
  });

  it('handles empty transcripts and unsupported speech API with zero unhandled rejections', async () => {
    const webStt = new WebSpeechSTTProvider('hi-IN');
    let errorMsg = '';
    let ended = false;
    await expect(
      webStt.start({
        onResult: () => {},
        onError: (e) => {
          errorMsg = e;
        },
        onEnd: () => {
          ended = true;
        },
      }),
    ).resolves.toBeUndefined();
    expect(errorMsg.length).toBeGreaterThan(0);
    expect(ended).toBe(true);

    const simStt = new SimulatedSTTProvider('hi-IN');
    let simErr = '';
    await simStt.start({
      onResult: () => {},
      onError: (e) => {
        simErr = e;
      },
      onEnd: () => {},
    });
    simStt.emitTranscript('   '); // background noise / empty transcript
    expect(simErr).toContain('Empty');
  });
});
