import type { Customer, LedgerEntry, ParsedIntent, SupportedLang } from '../types/domain';
import type { LedgerEngine } from './ledgerEngine';

export interface PendingCustomerRow {
  customer: Customer;
  balance: number;
  daysOverdue: number;
}

export interface TodayAndOverallSummary {
  todayUdhar: number;
  todayJama: number;
  todayNet: number;
  overallReceivable: number;
  overallWeOwe: number;
  overallNet: number;
}

export interface QueryCardResponse {
  kind:
    | 'CUSTOMER_BALANCE'
    | 'TODAY_UDHAR'
    | 'TODAY_SUMMARY'
    | 'PERIOD_SUMMARY'
    | 'PENDING_USERS'
    | 'LAST_PAYMENT'
    | 'CUSTOMER_SELF_VIEW'
    | 'ERROR';
  title: string;
  primaryValue: string;
  subtitle: string;
  spokenMessage: string;
  customer?: Customer;
  entries?: LedgerEntry[];
  summaryStats?: TodayAndOverallSummary;
  periodLabel?: string;
  pendingCustomers?: PendingCustomerRow[];
  chainVerified: boolean;
}

const MONTH_NAMES: Record<string, number> = {
  january: 0,
  jan: 0,
  february: 1,
  feb: 1,
  march: 2,
  mar: 2,
  april: 3,
  apr: 3,
  may: 4,
  june: 5,
  jun: 5,
  july: 6,
  jul: 6,
  august: 7,
  aug: 7,
  september: 8,
  sept: 8,
  sep: 8,
  october: 9,
  oct: 9,
  november: 10,
  nov: 10,
  december: 11,
  dec: 11,
};

const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function startOfDay(y: number, m: number, d: number): Date {
  return new Date(y, m, d, 0, 0, 0, 0);
}

function endOfDay(y: number, m: number, d: number): Date {
  return new Date(y, m, d, 23, 59, 59, 999);
}

/**
 * Parses natural date periods from Hindi/Hinglish/English voice queries:
 * - "last month" / "pichle mahine", "this month" / "is mahine"
 * - "last year" / "pichle saal", "this year" / "is saal"
 * - "yesterday", "last week" / "pichle hafte"
 * - Specific dates: "2026-11-15", "15/11/2026", "15 November", "Nov 15 2026"
 * - Specific month/year: "October", "Oct 2025", "2025"
 */
