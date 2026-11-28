import { describe, expect, it } from 'vitest';
import { matchCustomer } from '../fumbleResolver';
import { LedgerEngine } from '../ledgerEngine';
import { runSpeechPipeline } from '../speechPipeline';
import { BolKhataStorage } from '../../storage/db';
import { createTestLedger } from './testFixtures';

describe('Separate user_profiles Table, Missing Profile Onboarding & Same-Name Identification', () => {
  it('starts completely empty with no seed data and stores new profiles in user_profiles table', async () => {
    const storage = new BolKhataStorage({ memoryOnly: true });
    const ledger = new LedgerEngine(storage);
    await ledger.init();

    // Clean start — zero seed data
    expect(ledger.getCustomers()).toHaveLength(0);
    expect(ledger.getProducts()).toHaveLength(0);
    expect(ledger.getEntries()).toHaveLength(0);
    expect(await storage.getAllUserProfiles()).toHaveLength(0);

    const added = ledger.addCustomer({
      name: 'Brijmohan',
      phone: '919877665544',
      fatherOrSpouseName: 'S/o Ramprasad',
      addressOrLandmark: 'Main Chowk',
      identifierTag: 'Chai Dukaan',
    });

    const afterProfiles = await storage.getAllUserProfiles();
    expect(afterProfiles).toHaveLength(1);
    const found = afterProfiles.find((p) => p.id === added.id);
    expect(found).toBeDefined();
    expect(found?.phone).toBe('919877665544');
    expect(found?.fatherOrSpouseName).toBe('S/o Ramprasad');
    expect(found?.addressOrLandmark).toBe('Main Chowk');
  });

  it('detects missing user profile during a transaction and flags needsProfileCreation', async () => {
    const ledger = createTestLedger();

    const { parsed } = await runSpeechPipeline('Brijmohan ke 300 rupaye udhar likho', {
      customers: ledger.getCustomers(),
      products: ledger.getProducts(),
    });

    expect(parsed.intent).toBe('RECORD_UDHAR');
    expect(parsed.action).toBe('UNKNOWN');
    expect(parsed.needsProfileCreation).toBe(true);
    expect(parsed.customerName).toBe('Brijmohan');
    expect(parsed.amount).toBe(300);
    expect(parsed.disambiguationPrompt).toContain('profile nahi mila');
  });

  it('forces DISAMBIGUATE with identifying details when multiple user profiles share the exact same name', async () => {
    const ledger = createTestLedger();

    const matchRes = matchCustomer('Rahul', ledger.getCustomers());
    expect(matchRes.action).toBe('DISAMBIGUATE');
    expect(matchRes.candidates.filter((c) => c.entity.name === 'Rahul')).toHaveLength(2);
    expect(matchRes.disambiguationPrompt).toContain('S/o Mohan Lal');
    expect(matchRes.disambiguationPrompt).toContain('S/o Dinesh Tiwari');

    const { parsed } = await runSpeechPipeline('Rahul ke 250 rupaye udhar likho', {
      customers: ledger.getCustomers(),
      products: ledger.getProducts(),
    });
    expect(parsed.intent).toBe('RECORD_UDHAR');
    expect(parsed.action).toBe('DISAMBIGUATE');
    expect(parsed.hasDuplicateNames).toBe(true);
    expect(parsed.amount).toBe(250);
  });

  it('validates store registration and persists detected language/dialect across reload', async () => {
    const storage = new BolKhataStorage({ memoryOnly: true });
    const ledger = new LedgerEngine(storage);
    await ledger.init();

    expect(ledger.isStoreRegistered()).toBe(false);
    expect(ledger.getStoreProfile()).toBeNull();

    const store = ledger.registerStoreProfile({
      shopName: 'Sharma Kirana Store',
      ownerName: 'Himanshu Sharma',
      phone: '9876543210',
      cityOrArea: 'Indore',
      detectedLanguage: 'hi-IN',
      detectedDialect: 'Hinglish / Kirana Colloquial',
      sampleUtterance: 'Namaste meri kirana dukaan hai',
    });

    expect(store.phone).toBe('919876543210');
    expect(ledger.isStoreRegistered()).toBe(true);

    // Reload from same storage -> store stays registered
    const reloaded = new LedgerEngine(storage);
    await reloaded.init();
    expect(reloaded.isStoreRegistered()).toBe(true);
    expect(reloaded.getStoreProfile()?.shopName).toBe('Sharma Kirana Store');
    expect(reloaded.getStoreProfile()?.detectedLanguage).toBe('hi-IN');
  });

  it('asks for the amount when an item and quantity are spoken without mentioning a price', async () => {
    const ledger = new LedgerEngine(new BolKhataStorage({ memoryOnly: true }));
    ledger.addCustomer({
      id: 'cust_sajal',
      name: 'Sajal',
      fatherOrSpouseName: 'S/o Rajesh',
    });

    const { parsed, trace } = await runSpeechPipeline('Sajal ko 2 kilo chini udhar likho', {
      customers: ledger.getCustomers(),
      products: ledger.getProducts(), // empty products catalog
    });

    expect(parsed.intent).toBe('RECORD_UDHAR');
    expect(parsed.customerName).toBe('Sajal');
    expect(parsed.items[0]?.quantity).toBe(2);
    expect(parsed.items[0]?.unit).toBe('kilo');
    expect(parsed.needsAmount).toBe(true);
    expect(parsed.disambiguationPrompt).toContain('kitne rupaye');
    expect(trace.ttsConfirmation.status).toBe('NEEDS_CLARIFICATION');
  });
});
