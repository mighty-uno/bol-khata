import type {
  Customer,
  LedgerEntry,
  LedgerItem,
  PaymentType,
  Product,
  QueuedLlmRequest,
  ReminderDraft,
  StoreProfile,
  SupportedLang,
  TransactionType,
} from '../types/domain';
import { BolKhataStorage, createEmptyState, type BolKhataState } from '../storage/db';

/**
 * Pure deterministic SHA-256 implementation (works synchronously in Browser, Node, and jsdom
 * without async crypto.subtle edge cases, ensuring identical hashes everywhere).
 */
export function sha256Hex(message: string): string {
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);

  const bytes = new TextEncoder().encode(message);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const W = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      W[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((v) => v.toString(16).padStart(8, '0'))
    .join('');
}

export function computeEntryHash(entry: Omit<LedgerEntry, 'hash'>): string {
  const payload = [
    entry.index,
    entry.timestamp,
    entry.customerId,
    entry.type,
    entry.amount.toFixed(2),
    entry.paymentType,
    entry.prevHash,
  ].join('|');
  return sha256Hex(payload);
}

export interface ChainVerificationResult {
  valid: boolean;
  totalEntries: number;
  brokenAtIndex?: number;
  reason?: string;
}

export class LedgerEngine {
  private state: BolKhataState;
  private storage: BolKhataStorage;

  constructor(storage?: BolKhataStorage) {
    this.storage = storage ?? new BolKhataStorage();
    this.state = createEmptyState();
  }

  getStoreProfile(): StoreProfile | null {
    return this.state.storeProfile;
  }

  isStoreRegistered(): boolean {
    return this.state.storeProfile !== null;
  }

  registerStoreProfile(input: {
    shopName: string;
    ownerName: string;
    phone: string;
    cityOrArea?: string;
    detectedLanguage: SupportedLang;
    detectedDialect: string;
    sampleUtterance?: string;
  }): StoreProfile {
    const cleanPhone = input.phone.replace(/\D/g, '');
    const profile: StoreProfile = {
      id: `store_${Date.now()}`,
      shopName: input.shopName.trim(),
      ownerName: input.ownerName.trim(),
      phone: cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone,
      cityOrArea: input.cityOrArea?.trim() || undefined,
      detectedLanguage: input.detectedLanguage,
      detectedDialect: input.detectedDialect,
      sampleUtterance: input.sampleUtterance?.trim() || undefined,
      registeredAt: new Date().toISOString(),
    };
    this.state.storeProfile = profile;
    void this.persist();
    return profile;
  }

  async init(): Promise<void> {
    const existing = await this.storage.load();
    if (existing) {
      this.state = existing;
      return;
    }
    this.state = createEmptyState();
    await this.persist();
  }

  async resetAll(): Promise<void> {
    await this.storage.clear();
    this.state = createEmptyState();
    await this.persist();
  }

  async persist(): Promise<void> {
    await this.storage.save(this.state);
  }

  getCustomers(): Customer[] {
    return this.state.customers;
  }

  getCustomerById(customerId: string): Customer | undefined {
    return this.state.customers.find((c) => c.id === customerId);
  }

  getCustomerByPinOrQr(pinOrToken: string): Customer | undefined {
    const clean = pinOrToken.trim().toUpperCase();
    return this.state.customers.find(
      (c) => c.pin === clean || c.qrToken.toUpperCase() === clean,
    );
  }