export function parseDateRangeFromTranscript(
  transcript: string,
  now: Date = new Date(),
): { label: string; start: Date; end: Date } | null {
  const lower = transcript.toLowerCase();
  const curY = now.getFullYear();
  const curM = now.getMonth();
  const curD = now.getDate();

  // 1. ISO date YYYY-MM-DD
  const isoMatch = lower.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]) - 1;
    const d = Number(isoMatch[3]);
    return {
      label: `${d} ${MONTH_LABELS[m] ?? ''} ${y}`.trim(),
      start: startOfDay(y, m, d),
      end: endOfDay(y, m, d),
    };
  }

  // 2. DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = lower.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]) - 1;
    const y = Number(dmyMatch[3]);
    return {
      label: `${d} ${MONTH_LABELS[m] ?? ''} ${y}`.trim(),
      start: startOfDay(y, m, d),
      end: endOfDay(y, m, d),
    };
  }

  // 3. "15 November [2026]" or "November 15 [2026]"
  const monthPattern = Object.keys(MONTH_NAMES).join('|');
  const dayMonthRx = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${monthPattern})(?:\\s+(20\\d{2}))?\\b`, 'i');
  const dm = lower.match(dayMonthRx);
  if (dm) {
    const d = Number(dm[1]);
    const m = MONTH_NAMES[dm[2].toLowerCase()];
    const y = dm[3] ? Number(dm[3]) : curY;
    return {
      label: `${d} ${MONTH_LABELS[m]} ${y}`,
      start: startOfDay(y, m, d),
      end: endOfDay(y, m, d),
    };
  }

  const monthDayRx = new RegExp(`\\b(${monthPattern})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(20\\d{2}))?\\b`, 'i');
  const md = lower.match(monthDayRx);
  if (md) {
    const m = MONTH_NAMES[md[1].toLowerCase()];
    const d = Number(md[2]);
    const y = md[3] ? Number(md[3]) : curY;
    return {
      label: `${d} ${MONTH_LABELS[m]} ${y}`,
      start: startOfDay(y, m, d),
      end: endOfDay(y, m, d),
    };
  }

  // 4. Relative periods
  if (/\b(last\s+month|pichle\s+mahine)\b/i.test(lower)) {
    const start = new Date(curY, curM - 1, 1, 0, 0, 0, 0);
    const end = new Date(curY, curM, 0, 23, 59, 59, 999);
    return {
      label: `Last Month (${MONTH_LABELS[start.getMonth()]} ${start.getFullYear()})`,
      start,
      end,
    };
  }

  if (/\b(this\s+month|is\s+mahine|current\s+month)\b/i.test(lower)) {
    const start = new Date(curY, curM, 1, 0, 0, 0, 0);
    const end = endOfDay(curY, curM, curD);
    return {
      label: `This Month (${MONTH_LABELS[curM]} ${curY})`,
      start,
      end,
    };
  }

  if (/\b(last\s+year|pichle\s+saal)\b/i.test(lower)) {
    const y = curY - 1;
    return {
      label: `Last Year (${y})`,
      start: startOfDay(y, 0, 1),
      end: endOfDay(y, 11, 31),
    };
  }

  if (/\b(this\s+year|is\s+saal|current\s+year)\b/i.test(lower)) {
    return {
      label: `This Year (${curY})`,
      start: startOfDay(curY, 0, 1),
      end: endOfDay(curY, curM, curD),
    };
  }

  if (/\b(last\s+week|pichle\s+hafte)\b/i.test(lower)) {
    const start = new Date(curY, curM, curD - 7, 0, 0, 0, 0);
    const end = endOfDay(curY, curM, curD);
    return {
      label: 'Last 7 Days',
      start,
      end,
    };
  }

  if (/\byesterday\b/i.test(lower)) {
    const yest = new Date(curY, curM, curD - 1);
    return {
      label: `Yesterday (${yest.getDate()} ${MONTH_LABELS[yest.getMonth()]})`,
      start: startOfDay(yest.getFullYear(), yest.getMonth(), yest.getDate()),
      end: endOfDay(yest.getFullYear(), yest.getMonth(), yest.getDate()),
    };
  }

  // 5. Named Month (+ optional year): e.g. "October" or "October 2025"
  const onlyMonthRx = new RegExp(`\\b(${monthPattern})(?:\\s+(20\\d{2}))?\\b`, 'i');
  const om = lower.match(onlyMonthRx);
  if (om) {
    const m = MONTH_NAMES[om[1].toLowerCase()];
    const y = om[2] ? Number(om[2]) : curY;
    const start = new Date(y, m, 1, 0, 0, 0, 0);
    const end = new Date(y, m + 1, 0, 23, 59, 59, 999);
    return {
      label: `${MONTH_LABELS[m]} ${y}`,
      start,
      end,
    };
  }

  // 6. Specific 4-digit year: e.g. "2025"
  const yearMatch = lower.match(/\b(20\d{2})\b/);
  if (yearMatch) {
    const y = Number(yearMatch[1]);
    return {
      label: `Year ${y}`,
      start: startOfDay(y, 0, 1),
      end: endOfDay(y, 11, 31),
    };
  }

  return null;
}

function buildPeriodSummarySpeech(
  periodLabel: string,
  udharTotal: number,
  jamaTotal: number,
  entryCount: number,
  lang: SupportedLang,
  dialect?: string,
): string {
  const u = udharTotal.toLocaleString('en-IN');
  const j = jamaTotal.toLocaleString('en-IN');
  switch (resolveDialectBucket(lang, dialect)) {
    case 'bhojpuri':
      return `${periodLabel} mein kul ${entryCount} entry bhail ba: ${u} rupaye udhar bikri aur ${j} rupaye jama aail ba.`;
    case 'marathi':
      return `${periodLabel} madhye ekun ${entryCount} entry zalya aahet: ${u} rupaye udhari vikri ani ${j} rupaye jama zale aahet.`;
    case 'tamil':
      return `${periodLabel} kaalathil mottham ${entryCount} pathivugal: ${u} rubai kadan virpanai matrum ${j} rubai varavu.`;
    case 'bengali':
      return `${periodLabel} somoye mot ${entryCount} ti entry hoyeche: ${u} taka baki bikri ebong ${j} taka joma esheche.`;
    case 'english':
      return `For ${periodLabel}, there were ${entryCount} transaction(s): ${u} rupees in credit sales and ${j} rupees received.`;
    case 'hinglish':
    default:
      return `${periodLabel} mein kul ${entryCount} entries hui hain: ${u} rupaye ka udhar sale aur ${j} rupaye jama aaye hain.`;
  }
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

function resolveDialectBucket(
  lang: SupportedLang,
  dialect?: string,
): 'bhojpuri' | 'marathi' | 'tamil' | 'bengali' | 'english' | 'hinglish' {
  const d = (dialect ?? '').toLowerCase();
  if (d.includes('bhojpuri') || d.includes('purvanchal')) return 'bhojpuri';
  if (d.includes('marathi') || d.includes('bambaiya') || lang === 'mr-IN') return 'marathi';
  if (d.includes('tanglish') || d.includes('tamil') || lang === 'ta-IN') return 'tamil';
  if (d.includes('banglish') || d.includes('bengali') || lang === 'bn-IN') return 'bengali';
  if (lang === 'en-IN') return 'english';
  return 'hinglish';
}

function buildNegativeBalanceSpeech(
  name: string,
  owedAmount: number,
  lang: SupportedLang,
  dialect?: string,
): string {
  const amt = owedAmount.toLocaleString('en-IN');
  switch (resolveDialectBucket(lang, dialect)) {
    case 'bhojpuri':
      return `${name} se kuno paisa lewe ke baaki naikhe, balki hamra unka ${amt} rupaye wapas dewe ke ba kahe ki u zyada paisa jama kail ba.`;
    case 'marathi':
      return `${name} kadun kahi paise ghyayche baki nahit, ulta aaplyala tyanna ${amt} rupaye parat dyayche aahet karan tyanni jasta paise jama kele aahet.`;
    case 'tamil':
      return `${name} kitta irunthu vaanga vendiya baakki illai, aanaal avargal adhigam panam koduthathaal naam avargalukku ${amt} rubai thiruppi kodukka vendum.`;
    case 'bengali':
      return `${name} er kach theke kono taka pawna nei, borong amader take ${amt} taka ferot dite hobe karon tini beshi taka joma korechen.`;
    case 'english':
      return `There is no pending amount to be received from ${name}. Instead, we owe ${name} ${amt} rupees because they have credited extra money.`;
    case 'hinglish':
    default:
      return `${name} se koi paise lene baaki nahi hain, balki humein unhe ${amt} rupaye wapas dene hain kyunki unhone zyada paise jama kiye hain.`;
  }
}

function buildTodaySummarySpeech(
  stats: TodayAndOverallSummary,
  lang: SupportedLang,
  dialect?: string,
): string {
  const tu = stats.todayUdhar.toLocaleString('en-IN');
  const tj = stats.todayJama.toLocaleString('en-IN');
  const rec = stats.overallReceivable.toLocaleString('en-IN');
  const owe = stats.overallWeOwe.toLocaleString('en-IN');

  switch (resolveDialectBucket(lang, dialect)) {
    case 'bhojpuri':
      return `Aaj kul ${tu} rupaye ke udhar bikri bhail ba aur ${tj} rupaye jama aail ba. Kul milake bazaar se ${rec} rupaye lewe ke ba${stats.overallWeOwe > 0 ? ` aur ${owe} rupaye wapas dewe ke ba` : ''}.`;
    case 'marathi':
      return `Aaj ekun ${tu} rupayanchi udhari vikri zali aahe ani ${tj} rupaye jama zale aahet. Ekun ${rec} rupaye yene baki aahe${stats.overallWeOwe > 0 ? ` ani ${owe} rupaye parat dene aahe` : ''}.`;
    case 'tamil':
      return `Indru mottham ${tu} rubai kadan virpanai matrum ${tj} rubai varavu vanthullathu. Mottham ${rec} rubai vara vendiyullathu${stats.overallWeOwe > 0 ? `, ${owe} rubai thiruppi kodukka vendum` : ''}.`;
    case 'bengali':
      return `Aaj mot ${tu} takar baki bikri hoyeche ebong ${tj} taka joma esheche. Mot ${rec} taka pawna ache${stats.overallWeOwe > 0 ? ` ar ${owe} taka ferot dite hobe` : ''}.`;
    case 'english':
      return `Today's credit sales are ${tu} rupees and payments received are ${tj} rupees. Overall pending amount to receive is ${rec} rupees${stats.overallWeOwe > 0 ? `, and we owe ${owe} rupees in customer advances` : ''}.`;
    case 'hinglish':
    default:
      return `Aaj kul ${tu} rupaye ka udhar sale hua hai aur ${tj} rupaye jama aaye hain. Overall kul ${rec} rupaye lene baaki hain${stats.overallWeOwe > 0 ? ` aur ${owe} rupaye advance wapas dene hain` : ''}.`;
  }
}

