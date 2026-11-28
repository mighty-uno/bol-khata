import type { Customer, LedgerEntry, ParsedIntent, SupportedLang } from '../types/domain';
import type { LedgerEngine } from './ledgerEngine';

export interface QueryCardResponse {
  kind: 'CUSTOMER_BALANCE' | 'TODAY_UDHAR' | 'LAST_PAYMENT' | 'CUSTOMER_SELF_VIEW' | 'ERROR';
  title: string;
  primaryValue: string;
  subtitle: string;
  spokenMessage: string;
  customer?: Customer;
  entries?: LedgerEntry[];
  chainVerified: boolean;
}

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

function formatDateReadable(iso: string): string {
  const dt = new Date(iso);
  return dt.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function executeVoiceQuery(
  parsed: ParsedIntent,
  ledger: LedgerEngine,
  options?: {
    lang?: SupportedLang;
    activeCustomerViewId?: string | null;
    now?: Date;
  },
): QueryCardResponse {
  const now = options?.now ?? new Date();
  const lang = options?.lang ?? 'hi-IN';
  const integrity = ledger.verifyChainIntegrity();

  if (parsed.intent === 'TODAY_UDHAR_INQUIRY') {
    const total = ledger.getTodayUdharTotal(now);
    const spoken =
      lang === 'en-IN'
        ? `Today's total credit (udhar) is ${total} rupees.`
        : `Aaj kul ${total.toLocaleString('en-IN')} rupaye ka udhar hua hai.`;

    return {
      kind: 'TODAY_UDHAR',
      title: 'Aaj ka Kul Udhar',
      primaryValue: formatInr(total),
      subtitle: `Date: ${formatDateReadable(now.toISOString())}`,
      spokenMessage: spoken,
      chainVerified: integrity.valid,
    };
  }

  if (parsed.intent === 'CUSTOMER_SELF_INQUIRY') {
    const customer = options?.activeCustomerViewId
      ? ledger.getCustomerById(options.activeCustomerViewId)
      : undefined;

    if (!customer) {
      return {
        kind: 'ERROR',
        title: 'Customer View Locked',
        primaryValue: 'PIN / QR Required',
        subtitle: 'Pehle Customer View mein apna PIN ya QR verify karein.',
        spokenMessage: 'Pehle apna PIN ya QR code verify karein.',
        chainVerified: integrity.valid,
      };
    }

    const balance = ledger.getCustomerBalance(customer.id);
    const entries = ledger.getEntriesForCustomer(customer.id);
    const spoken =
      customer.preferredLang === 'en-IN'
        ? `Hello ${customer.name}, your verified pending balance is ${balance} rupees.`
        : `Namaste ${customer.name}, aapka kul ${balance.toLocaleString('en-IN')} rupaye baaki hai. Khata hash-verified hai.`;

    return {
      kind: 'CUSTOMER_SELF_VIEW',
      title: `${customer.name} — Verified Hisaab`,
      primaryValue: formatInr(balance),
      subtitle: `${entries.length} entries • ${integrity.valid ? 'Tamper-Proof Verified' : 'Chain Warning'}`,
      spokenMessage: spoken,
      customer,
      entries,
      chainVerified: integrity.valid,
    };
  }

  const matchedCustomer = parsed.customerMatch?.bestMatch?.entity;
  if (!matchedCustomer) {
    return {
      kind: 'ERROR',
      title: 'Customer Nahi Mila',
      primaryValue: '?',
      subtitle: 'Kripya customer ka naam saaf bolein.',
      spokenMessage: 'Customer ka naam khate mein nahi mila. Kripya dubara bolein.',
      chainVerified: integrity.valid,
    };
  }

  if (parsed.intent === 'BALANCE_INQUIRY') {
    const balance = ledger.getCustomerBalance(matchedCustomer.id);
    const days = ledger.getOldestUnpaidUdharDays(matchedCustomer.id, now);
    const spoken =
      lang === 'en-IN'
        ? `${matchedCustomer.name} has a pending balance of ${balance} rupees.`
        : balance > 0
          ? `${matchedCustomer.name} ka kul ${balance.toLocaleString('en-IN')} rupaye baaki hai.`
          : `${matchedCustomer.name} ka koi udhar baaki nahi hai.`;

    return {
      kind: 'CUSTOMER_BALANCE',
      title: `${matchedCustomer.name} ka Baaki Hisaab`,
      primaryValue: formatInr(balance),
      subtitle:
        balance > 0
          ? `Oldest unpaid: ${days} din • ${matchedCustomer.promisedPayDate ? `Promise: ${matchedCustomer.promisedPayDate}` : 'No active promise'}`
          : 'Hisaab barabar hai',
      spokenMessage: spoken,
      customer: matchedCustomer,
      entries: ledger.getEntriesForCustomer(matchedCustomer.id),
      chainVerified: integrity.valid,
    };
  }

  if (parsed.intent === 'LAST_PAYMENT_INQUIRY') {
    const lastPay = ledger.getLastPayment(matchedCustomer.id);
    if (!lastPay) {
      return {
        kind: 'LAST_PAYMENT',
        title: `${matchedCustomer.name} — Pichla Jama`,
        primaryValue: 'No Payment Yet',
        subtitle: `${matchedCustomer.name} ne abhi tak koi jama entry nahi karayi hai.`,
        spokenMessage: `${matchedCustomer.name} ne abhi tak koi paise jama nahi kiye hain.`,
        customer: matchedCustomer,
        chainVerified: integrity.valid,
      };
    }

    const readableDate = formatDateReadable(lastPay.timestamp);
    const spoken =
      lang === 'en-IN'
        ? `${matchedCustomer.name} last paid ${lastPay.amount} rupees on ${readableDate}.`
        : `${matchedCustomer.name} ne pichli baar ${readableDate} ko ${lastPay.amount.toLocaleString('en-IN')} rupaye jama kiye the.`;

    return {
      kind: 'LAST_PAYMENT',
      title: `${matchedCustomer.name} — Pichla Jama`,
      primaryValue: formatInr(lastPay.amount),
      subtitle: `Paid on ${readableDate} (${lastPay.paymentType})`,
      spokenMessage: spoken,
      customer: matchedCustomer,
      entries: [lastPay],
      chainVerified: integrity.valid,
    };
  }

  return {
    kind: 'ERROR',
    title: 'Query Samajh Nahi Aayi',
    primaryValue: '—',
    subtitle: 'Udaharan: "Sajal ka kitna baaki hai?" ya "Aaj kitna udhar hua?"',
    spokenMessage: 'Kripya sawaal dubara bolein.',
    chainVerified: integrity.valid,
  };
}
