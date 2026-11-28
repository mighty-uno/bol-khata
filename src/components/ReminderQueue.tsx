import {
  CalendarClock,
  CheckCircle2,
  Clock,
  MessageSquare,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Customer, ReminderDraft } from '../types/domain';
import { isQuietHours } from '../engine/reminderService';

interface ReminderQueueProps {
  reminders: ReminderDraft[];
  customers: Customer[];
  simulatedNow: Date;
  voiceReplyText?: { text: string; seq: number } | null;
  onApproveSend: (reminderId: string) => void;
  onLogPromise: (customerId: string, replyText: string) => void;
}

export function ReminderQueue({
  reminders,
  customers,
  simulatedNow,
  voiceReplyText,
  onApproveSend,
  onLogPromise,
}: ReminderQueueProps) {
  const [replyCustomerId, setReplyCustomerId] = useState<string>(customers[0]?.id ?? '');
  const [replyText, setReplyText] = useState('Sunday ko dunga');
  const quiet = isQuietHours(simulatedNow);

  useEffect(() => {
    if (voiceReplyText?.text) {
      setReplyText(voiceReplyText.text);
    }
  }, [voiceReplyText]);

  const pending = reminders.filter((r) => r.status === 'PENDING_APPROVAL');
  const history = reminders.filter((r) => r.status !== 'PENDING_APPROVAL');

  return (
    <div className="space-y-4">
      {/* Quiet Hours Guardrail Banner */}
      <div
        className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs ${
          quiet
            ? 'border-amber-300 bg-amber-50 text-amber-900'
            : 'border-emerald-200 bg-emerald-50 text-emerald-900'
        }`}
      >
        <div className="flex items-center gap-2 font-medium">
          <Clock className="h-4 w-4" />
          {quiet
            ? 'Quiet Hours Active (9:00 PM – 9:00 AM): New reminders are automatically blocked.'
            : 'Respectful Window Open (9:00 AM – 9:00 PM): Drafts require explicit shopkeeper approval before sending.'}
        </div>
        <span className="font-mono font-semibold">
          {simulatedNow.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
        </span>
      </div>

      {/* Pending Approval Queue */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            Approval Queue ({pending.length} Pending)
          </h3>
          <span className="text-xs text-slate-500">
            Tap button or say <span className="font-semibold text-indigo-600">"Bhej do"</span>
          </span>
        </div>

        {pending.length === 0 ? (
          <p className="rounded-lg bg-slate-50 p-4 text-center text-xs text-slate-500">
            No pending reminder drafts. Click "Draft Polite Reminder" on any Credit Aging alert above to queue one.
          </p>
        ) : (
          <div className="space-y-3">
            {pending.map((rem) => (
              <div
                key={rem.id}
                className="rounded-lg border border-slate-200 bg-slate-50/70 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-sm font-bold text-slate-900">{rem.customerName}</span>
                    <span className="ml-2 rounded bg-rose-100 px-1.5 py-0.5 text-[11px] font-semibold text-rose-800">
                      ₹{rem.amountDue.toLocaleString('en-IN')} ({rem.daysOverdue}d)
                    </span>
                    <span className="ml-2 rounded bg-indigo-100 px-1.5 py-0.5 text-[11px] font-medium text-indigo-800">
                      Lang: {rem.preferredLang}
                    </span>
                  </div>
                </div>
                <p className="mt-2 rounded-md border border-slate-200 bg-white p-2.5 text-xs text-slate-700">
                  {rem.messageText}
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onApproveSend(rem.id)}
                    className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <Send className="h-3.5 w-3.5" /> Approve & Send via WhatsApp
                  </button>
                  <a
                    href={rem.smsUrl}
                    onClick={() => onApproveSend(rem.id)}
                    className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <MessageSquare className="h-3.5 w-3.5" /> SMS Draft
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Log Customer Promise-to-Pay Reply */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-2 flex items-center gap-2">
          <CalendarClock className="h-4 w-4 text-indigo-600" />
          <h3 className="text-sm font-bold text-slate-900">
            Log Customer Reply / Promise-to-Pay
          </h3>
        </div>
        <p className="mb-3 text-xs text-slate-500">
          Paste or type customer replies like <span className="font-mono">"Sunday ko dunga"</span> or{' '}
          <span className="font-mono">"Agle mahine ki 5 tarikh ko"</span>. Reminders automatically pause until that date.
        </p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <select
            value={replyCustomerId}
            onChange={(e) => setReplyCustomerId(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-800"
          >
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} {c.promisedPayDate ? `(Promised: ${c.promisedPayDate})` : ''}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            placeholder='e.g. "Sunday ko dunga"'
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <button
            type="button"
            onClick={() => {
              if (replyCustomerId && replyText.trim()) {
                onLogPromise(replyCustomerId, replyText.trim());
              }
            }}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            Parse & Pause Reminders
          </button>
        </div>
      </div>

      {/* Sent / Paused History */}
      {history.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h4 className="mb-2 text-xs font-bold uppercase text-slate-500">
            Reminder Audit Log
          </h4>
          <div className="space-y-2">
            {history.map((h) => (
              <div
                key={h.id}
                className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2">
                  {h.status === 'APPROVED_SENT' ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <ShieldAlert className="h-4 w-4 text-amber-600" />
                  )}
                  <span className="font-semibold text-slate-800">{h.customerName}</span>
                  <span className="text-slate-500">₹{h.amountDue}</span>
                </div>
                <span className="rounded bg-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                  {h.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