  addCustomer(input: {
    id?: string;
    name: string;
    phone?: string;
    fatherOrSpouseName?: string;
    addressOrLandmark?: string;
    identifierTag?: string;
    preferredLang?: SupportedLang;
    optInReminders?: boolean;
    pin?: string;
  }): Customer {
    const cleanPhone = (input.phone ?? '').replace(/\D/g, '');
    const id = input.id ?? `cust_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const pin = input.pin ?? String(Math.floor(1000 + Math.random() * 9000));
    const customer: Customer = {
      id,
      name: input.name.trim(),
      phone: cleanPhone,
      fatherOrSpouseName: input.fatherOrSpouseName?.trim() || undefined,
      addressOrLandmark: input.addressOrLandmark?.trim() || undefined,
      identifierTag: input.identifierTag?.trim() || undefined,
      preferredLang: input.preferredLang ?? 'hi-IN',
      optInReminders: input.optInReminders ?? true,
      pin,
      qrToken: `BOLKHATA-${input.name.trim().toUpperCase().replace(/\s+/g, '')}-${pin}`,
      promisedPayDate: null,
      lastPromiseText: null,
      createdAt: new Date().toISOString(),
    };
    this.state.customers.push(customer);
    void this.storage.upsertUserProfile(customer);
    void this.persist();
    return customer;
  }

  addProduct(input: {
    id?: string;
    name: string;
    aliases?: string[];
    unit: string;
    pricePerUnit: number;
    stockQty: number;
    lowStockThreshold?: number;
  }): Product {
    const product: Product = {
      id: input.id ?? `prod_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: input.name.trim(),
      aliases: input.aliases ?? [],
      unit: input.unit.trim() || 'kilo',
      pricePerUnit: Math.max(0, Number(input.pricePerUnit)),
      stockQty: Math.max(0, Number(input.stockQty)),
      lowStockThreshold: Math.max(0, Number(input.lowStockThreshold ?? 3)),
    };
    this.state.products.push(product);
    void this.persist();
    return product;
  }

  getStorage(): BolKhataStorage {
    return this.storage;
  }

  updateCustomerPromise(customerId: string, promisedPayDate: string | null, rawText: string): Customer | null {
    const customer = this.getCustomerById(customerId);
    if (!customer) return null;
    customer.promisedPayDate = promisedPayDate;
    customer.lastPromiseText = rawText;

    // Pause any pending reminders for this customer
    if (promisedPayDate) {
      for (const rem of this.state.reminders) {
        if (rem.customerId === customerId && rem.status === 'PENDING_APPROVAL') {
          rem.status = 'PAUSED_PROMISE';
        }
      }
    }
    void this.persist();
    return customer;
  }

  toggleCustomerReminderOptIn(customerId: string, optIn: boolean): Customer | null {
    const customer = this.getCustomerById(customerId);
    if (!customer) return null;
    customer.optInReminders = optIn;
    if (!optIn) {
      for (const rem of this.state.reminders) {
        if (rem.customerId === customerId && rem.status === 'PENDING_APPROVAL') {
          rem.status = 'DISMISSED';
        }
      }
    }
    void this.persist();
    return customer;
  }

  getProducts(): Product[] {
    return this.state.products;
  }

  getProductById(productId: string): Product | undefined {
    return this.state.products.find((p) => p.id === productId);
  }

  getEntries(): LedgerEntry[] {
    return this.state.entries;
  }

  getEntriesForCustomer(customerId: string): LedgerEntry[] {
    return this.state.entries.filter((e) => e.customerId === customerId);
  }

  getReminders(): ReminderDraft[] {
    return this.state.reminders;
  }

  setReminders(reminders: ReminderDraft[]): void {
    this.state.reminders = reminders;
    void this.persist();
  }

  addReminderDraft(draft: ReminderDraft): void {
    const exists = this.state.reminders.some(
      (r) => r.customerId === draft.customerId && r.status === 'PENDING_APPROVAL',
    );
    if (!exists) {
      this.state.reminders.unshift(draft);
      void this.persist();
    }
  }

  getLlmQueue(): QueuedLlmRequest[] {
    return this.state.llmQueue;
  }

  enqueueOfflineLlmRequest(transcript: string): QueuedLlmRequest {
    const req: QueuedLlmRequest = {
      id: `llmq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      transcript,
      createdAt: new Date().toISOString(),
      status: 'QUEUED',
    };
    this.state.llmQueue.push(req);
    void this.persist();
    return req;
  }

  private appendEntryInternal(params: {
    customerId: string;
    type: TransactionType;
    items: LedgerItem[];
    amount: number;
    paymentType: PaymentType;
    rawTranscript: string;
    timestamp?: string;
    deductStock?: boolean;
  }): LedgerEntry {
    const customer = this.getCustomerById(params.customerId);
    if (!customer) {
      throw new Error(`Customer not found: ${params.customerId}`);
    }

    const prevEntry = this.state.entries[this.state.entries.length - 1];
    const index = prevEntry ? prevEntry.index + 1 : 0;
    const prevHash = prevEntry ? prevEntry.hash : 'GENESIS';
    const timestamp = params.timestamp ?? new Date().toISOString();

    const base: Omit<LedgerEntry, 'hash'> = {
      id: `tx_${index}_${Date.now()}`,
      index,
      timestamp,
      customerId: customer.id,
      customerName: customer.name,
      type: params.type,
      items: params.items,
      amount: Math.max(0, Number(params.amount)),
      paymentType: params.paymentType,
      rawTranscript: params.rawTranscript,
      prevHash,
    };

    const hash = computeEntryHash(base);
    const entry: LedgerEntry = { ...base, hash };
    this.state.entries.push(entry);

    if (params.deductStock !== false && params.type === 'UDHAR') {
      for (const item of params.items) {
        if (item.productId) {
          const product = this.getProductById(item.productId);
          if (product) {
            product.stockQty = Math.max(0, Number((product.stockQty - item.quantity).toFixed(2)));
          }
        }
      }
    }

    return entry;
  }

  recordTransaction(params: {
    customerId: string;
    type: TransactionType;
    items?: LedgerItem[];
    amount: number;
    paymentType?: PaymentType;
    rawTranscript: string;
    timestamp?: string;
  }): LedgerEntry {
    const entry = this.appendEntryInternal({
      customerId: params.customerId,
      type: params.type,
      items: params.items ?? [],
      amount: params.amount,
      paymentType: params.paymentType ?? (params.type === 'UDHAR' ? 'UDHAR' : 'CASH'),
      rawTranscript: params.rawTranscript,
      timestamp: params.timestamp,
      deductStock: true,
    });
    void this.persist();
    return entry;
  }

  getCustomerBalance(customerId: string): number {
    let balance = 0;
    for (const entry of this.state.entries) {
      if (entry.customerId !== customerId) continue;
      if (entry.type === 'UDHAR') {
        balance += entry.amount;
      } else {
        balance -= entry.amount;
      }
    }
    return Math.round(balance * 100) / 100;
  }

  getTodayUdharTotal(now: Date = new Date()): number {
    return this.getTodaySummary(now).todayUdhar;
  }

  getTodaySummary(now: Date = new Date()): {
    todayUdhar: number;
    todayJama: number;
    todayNet: number;
    todayCount: number;
  } {
    const y = now.getFullYear();
    const m = now.getMonth();
    const d = now.getDate();

    let todayUdhar = 0;
    let todayJama = 0;
    let todayCount = 0;
    for (const entry of this.state.entries) {
      const dt = new Date(entry.timestamp);
      if (dt.getFullYear() === y && dt.getMonth() === m && dt.getDate() === d) {
        todayCount += 1;
        if (entry.type === 'UDHAR') todayUdhar += entry.amount;
        else todayJama += entry.amount;
      }
    }
    const u = Math.round(todayUdhar * 100) / 100;
    const j = Math.round(todayJama * 100) / 100;
    return {
      todayUdhar: u,
      todayJama: j,
      todayNet: Math.round((u - j) * 100) / 100,
      todayCount,
    };
  }

  getPeriodSummary(
    start: Date,
    end: Date,
  ): {
    udharTotal: number;
    jamaTotal: number;
    net: number;
    entryCount: number;
    entries: LedgerEntry[];
  } {
    const startMs = start.getTime();
    const endMs = end.getTime();
    let udharTotal = 0;
    let jamaTotal = 0;
    const matched: LedgerEntry[] = [];

    for (const entry of this.state.entries) {
      const t = new Date(entry.timestamp).getTime();
      if (t >= startMs && t <= endMs) {
        matched.push(entry);
        if (entry.type === 'UDHAR') udharTotal += entry.amount;
        else jamaTotal += entry.amount;
      }
    }

    const u = Math.round(udharTotal * 100) / 100;
    const j = Math.round(jamaTotal * 100) / 100;
    return {
      udharTotal: u,
      jamaTotal: j,
      net: Math.round((u - j) * 100) / 100,
      entryCount: matched.length,
      entries: matched,
    };
  }

  getOverallSummary(): {
    totalUdharAllTime: number;
    totalJamaAllTime: number;
    overallReceivable: number;
    overallWeOwe: number;
    overallNet: number;
  } {
    let totalUdharAllTime = 0;
    let totalJamaAllTime = 0;
    for (const entry of this.state.entries) {
      if (entry.type === 'UDHAR') totalUdharAllTime += entry.amount;
      else totalJamaAllTime += entry.amount;
    }

    let overallReceivable = 0;
    let overallWeOwe = 0;
    for (const c of this.state.customers) {
      const bal = this.getCustomerBalance(c.id);
      if (bal > 0) overallReceivable += bal;
      else if (bal < 0) overallWeOwe += Math.abs(bal);
    }

    return {
      totalUdharAllTime: Math.round(totalUdharAllTime * 100) / 100,
      totalJamaAllTime: Math.round(totalJamaAllTime * 100) / 100,
      overallReceivable: Math.round(overallReceivable * 100) / 100,
      overallWeOwe: Math.round(overallWeOwe * 100) / 100,
      overallNet: Math.round((overallReceivable - overallWeOwe) * 100) / 100,
    };
  }

  getPendingReceivableCustomers(now: Date = new Date()): Array<{
    customer: Customer;
    balance: number;
    daysOverdue: number;
  }> {
    return this.state.customers
      .map((customer) => ({
        customer,
        balance: this.getCustomerBalance(customer.id),
        daysOverdue: this.getOldestUnpaidUdharDays(customer.id, now),
      }))
      .filter((item) => item.balance > 0)
      .sort((a, b) => b.balance - a.balance);
  }

  getLastPayment(customerId: string): LedgerEntry | null {
    for (let i = this.state.entries.length - 1; i >= 0; i--) {
      const entry = this.state.entries[i];
      if (entry.customerId === customerId && entry.type === 'JAMA') {
        return entry;
      }
    }
    return null;
  }

  /**
   * Computes how many days old the oldest unpaid udhar balance is for a customer (FIFO allocation).
   */
  getOldestUnpaidUdharDays(customerId: string, now: Date = new Date()): number {
    const entries = this.getEntriesForCustomer(customerId);
    let totalJama = 0;
    const udharEntries: LedgerEntry[] = [];

    for (const e of entries) {
      if (e.type === 'JAMA') totalJama += e.amount;
      else udharEntries.push(e);
    }

    let remainingCreditCovered = totalJama;
    for (const udhar of udharEntries) {
      if (remainingCreditCovered >= udhar.amount) {
        remainingCreditCovered -= udhar.amount;
      } else {
        const diffMs = now.getTime() - new Date(udhar.timestamp).getTime();
        return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
      }
    }
    return 0;
  }

  /**
   * Verifies that the entire SHA-256 hash chain is intact and untampered.
   */
  verifyChainIntegrity(): ChainVerificationResult {
    for (let i = 0; i < this.state.entries.length; i++) {
      const entry = this.state.entries[i];
      const expectedPrev = i === 0 ? 'GENESIS' : this.state.entries[i - 1].hash;
      if (entry.prevHash !== expectedPrev) {
        return {
          valid: false,
          totalEntries: this.state.entries.length,
          brokenAtIndex: i,
          reason: `prevHash mismatch at index ${i}`,
        };
      }
      const { hash, ...rest } = entry;
      const expectedHash = computeEntryHash(rest);
      if (hash !== expectedHash) {
        return {
          valid: false,
          totalEntries: this.state.entries.length,
          brokenAtIndex: i,
          reason: `SHA-256 hash mismatch at index ${i} (entry tampered)`,
        };
      }
    }
    return { valid: true, totalEntries: this.state.entries.length };
  }
}
