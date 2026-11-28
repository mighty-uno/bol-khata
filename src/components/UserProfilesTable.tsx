import { MapPin, Phone, Search, UserCheck, UserPlus, Users } from 'lucide-react';
import type { UserProfile } from '../types/domain';
import type { LedgerEngine } from '../engine/ledgerEngine';

interface UserProfilesTableProps {
  profiles: UserProfile[];
  ledger: LedgerEngine;
  search: string;
  onSearchChange: (value: string) => void;
  onOpenAddProfile: () => void;
}

export function UserProfilesTable({
  profiles,
  ledger,
  search,
  onSearchChange,
  onOpenAddProfile,
}: UserProfilesTableProps) {

  const nameCounts = new Map<string, number>();
  for (const p of profiles) {
    const key = p.name.trim().toLowerCase();
    nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
  }

  const filtered = profiles.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.phone.includes(q) ||
      (p.fatherOrSpouseName ?? '').toLowerCase().includes(q) ||
      (p.addressOrLandmark ?? '').toLowerCase().includes(q) ||
      (p.identifierTag ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm sm:p-4">
      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Users className="h-4 w-4 text-indigo-600" />
            User Profiles (`user_profiles`)
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Unique customer identification (Phone, S/o, Landmark, Tag) to prevent same-name mix-ups.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1 sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search name, phone, landmark..."
              className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-base focus:border-indigo-500 focus:outline-none sm:py-1.5 sm:text-xs"
            />
          </div>
          <button
            type="button"
            onClick={onOpenAddProfile}
            className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white active:scale-[0.98] hover:bg-indigo-700 sm:min-h-0 sm:py-2"
          >
            <UserPlus className="h-4 w-4" /> Add Profile
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center">
          <p className="text-xs font-medium text-slate-500">
            {profiles.length === 0
              ? 'No user profiles yet. Speak a transaction or tap "Add Profile" to add your first customer.'
              : 'No profiles match your search.'}
          </p>
        </div>
      ) : (
        <>
          {/* Mobile-First Card List (< md) */}
          <div className="space-y-2.5 md:hidden">
            {filtered.map((p) => {
              const isDupName = (nameCounts.get(p.name.trim().toLowerCase()) ?? 0) > 1;
              const bal = ledger.getCustomerBalance(p.id);
              return (
                <div
                  key={p.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-extrabold text-slate-900">{p.name}</span>
                        {isDupName && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                            Same Name
                          </span>
                        )}
                        {p.identifierTag && (
                          <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800">
                            {p.identifierTag}
                          </span>
                        )}
                      </div>
                      {p.fatherOrSpouseName && (
                        <div className="mt-1 flex items-center gap-1 text-xs font-medium text-slate-700">
                          <UserCheck className="h-3.5 w-3.5 text-indigo-500" />
                          {p.fatherOrSpouseName}
                        </div>
                      )}
                    </div>
                    <div className="text-right">
                      <div
                        className={`text-base font-extrabold ${
                          bal > 0 ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        ₹{bal.toLocaleString('en-IN')}
                      </div>
                      <div className="font-mono text-[10px] text-slate-500">PIN: {p.pin}</div>
                    </div>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-200/80 pt-2 text-[11px] text-slate-600">
                    {p.phone && (
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Phone className="h-3 w-3 text-slate-400" />+{p.phone}
                      </span>
                    )}
                    {p.addressOrLandmark && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3 text-slate-400" />
                        {p.addressOrLandmark}
                      </span>
                    )}
                    <span className="ml-auto rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                      {p.preferredLang} • {p.optInReminders ? 'Reminders On' : 'Opt-Out'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Multi-Column Table (md+) */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Identification (S/o • Tag)</th>
                  <th className="px-3 py-2">Phone (Unique)</th>
                  <th className="px-3 py-2">Address / Landmark</th>
                  <th className="px-3 py-2">PIN / Lang</th>
                  <th className="px-3 py-2 text-right">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => {
                  const isDupName = (nameCounts.get(p.name.trim().toLowerCase()) ?? 0) > 1;
                  const bal = ledger.getCustomerBalance(p.id);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-slate-900">{p.name}</span>
                          {isDupName && (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                              Same Name
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400">{p.id}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1 font-medium text-slate-800">
                          <UserCheck className="h-3 w-3 text-indigo-500" />
                          {p.fatherOrSpouseName || '—'}
                        </div>
                        {p.identifierTag && (
                          <span className="mt-0.5 inline-block rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                            {p.identifierTag}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-700">
                        {p.phone ? (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3 w-3 text-slate-400" />+{p.phone}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3 text-slate-400" />
                          {p.addressOrLandmark || '—'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-mono text-[11px] font-semibold text-slate-700">
                          PIN: {p.pin}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {p.preferredLang} • {p.optInReminders ? 'Reminders On' : 'Opt-Out'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-extrabold">
                        <span className={bal > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                          ₹{bal.toLocaleString('en-IN')}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
