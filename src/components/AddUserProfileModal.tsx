import { UserPlus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { GroqUserProfileExtraction } from '../engine/llmFallback';
import type { ParsedIntent, SupportedLang, UserProfile } from '../types/domain';

interface AddUserProfileModalProps {
  initialName?: string;
  activeLang?: SupportedLang;
  pendingTransaction?: ParsedIntent | null;
  existingProfiles: UserProfile[];
  /** Populated by the global fixed bottom Voice button */
  voiceFillData?: { data: GroqUserProfileExtraction; seq: number } | null;
  onClose: () => void;
  onCreateProfile: (input: {
    name: string;
    phone: string;
    fatherOrSpouseName: string;
    addressOrLandmark: string;
    identifierTag: string;
    preferredLang: SupportedLang;
    optInReminders: boolean;
  }) => void;
}

export function AddUserProfileModal({
  initialName = '',
  activeLang = 'hi-IN',
  pendingTransaction,
  existingProfiles,
  voiceFillData,
  onClose,
  onCreateProfile,
}: AddUserProfileModalProps) {
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState('');
  const [fatherOrSpouseName, setFatherOrSpouseName] = useState('');
  const [addressOrLandmark, setAddressOrLandmark] = useState('');
  const [identifierTag, setIdentifierTag] = useState('');
  const [preferredLang, setPreferredLang] = useState<SupportedLang>(activeLang);
  const [optInReminders, setOptInReminders] = useState(true);
  const [error, setError] = useState('');

  // Apply voice-extracted fields from the global fixed bottom Voice button
  useEffect(() => {
    if (!voiceFillData) return;
    const { data } = voiceFillData;
    if (data.name) setName(data.name);
    if (data.phone) setPhone(data.phone);
    if (data.fatherOrSpouseName) setFatherOrSpouseName(data.fatherOrSpouseName);
    if (data.addressOrLandmark) setAddressOrLandmark(data.addressOrLandmark);
    if (data.identifierTag) setIdentifierTag(data.identifierTag);
    setError('');
  }, [voiceFillData]);

  const sameNameCount = existingProfiles.filter(
    (p) => p.name.trim().toLowerCase() === name.trim().toLowerCase() && name.trim().length > 0,
  ).length;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanPhone = phone.replace(/\D/g, '');

    if (!cleanName) {
      setError('Customer name is required.');
      return;
    }
    if (cleanPhone.length > 0 && cleanPhone.length < 10) {
      setError('If entering a mobile number, please enter a valid 10-digit number.');
      return;
    }
    if (
      !cleanPhone &&
      !fatherOrSpouseName.trim() &&
      !addressOrLandmark.trim() &&
      !identifierTag.trim()
    ) {
      setError(
        'Add at least one identifier (Father/Spouse name, Address/Landmark, Tag, or Phone) to avoid same-name confusion.',
      );
      return;
    }

    const normalizedPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    if (normalizedPhone) {
      const duplicatePhone = existingProfiles.find((p) => p.phone === normalizedPhone);
      if (duplicatePhone) {
        setError(
          `Phone number already belongs to "${duplicatePhone.name}" (${duplicatePhone.fatherOrSpouseName ?? duplicatePhone.addressOrLandmark ?? duplicatePhone.id}).`,
        );
        return;
      }
    }

    onCreateProfile({
      name: cleanName,
      phone: normalizedPhone,
      fatherOrSpouseName: fatherOrSpouseName.trim(),
      addressOrLandmark: addressOrLandmark.trim(),
      identifierTag: identifierTag.trim(),
      preferredLang,
      optInReminders,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 pb-24 backdrop-blur-xs sm:items-center sm:p-4 sm:pb-24">
      <div className="max-h-[82dvh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-6">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <UserPlus className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">
              {pendingTransaction
                ? 'User Profile Not Found — Add Details'
                : 'Add New User Profile'}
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

        <p className="mt-2.5 rounded-lg bg-indigo-50 px-3 py-2 text-[11px] font-medium text-indigo-800">
          Tap or hold the bottom <strong>Voice Mic</strong> anytime to speak Name, Father&apos;s name, Landmark, Tag, or Phone to auto-fill this form.
        </p>

        {pendingTransaction && (
          <div className="mt-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
            <span className="font-bold">Pending Transaction:</span>{' '}
            {pendingTransaction.intent === 'RECORD_JAMA' ? 'Jama (-)' : 'Udhar (+)'} ₹
            {pendingTransaction.amount ?? '?'} — “{pendingTransaction.rawTranscript}”
          </div>
        )}

        {sameNameCount > 0 && (
          <div className="mt-2.5 rounded-lg border border-indigo-200 bg-indigo-50 p-2.5 text-xs text-indigo-900">
            Note: <strong>{sameNameCount}</strong> existing profile(s) already have the name{' '}
            <strong>&quot;{name.trim()}&quot;</strong>. Landmark / Father&apos;s name / Tag will uniquely identify this person.
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Full Name *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Brijmohan or Rahul"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base focus:border-indigo-500 focus:outline-none sm:text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Mobile Number (Optional)
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Optional 10-digit mobile"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base focus:border-indigo-500 focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Father / Spouse Name (Pehchan)
              </label>
              <input
                type="text"
                value={fatherOrSpouseName}
                onChange={(e) => setFatherOrSpouseName(e.target.value)}
                placeholder="e.g., S/o Rameshwar Prasad"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base focus:border-indigo-500 focus:outline-none sm:text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Identifier Tag / Shop / Profession
              </label>
              <input
                type="text"
                value={identifierTag}
                onChange={(e) => setIdentifierTag(e.target.value)}
                placeholder="e.g., Auto Wale, Chai Dukaan"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base focus:border-indigo-500 focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Address / Mohalla / Landmark
            </label>
            <input
              type="text"
              value={addressOrLandmark}
              onChange={(e) => setAddressOrLandmark(e.target.value)}
              placeholder="e.g., Gali No. 4, Shiv Mandir ke paas"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base focus:border-indigo-500 focus:outline-none sm:text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <select
              value={preferredLang}
              onChange={(e) => setPreferredLang(e.target.value as SupportedLang)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="hi-IN">Preferred Lang: Hindi (hi-IN)</option>
              <option value="en-IN">Preferred Lang: English (en-IN)</option>
              <option value="mr-IN">Preferred Lang: Marathi (mr-IN)</option>
              <option value="ta-IN">Preferred Lang: Tamil (ta-IN)</option>
              <option value="bn-IN">Preferred Lang: Bengali (bn-IN)</option>
            </select>

            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={optInReminders}
                onChange={(e) => setOptInReminders(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              Opt-in for Polite Reminders
            </label>
          </div>

          {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:w-auto sm:py-2"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-700 sm:w-auto sm:py-2"
            >
              <UserPlus className="h-3.5 w-3.5" />
              {pendingTransaction ? 'Save Profile & Continue' : 'Save User Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