function buildPendingListSpeech(
  pending: PendingCustomerRow[],
  lang: SupportedLang,
  dialect?: string,
): string {
  const bucket = resolveDialectBucket(lang, dialect);
  if (pending.length === 0) {
    switch (bucket) {
      case 'bhojpuri':
        return 'Abhi kuno grahak par paisa baaki naikhe.';
      case 'marathi':
        return 'Sadhya konachahi paisa yene baki nahi.';
      case 'tamil':
        return 'Ippothu yaaridamum baakki panam illai.';
      case 'bengali':
        return 'Ekhon karor kache kono taka baki nei.';
      case 'english':
        return 'There are currently no customers with pending money to be received.';
      default:
        return 'Abhi kisi bhi customer ka paisa baaki nahi hai.';
    }
  }

  const totalPending = pending.reduce((s, p) => s + p.balance, 0).toLocaleString('en-IN');
  const topNames = pending
    .slice(0, 5)
    .map((p) => `${p.customer.name} ${p.balance.toLocaleString('en-IN')} rupaye`)
    .join(', ');

  switch (bucket) {
    case 'bhojpuri':
      return `Kul ${pending.length} grahak par ${totalPending} rupaye baaki ba: ${topNames}.`;
    case 'marathi':
      return `Ekun ${pending.length} grahakankadun ${totalPending} rupaye yene baki aahe: ${topNames}.`;
    case 'tamil':
      return `Mottham ${pending.length} peridam ${totalPending} rubai baakki ullathu: ${topNames}.`;
    case 'bengali':
      return `Mot ${pending.length} joner kache ${totalPending} taka baki ache: ${topNames}.`;
    case 'english':
      return `${pending.length} customer(s) have a total of ${totalPending} rupees pending: ${pending
        .slice(0, 5)
        .map((p) => `${p.customer.name} ${p.balance.toLocaleString('en-IN')} rupees`)
        .join(', ')}.`;
    case 'hinglish':
    default:
      return `Kul ${pending.length} logon se ${totalPending} rupaye lene baaki hain: ${topNames}.`;
  }
}

