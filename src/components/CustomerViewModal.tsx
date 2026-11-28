import { Lock, Mic, QrCode, ShieldCheck, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Customer } from '../types/domain';
import type { LedgerEngine } from '../engine/ledgerEngine';
import type { QueryCardResponse } from '../engine/queryEngine';

interface CustomerViewModalProps {
  ledger: LedgerEngine;
  voiceUtterance?: { text: string; seq: number } | null;
  onClose: () => void;
  onAskCustomerQuery: (customerId: string, transcript: string) => QueryCardResponse;
}

export function CustomerViewModal({
  ledger,
  voiceUtterance,
  onClose,
  onAskCustomerQuery,
}: CustomerViewModalProps) {
  const [pinInput, setPinInput] = useState('');
  const [activeCustomer, setActiveCustomer] = useState<Customer | null>(null);
  const [error, setError] = useState('');
  const [queryResponse, setQueryResponse] = useState<QueryCardResponse | null>(null);

  useEffect(() => {
    if (!voiceUtterance?.text) return;
    if (!activeCustomer) {
      const digits = voiceUtterance.text.replace(/\D/g, '');
      if (digits) {
        setPinInput(digits);
        if (digits.length >= 4) {
          handleUnlock(digits);
        }
      }
    } else {
      setQueryResponse(onAskCustomerQuery(activeCustomer.id, voiceUtterance.text));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voiceUtterance]);

  const handleUnlock = (tokenOrPin: string) => {
    const cust = ledger.getCustomerByPinOrQr(tokenOrPin);
    if (!cust) {
      setError('Invalid PIN or QR Token. Try 1234 (Sajal) or 3456 (Vikas).');
      return;
    }
    setError('');
    setActiveCustomer(cust);
    const resp = onAskCustomerQuery(cust.id, 'Mera kitna hisaab hai?');
    setQueryResponse(resp);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 pb-24 backdrop-blur-xs sm:items-center sm:p-4 sm:pb-24">
      <div className="max-h-[82dvh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-6">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-emerald-600" />
            <h2 className="text-lg font-bold text-slate-900">
              Customer View — QR / PIN Verification
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!activeCustomer ? (
          <div className="mt-4 space-y-4">
            <p className="text-sm text-slate-600">
              Customer can enter their 4-digit PIN or select their QR token to verify their own tamper-proof SHA-256 ledger.
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Enter 4-digit PIN / QR (or use bottom Voice Mic)"
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-base focus:border-emerald-500 focus:outline-none sm:text-sm"
              />
              <button
                type="button"
                onClick={() => handleUnlock(pinInput)}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                <Lock className="h-4 w-4" /> Unlock
              </button>
            </div>
            {error && <p className="text-xs font-medium text-rose-600">{error}</p>}

            <div className="rounded-lg bg-slate-50 p-3">
              <div className="mb-2 text-xs font-semibold uppercase text-slate-500">
                Quick QR Tokens (Demo)
              </div>
              <div className="flex flex-wrap gap-2">
                {ledger.getCustomers().slice(0, 4).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleUnlock(c.qrToken)}
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-emerald-400"
                  >
                    {c.name} (PIN: {c.pin})
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {queryResponse && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase text-emerald-700">
                    {queryResponse.title}
                  </span>
                  {queryResponse.chainVerified && (
                    <span className="flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                      <ShieldCheck className="h-3.5 w-3.5" /> SHA-256 Verified
                    </span>
                  )}
                </div>
                <div className="mt-2 text-3xl font-extrabold text-emerald-950">
                  {queryResponse.primaryValue}
                </div>
                <p className="mt-1 text-xs text-emerald-800">{queryResponse.spokenMessage}</p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setQueryResponse(onAskCustomerQuery(activeCustomer.id, 'Mera kitna hisaab hai?'))}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              <Mic className="h-4 w-4" /> Ask: "Mera kitna hisaab hai?"
            </button>

            <div className="max-h-56 space-y-2 overflow-y-auto">
              <div className="text-xs font-bold uppercase text-slate-500">
                Transaction History ({activeCustomer.name})
              </div>
              {ledger.getEntriesForCustomer(activeCustomer.id).map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between rounded-lg border border-slate-200 p-2.5 text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-800">
                      {entry.type === 'UDHAR' ? 'Udhar (+)' : 'Jama (-)'} — ₹{entry.amount}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {new Date(entry.timestamp).toLocaleDateString('en-IN')} • {entry.rawTranscript}
                    </div>
                    <div className="font-mono text-[10px] text-emerald-700">
                      Hash: {entry.hash.slice(0, 18)}…
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                setActiveCustomer(null);
                setQueryResponse(null);
              }}
              className="w-full rounded-lg border border-slate-300 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Switch Customer
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
