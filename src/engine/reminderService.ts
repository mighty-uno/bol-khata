import type { Customer, ReminderDraft, SupportedLang } from '../types/domain';
import type { LedgerEngine } from './ledgerEngine';

export interface ReminderEligibilityResult {
  allowed: boolean;
  reason?: 'QUIET_HOURS' | 'OPTED_OUT' | 'PROMISE_ACTIVE' | 'ZERO_BALANCE' | 'NO_PHONE';
  detail?: string;
}

/**
 * Quiet hours are strictly 9:00 PM (21:00) to 9:00 AM (09:00) local time.
 */
export function isQuietHours(now: Date = new Date()): boolean {
  const hour = now.getHours();
  return hour >= 21 || hour < 9;
}

function toIsoDateOnly(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isPromiseActive(customer: Customer, now: Date = new Date()): boolean {
  if (!customer.promisedPayDate) return false;
  const todayStr = toIsoDateOnly(now);
  return customer.promisedPayDate >= todayStr;
}

export function checkReminderEligibility(
  customer: Customer,
  balance: number,
  now: Date = new Date(),
): ReminderEligibilityResult {
  if (balance <= 0) {
    return { allowed: false, reason: 'ZERO_BALANCE', detail: 'No unpaid balance.' };
  }
  if (!customer.phone || customer.phone.replace(/\D/g, '').length < 10) {
    return {
      allowed: false,
      reason: 'NO_PHONE',
      detail: `${customer.name} does not have a mobile number saved for WhatsApp/SMS reminders.`,
    };
  }
  if (!customer.optInReminders) {
    return {
      allowed: false,
      reason: 'OPTED_OUT',
      detail: `${customer.name} has opted out of reminders (optInReminders === false).`,
    };
  }
  if (isQuietHours(now)) {
    return {
      allowed: false,
      reason: 'QUIET_HOURS',
      detail: 'Quiet hours active (9:00 PM – 9:00 AM). Reminders are blocked.',
    };
  }
  if (isPromiseActive(customer, now)) {
    return {
      allowed: false,
      reason: 'PROMISE_ACTIVE',
      detail: `Paused until customer's promised pay date (${customer.promisedPayDate}).`,
    };
  }
  return { allowed: true };
}

/**
 * Drafts a polite, respectful reminder message in the customer's preferred language.
 */
export function buildPoliteReminderMessage(
  customer: Customer,
  amountDue: number,
  shopName = 'Apni Kirana Dukaan',
): string {
  const formattedAmt = `₹${amountDue.toLocaleString('en-IN')}`;
  const lang: SupportedLang = customer.preferredLang;

  switch (lang) {
    case 'en-IN':
      return `Namaste ${customer.name} ji, a gentle reminder from ${shopName}: your pending balance is ${formattedAmt}. Kindly clear it whenever convenient. Thank you!`;
    case 'mr-IN':
      return `नमस्कार ${customer.name} जी, ${shopName} कडून नम्र विनंती: आपली ${formattedAmt} बाकी आहे. सोयीनुसार जमा करावी. धन्यवाद!`;
    case 'ta-IN':
      return `வணக்கம் ${customer.name} அவர்களே, ${shopName} சார்பாக அன்பான நினைவூட்டல்: உங்கள் நிலுவைத் தொகை ${formattedAmt}. வசதிப்படும்போது செலுத்தவும். நன்றி!`;
    case 'bn-IN':
      return `নমস্কার ${customer.name} জি, ${shopName} থেকে বিনীত অনুরোধ: আপনার ${formattedAmt} বাকি আছে। সুবিধামতো পরিশোধ করবেন। ধন্যবাদ!`;
    case 'hi-IN':
    default:
      return `नमस्ते ${customer.name} जी, ${shopName} से विनम्र निवेदन है कि आपका ${formattedAmt} उधार बाकी है। कृपया सुविधा अनुसार जमा कर दें। धन्यवाद!`;
  }
}

/**
 * Generates a ReminderDraft placed into PENDING_APPROVAL state.
 * NEVER auto-sends; requires explicit shopkeeper approval.
 */
export function createReminderDraft(
  customer: Customer,
  amountDue: number,
  daysOverdue: number,
  now: Date = new Date(),
  shopName = 'Apni Kirana Dukaan',
): { draft: ReminderDraft | null; eligibility: ReminderEligibilityResult } {
  const eligibility = checkReminderEligibility(customer, amountDue, now);
  if (!eligibility.allowed) {
    return { draft: null, eligibility };
  }

  const messageText = buildPoliteReminderMessage(customer, amountDue, shopName);
  const encoded = encodeURIComponent(messageText);
  const cleanPhone = customer.phone.replace(/\D/g, '');

  const draft: ReminderDraft = {
    id: `rem_${customer.id}_${now.getTime()}`,
    customerId: customer.id,
    customerName: customer.name,
    phone: cleanPhone,
    preferredLang: customer.preferredLang,
    amountDue,
    daysOverdue,
    messageText,
    whatsappUrl: `https://wa.me/${cleanPhone}?text=${encoded}`,
    smsUrl: `sms:+${cleanPhone}?body=${encoded}`,
    status: 'PENDING_APPROVAL',
    createdAt: now.toISOString(),
  };

  return { draft, eligibility };
}

/**
 * Shopkeeper Gatekeeper approval action (one-tap or voice "Bhej do").
 */
export function approveReminderDraft(
  ledger: LedgerEngine,
  reminderId: string,
  now: Date = new Date(),
): ReminderDraft | null {
  const reminders = ledger.getReminders();
  const target = reminders.find((r) => r.id === reminderId);
  if (!target || target.status !== 'PENDING_APPROVAL') return null;

  target.status = 'APPROVED_SENT';
  target.sentAt = now.toISOString();
  ledger.setReminders([...reminders]);
  return target;
}

const WEEKDAY_MAP: Record<string, number> = {
  sunday: 0,
  ravivar: 0,
  itwar: 0,
  monday: 1,
  somvar: 1,
  tuesday: 2,
  mangalvar: 2,
  wednesday: 3,
  budhvar: 3,
  thursday: 4,
  guruvar: 4,
  friday: 5,
  shukravar: 5,
  saturday: 6,
  shanivar: 6,
};

export interface ParsedPromiseResult {
  rawText: string;
  promisedPayDate: string | null; // YYYY-MM-DD
  interpretation: string;
}

/**
 * Parses customer Hinglish/English promise-to-pay replies into concrete ISO dates:
 * - "Sunday ko dunga" -> upcoming Sunday
 * - "Kal dunga" -> tomorrow
 * - "Parso dunga" -> day after tomorrow
 * - "Agle mahine ki 5 tarikh ko" -> 5th of next month
 * - "15 tarikh ko dunga" -> 15th of current month (or next month if 15th has passed)
 * - "Agle hafte" -> +7 days
 */
export function parsePromiseDate(
  replyText: string,
  referenceNow: Date = new Date(),
): ParsedPromiseResult {
  const lower = replyText.toLowerCase().trim();
  const base = new Date(
    referenceNow.getFullYear(),
    referenceNow.getMonth(),
    referenceNow.getDate(),
  );

  // 1. "Agle mahine ki <N> tarikh" / "next month <N>"
  const nextMonthDateMatch = lower.match(
    /(?:agle\s+mahine|next\s+month)(?:\s+ki)?\s+(\d{1,2})\s*(?:tarikh|tareekh|taarikh|th|st|nd|rd)?/i,
  );
  if (nextMonthDateMatch) {
    const day = Math.min(28, Math.max(1, Number(nextMonthDateMatch[1])));
    const target = new Date(base.getFullYear(), base.getMonth() + 1, day);
    const iso = toIsoDateOnly(target);
    return {
      rawText: replyText,
      promisedPayDate: iso,
      interpretation: `Next month on day ${day} (${iso})`,
    };
  }

  // 2. "<N> tarikh ko"
  const thisOrNextMonthMatch = lower.match(/\b(\d{1,2})\s*(?:tarikh|tareekh|taarikh)\b/i);
  if (thisOrNextMonthMatch) {
    const day = Math.min(28, Math.max(1, Number(thisOrNextMonthMatch[1])));
    let target = new Date(base.getFullYear(), base.getMonth(), day);
    if (target <= base) {
      target = new Date(base.getFullYear(), base.getMonth() + 1, day);
    }
    const iso = toIsoDateOnly(target);
    return {
      rawText: replyText,
      promisedPayDate: iso,
      interpretation: `Upcoming ${day}th (${iso})`,
    };
  }

  // 3. Named weekday ("Sunday ko dunga", "Somvar ko", "next Friday")
  for (const [dayName, dayIdx] of Object.entries(WEEKDAY_MAP)) {
    const rx = new RegExp(`\\b${dayName}\\b`, 'i');
    if (rx.test(lower)) {
      const currentDay = base.getDay();
      let delta = (dayIdx - currentDay + 7) % 7;
      if (delta === 0) delta = 7; // Next week's occurrence if spoken on same weekday
      const target = new Date(base.getFullYear(), base.getMonth(), base.getDate() + delta);
      const iso = toIsoDateOnly(target);
      return {
        rawText: replyText,
        promisedPayDate: iso,
        interpretation: `Upcoming ${dayName} (${iso})`,
      };
    }
  }

  // 4. "Parso" (+2 days)
  if (/\bparso\b/i.test(lower)) {
    const target = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 2);
    const iso = toIsoDateOnly(target);
    return { rawText: replyText, promisedPayDate: iso, interpretation: `Day after tomorrow (${iso})` };
  }

  // 5. "Kal" / "tomorrow" (+1 day)
  if (/\b(kal|tomorrow)\b/i.test(lower)) {
    const target = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 1);
    const iso = toIsoDateOnly(target);
    return { rawText: replyText, promisedPayDate: iso, interpretation: `Tomorrow (${iso})` };
  }

  // 6. "Agle hafte" / "next week" (+7 days)
  if (/\b(agle\s+hafte|next\s+week)\b/i.test(lower)) {
    const target = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 7);
    const iso = toIsoDateOnly(target);
    return { rawText: replyText, promisedPayDate: iso, interpretation: `Next week (${iso})` };
  }

  return {
    rawText: replyText,
    promisedPayDate: null,
    interpretation: 'Could not detect a specific date in reply.',
  };
}

/**
 * Logs a customer's promise-to-pay reply onto their profile and pauses active reminders.
 */
export function logCustomerPromiseReply(
  ledger: LedgerEngine,
  customerId: string,
  replyText: string,
  referenceNow: Date = new Date(),
): ParsedPromiseResult {
  const parsed = parsePromiseDate(replyText, referenceNow);
  if (parsed.promisedPayDate) {
    ledger.updateCustomerPromise(customerId, parsed.promisedPayDate, replyText);
  }
  return parsed;
}