export function executeVoiceQuery(
  parsed: ParsedIntent,
  ledger: LedgerEngine,
  options?: {
    lang?: SupportedLang;
    dialect?: string;
    activeCustomerViewId?: string | null;
    now?: Date;
  },
): QueryCardResponse {
  const now = options?.now ?? new Date();
  const lang = options?.lang ?? 'hi-IN';
  const dialect = options?.dialect ?? ledger.getStoreProfile()?.detectedDialect;
  const integrity = ledger.verifyChainIntegrity();

  // 0. Date-Range / Period Summary (Last Month, Last Year, Specific Date/Month/Year)
  if (parsed.intent === 'PERIOD_SUMMARY_INQUIRY') {
    const range = parseDateRangeFromTranscript(parsed.rawTranscript, now);
    if (!range) {
      return {
        kind: 'ERROR',
        title: 'Date / Period Samajh Nahi Aaya',
        primaryValue: '—',
        subtitle: 'Udaharan: "Last month ka hisaab", "2025 ka sale", ya "15 November ka report"',
        spokenMessage: 'Tarikh ya mahina samajh nahi aaya, kripya dubara bolein.',
        chainVerified: integrity.valid,
      };
    }

    const period = ledger.getPeriodSummary(range.start, range.end);
    const overall = ledger.getOverallSummary();
    const stats: TodayAndOverallSummary = {
      todayUdhar: period.udharTotal,
      todayJama: period.jamaTotal,
      todayNet: period.net,
      overallReceivable: overall.overallReceivable,
      overallWeOwe: overall.overallWeOwe,
      overallNet: overall.overallNet,
    };

    return {
      kind: 'PERIOD_SUMMARY',
      title: `${range.label} — Credit & Debit Summary`,
      primaryValue: `${formatInr(period.udharTotal)} Udhar • ${formatInr(period.jamaTotal)} Received`,
      subtitle: `${period.entryCount} transaction(s) in ${range.label}`,
      spokenMessage: buildPeriodSummarySpeech(
        range.label,
        period.udharTotal,
        period.jamaTotal,
        period.entryCount,
        lang,
        dialect,
      ),
      summaryStats: stats,
      periodLabel: range.label,
      entries: period.entries,
      chainVerified: integrity.valid,
    };
  }

  // 1. Today's Credit / Debit / Sale & Overall Summary
  if (parsed.intent === 'TODAY_SUMMARY_INQUIRY') {
    const today = ledger.getTodaySummary(now);
    const overall = ledger.getOverallSummary();
    const stats: TodayAndOverallSummary = {
      todayUdhar: today.todayUdhar,
      todayJama: today.todayJama,
      todayNet: today.todayNet,
      overallReceivable: overall.overallReceivable,
      overallWeOwe: overall.overallWeOwe,
      overallNet: overall.overallNet,
    };

    return {
      kind: 'TODAY_SUMMARY',
      title: 'Today & Overall Summary',
      primaryValue: `${formatInr(stats.todayUdhar)} Udhar • ${formatInr(stats.todayJama)} Received`,
      subtitle: `Overall Receivable: ${formatInr(stats.overallReceivable)}${
        stats.overallWeOwe > 0 ? ` • We Owe Advance: ${formatInr(stats.overallWeOwe)}` : ''
      }`,
      spokenMessage: buildTodaySummarySpeech(stats, lang, dialect),
      summaryStats: stats,
      chainVerified: integrity.valid,
    };
  }

  // 2. List of All Users with Pending Money to Be Received
  if (parsed.intent === 'PENDING_USERS_INQUIRY') {
    const pending = ledger.getPendingReceivableCustomers(now);
    const totalPending = pending.reduce((sum, p) => sum + p.balance, 0);

    return {
      kind: 'PENDING_USERS',
      title: `Pending Receivables (${pending.length} Customer${pending.length === 1 ? '' : 's'})`,
      primaryValue: formatInr(totalPending),
      subtitle:
        pending.length > 0
          ? 'Sorted by highest pending amount to be received'
          : 'All accounts are settled',
      spokenMessage: buildPendingListSpeech(pending, lang, dialect),
      pendingCustomers: pending,
      chainVerified: integrity.valid,
    };
  }

  // 3. Today's Udhar Only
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

  // 4. Customer Self View Inquiry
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
      balance < 0
        ? buildNegativeBalanceSpeech(customer.name, Math.abs(balance), customer.preferredLang, dialect)
        : customer.preferredLang === 'en-IN'
          ? `Hello ${customer.name}, your verified pending balance is ${balance} rupees.`
          : `Namaste ${customer.name}, aapka kul ${balance.toLocaleString('en-IN')} rupaye baaki hai.`;

    return {
      kind: 'CUSTOMER_SELF_VIEW',
      title: `${customer.name} — Verified Hisaab`,
      primaryValue: balance < 0 ? `Advance Credit: ${formatInr(Math.abs(balance))}` : formatInr(balance),
      subtitle: `${entries.length} entries`,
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

  // 5. Individual Customer Balance Inquiry (handles Positive, Zero, and Negative/Overpaid Advance!)
  if (parsed.intent === 'BALANCE_INQUIRY') {
    const balance = ledger.getCustomerBalance(matchedCustomer.id);
    const days = ledger.getOldestUnpaidUdharDays(matchedCustomer.id, now);

    let spoken: string;
    let primaryValue: string;
    let subtitle: string;

    if (balance < 0) {
      const owed = Math.abs(balance);
      spoken = buildNegativeBalanceSpeech(matchedCustomer.name, owed, lang, dialect);
      primaryValue = `We Owe ${formatInr(owed)}`;
      subtitle = `Advance / Overpaid by ${matchedCustomer.name} — no amount to be received`;
    } else if (balance > 0) {
      spoken =
        lang === 'en-IN'
          ? `${matchedCustomer.name} has a pending balance of ${balance} rupees to be received.`
          : `${matchedCustomer.name} ka kul ${balance.toLocaleString('en-IN')} rupaye baaki hai.`;
      primaryValue = formatInr(balance);
      subtitle = `Oldest unpaid: ${days} din • ${
        matchedCustomer.promisedPayDate
          ? `Promise: ${matchedCustomer.promisedPayDate}`
          : 'No active promise'
      }`;
    } else {
      spoken =
        lang === 'en-IN'
          ? `${matchedCustomer.name} has no pending balance. Account is settled.`
          : `${matchedCustomer.name} ka koi udhar baaki nahi hai, hisaab barabar hai.`;
      primaryValue = formatInr(0);
      subtitle = 'Hisaab barabar hai';
    }

    return {
      kind: 'CUSTOMER_BALANCE',
      title: `${matchedCustomer.name} ka Hisaab`,
      primaryValue,
      subtitle,
      spokenMessage: spoken,
      customer: matchedCustomer,
      entries: ledger.getEntriesForCustomer(matchedCustomer.id),
      chainVerified: integrity.valid,
    };
  }

  // 6. Last Payment Inquiry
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
    subtitle: 'Udaharan: "Sajal ka kitna baaki hai?" ya "Aaj ka udhar aur jama batao"',
    spokenMessage: 'Kripya sawaal dubara bolein.',
    chainVerified: integrity.valid,
  };
}
