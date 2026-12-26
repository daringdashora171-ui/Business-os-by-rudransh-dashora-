import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Search, ShieldAlert, X } from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { cn, formatCurrency } from '../../lib/utils';
import type { AdminBusinessDetail, AdminBusinessRow } from '../../types';

type DetailTab = 'overview' | 'subscription' | 'usage' | 'team' | 'support' | 'audit';

export function AdminBusinessesView({ onDataChanged }: { onDataChanged?: () => void }) {
  const [rows, setRows] = useState<AdminBusinessRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [planFilter, setPlanFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [countryFilter, setCountryFilter] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<AdminBusinessDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [tab, setTab] = useState<DetailTab>('overview');
  const [mutating, setMutating] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [trialDays, setTrialDays] = useState(14);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (planFilter) params.set('plan', planFilter);
      if (statusFilter) params.set('status', statusFilter);
      if (countryFilter.trim()) params.set('country', countryFilter.trim());
      const res = await authFetch(`/api/admin/businesses?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to load businesses.');
      setRows(data.businesses ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load businesses.');
    } finally {
      setLoading(false);
    }
  }, [countryFilter, planFilter, search, statusFilter]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadList(), 180);
    return () => window.clearTimeout(t);
  }, [loadList]);

  const openDetail = useCallback(async (id: number) => {
    setSelectedId(id);
    setTab('overview');
    setActionMessage(null);
    setReason('');
    setLoadingDetail(true);
    try {
      const res = await authFetch(`/api/admin/businesses/${id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to load profile.');
      setDetail(data as AdminBusinessDetail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load profile.');
      setSelectedId(null);
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  async function applyUpdate(patch: Record<string, unknown>, successText: string) {
    if (!selectedId) return;
    setMutating(true);
    setActionMessage(null);
    setError(null);
    try {
      const res = await authFetch(`/api/admin/businesses/${selectedId}`, {
        method: 'PATCH',
        body: JSON.stringify({ ...patch, ...(reason.trim() ? { reason: reason.trim() } : {}) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Update failed.');
      setActionMessage(successText);
      setReason('');
      await Promise.all([openDetail(selectedId), loadList()]);
      onDataChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setMutating(false);
    }
  }

  const countries = Array.from(new Set(rows.map((r) => r.country).filter(Boolean))).sort();

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#0B0F19] dark:text-white">
            Businesses & Customers
          </h2>
          <p className="text-xs text-[#647082] dark:text-slate-400 mt-0.5">
            Search, inspect workspace telemetry, adjust subscription plans, trials, and account restrictions.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadList()}
          className="h-9 px-3.5 inline-flex items-center gap-2 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-[#0B0F19] dark:text-slate-100 hover:bg-[#F7F8FA] dark:hover:bg-slate-800 self-start sm:self-auto"
        >
          <RefreshCw className={loading ? 'w-3.5 h-3.5 animate-spin' : 'w-3.5 h-3.5'} />
          Refresh
        </button>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#8A94A3] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search business, owner, or email…"
            className="w-full h-10 pl-9 pr-3 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-[#0F172A] text-xs text-[#0B0F19] dark:text-white placeholder:text-[#8A94A3] dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
          />
        </div>

        <select
          value={planFilter}
          onChange={(e) => setPlanFilter(e.target.value)}
          className="h-10 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-[#0F172A] px-3 text-xs text-[#0B0F19] dark:text-white"
        >
          <option value="">All plans</option>
          <option value="starter">Starter</option>
          <option value="growth">Growth</option>
          <option value="business">Business</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-10 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-[#0F172A] px-3 text-xs text-[#0B0F19] dark:text-white"
        >
          <option value="">All account statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </select>

        <select
          value={countryFilter}
          onChange={(e) => setCountryFilter(e.target.value)}
          className="h-10 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-[#0F172A] px-3 text-xs text-[#0B0F19] dark:text-white"
        >
          <option value="">All countries</option>
          {countries.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Table */}
      <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left bg-[#FAFBFD] dark:bg-[#0B1220] text-[#647082] dark:text-slate-400 border-b border-[#ECEFF4] dark:border-slate-800">
                <th className="py-3 px-4 font-medium">Business</th>
                <th className="py-3 px-4 font-medium">Owner</th>
                <th className="py-3 px-4 font-medium">Plan & Billing</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Usage</th>
                <th className="py-3 px-4 font-medium text-right">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEFF4] dark:divide-slate-800">
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#647082] dark:text-slate-400">
                    Loading registered businesses…
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#647082] dark:text-slate-400">
                    No businesses match your current filters.
                  </td>
                </tr>
              ) : (
                rows.map((b) => (
                  <tr
                    key={b.id}
                    onClick={() => void openDetail(b.id)}
                    className="cursor-pointer hover:bg-[#F7F8FA] dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <td className="py-3.5 px-4">
                      <p className="font-medium text-[#0B0F19] dark:text-white">{b.name}</p>
                      <p className="text-[11px] text-[#647082] dark:text-slate-400">
                        {b.industry} · {b.country} · {b.currency}
                      </p>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="text-[#0B0F19] dark:text-slate-200">{b.ownerName}</p>
                      <p className="text-[11px] text-[#647082] dark:text-slate-400">{b.ownerEmail}</p>
                    </td>
                    <td className="py-3.5 px-4 capitalize text-[#374151] dark:text-slate-200">
                      {b.planTier} · {b.subscriptionStatus.replace('_', ' ')}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={cn(
                          'text-[11px] font-medium capitalize',
                          b.accountStatus === 'active'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400',
                        )}
                      >
                        {b.accountStatus}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#374151] dark:text-slate-300">
                      {b.customerCount} CRM · {b.aiUsedThisMonth} AI
                    </td>
                    <td className="py-3.5 px-4 text-right text-[#647082] dark:text-slate-400 tabular-nums">
                      {new Date(b.createdAt).toLocaleDateString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Business Profile Detail Slide-Over */}
      {selectedId !== null && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#0B0F19]/45 backdrop-blur-[2px]"
          onClick={() => setSelectedId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl h-full bg-white dark:bg-[#0F172A] border-l border-[#DCE1EA] dark:border-slate-800 flex flex-col shadow-2xl"
          >
            <div className="px-6 py-4 border-b border-[#ECEFF4] dark:border-slate-800 flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#0B0F19] dark:text-white">
                  {detail?.business.name ?? 'Loading profile…'}
                </h3>
                {detail && (
                  <p className="text-xs text-[#647082] dark:text-slate-400 mt-0.5">
                    {detail.business.ownerEmail} · {detail.business.country} · ID #{detail.business.id}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label="Close business profile"
                className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-[#525D6D] dark:text-slate-400 hover:bg-[#F1F3F7] dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Tabs */}
            <div className="px-6 border-b border-[#ECEFF4] dark:border-slate-800 flex items-center gap-5 overflow-x-auto text-xs font-medium">
              {(
                [
                  { id: 'overview', label: 'Overview' },
                  { id: 'subscription', label: 'Subscription' },
                  { id: 'usage', label: 'Usage' },
                  { id: 'team', label: 'Team' },
                  { id: 'support', label: 'Support' },
                  { id: 'audit', label: 'Audit History' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={cn(
                    'py-3 border-b-2 whitespace-nowrap transition-colors',
                    tab === t.id
                      ? 'border-[#2563EB] text-[#2563EB] dark:text-blue-400'
                      : 'border-transparent text-[#647082] dark:text-slate-400 hover:text-[#0B0F19] dark:hover:text-white',
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {loadingDetail || !detail ? (
                <p className="text-xs text-[#647082] dark:text-slate-400">Loading workspace details…</p>
              ) : (
                <>
                  {actionMessage && (
                    <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 px-3.5 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                      {actionMessage}
                    </div>
                  )}

                  {tab === 'overview' && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 gap-3 text-xs">
                        <div className="rounded-lg border border-[#ECEFF4] dark:border-slate-800 p-3.5">
                          <p className="text-[#647082] dark:text-slate-400">Account status</p>
                          <p className="font-semibold text-[#0B0F19] dark:text-white capitalize mt-1">
                            {detail.business.accountStatus}
                          </p>
                        </div>
                        <div className="rounded-lg border border-[#ECEFF4] dark:border-slate-800 p-3.5">
                          <p className="text-[#647082] dark:text-slate-400">Plan / Billing</p>
                          <p className="font-semibold text-[#0B0F19] dark:text-white capitalize mt-1">
                            {detail.business.planTier} · {detail.business.subscriptionStatus.replace('_', ' ')}
                          </p>
                        </div>
                        <div className="rounded-lg border border-[#ECEFF4] dark:border-slate-800 p-3.5">
                          <p className="text-[#647082] dark:text-slate-400">Industry</p>
                          <p className="font-semibold text-[#0B0F19] dark:text-white mt-1">
                            {detail.business.industry}
                          </p>
                        </div>
                        <div className="rounded-lg border border-[#ECEFF4] dark:border-slate-800 p-3.5">
                          <p className="text-[#647082] dark:text-slate-400">Onboarding Step</p>
                          <p className="font-mono font-semibold text-[#0B0F19] dark:text-white mt-1 tabular-nums">
                            {detail.business.onboardingStep} / 5
                          </p>
                        </div>
                      </div>
                      <p className="text-xs text-[#647082] dark:text-slate-400 leading-relaxed">
                        Customer records remain strictly scoped to the workspace owner. Only authorized metadata and audit summaries are exposed here.
                      </p>
                    </div>
                  )}

                  {tab === 'subscription' && (
                    <div className="space-y-5">
                      <div>
                        <label className="block text-xs font-medium text-[#374151] dark:text-slate-300 mb-1.5">
                          Audit reason (optional)
                        </label>
                        <input
                          value={reason}
                          onChange={(e) => setReason(e.target.value)}
                          placeholder="e.g., Customer upgrade request or compliance review"
                          className="w-full h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs text-[#0B0F19] dark:text-white"
                        />
                      </div>

                      <div className="rounded-xl border border-[#ECEFF4] dark:border-slate-800 p-4 space-y-3">
                        <p className="text-xs font-semibold text-[#0B0F19] dark:text-white">
                          Change Subscription Plan
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {(['starter', 'growth', 'business'] as const).map((tier) => (
                            <button
                              key={tier}
                              type="button"
                              disabled={mutating || detail.business.planTier === tier}
                              onClick={() => void applyUpdate({ planTier: tier }, `Plan updated to ${tier.toUpperCase()}.`)}
                              className={cn(
                                'h-8 px-3.5 rounded-lg text-xs font-medium capitalize border transition-colors',
                                detail.business.planTier === tier
                                  ? 'border-[#2563EB] bg-blue-50 dark:bg-blue-950/60 text-[#2563EB] dark:text-blue-300'
                                  : 'border-[#DCE1EA] dark:border-slate-700 text-[#374151] dark:text-slate-200 hover:bg-[#F7F8FA] dark:hover:bg-slate-800',
                              )}
                            >
                              {tier}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="rounded-xl border border-[#ECEFF4] dark:border-slate-800 p-4 space-y-3">
                        <p className="text-xs font-semibold text-[#0B0F19] dark:text-white">
                          Extend Trial Period
                        </p>
                        <p className="text-[11px] text-[#647082] dark:text-slate-400">
                          Current trial ends:{' '}
                          {detail.business.trialEndsAt
                            ? new Date(detail.business.trialEndsAt).toLocaleDateString()
                            : 'Not set'}
                        </p>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={1}
                            max={365}
                            value={trialDays}
                            onChange={(e) => setTrialDays(Number(e.target.value) || 14)}
                            className="w-24 h-8 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-mono text-[#0B0F19] dark:text-white tabular-nums"
                          />
                          <button
                            type="button"
                            disabled={mutating}
                            onClick={() =>
                              void applyUpdate({ extendTrialDays: trialDays }, `Extended trial by ${trialDays} days.`)
                            }
                            className="h-8 px-3.5 rounded-lg bg-[#0B0F19] dark:bg-white text-white dark:text-[#0B0F19] text-xs font-medium disabled:opacity-50"
                          >
                            Extend trial
                          </button>
                        </div>
                      </div>

                      <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/60 dark:bg-amber-950/30 p-4 space-y-3">
                        <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-300">
                          <ShieldAlert className="w-4 h-4" />
                          Account Access Control
                        </div>
                        <button
                          type="button"
                          disabled={mutating}
                          onClick={() =>
                            void applyUpdate(
                              {
                                accountStatus: detail.business.accountStatus === 'active' ? 'suspended' : 'active',
                              },
                              detail.business.accountStatus === 'active'
                                ? 'Workspace suspended and audit-logged.'
                                : 'Workspace reactivated and audit-logged.',
                            )
                          }
                          className={cn(
                            'h-8 px-3.5 rounded-lg text-xs font-medium text-white disabled:opacity-50',
                            detail.business.accountStatus === 'active'
                              ? 'bg-red-600 hover:bg-red-700'
                              : 'bg-emerald-600 hover:bg-emerald-700',
                          )}
                        >
                          {detail.business.accountStatus === 'active' ? 'Suspend Account' : 'Reactivate Account'}
                        </button>
                      </div>

                      {detail.billingEvents.length > 0 && (
                        <div>
                          <p className="text-xs font-semibold text-[#0B0F19] dark:text-white mb-2">
                            Recent Billing Events
                          </p>
                          <div className="divide-y divide-[#ECEFF4] dark:divide-slate-800 border border-[#ECEFF4] dark:border-slate-800 rounded-lg">
                            {detail.billingEvents.map((ev) => (
                              <div key={ev.id} className="px-3.5 py-2.5 flex justify-between text-xs">
                                <span className="text-[#374151] dark:text-slate-200">
                                  {ev.eventType.replace(/_/g, ' ')} · {ev.settlementStatus}
                                </span>
                                <span className="font-mono tabular-nums text-[#0B0F19] dark:text-white">
                                  {formatCurrency(ev.amountCents, ev.currency)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {tab === 'usage' && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                      {Object.entries(detail.usageSummary).map(([k, v]) => (
                        <div key={k} className="rounded-lg border border-[#ECEFF4] dark:border-slate-800 p-3.5">
                          <p className="text-[#647082] dark:text-slate-400 capitalize">
                            {k.replace(/([A-Z])/g, ' $1')}
                          </p>
                          <p className="font-mono text-xl font-semibold text-[#0B0F19] dark:text-white mt-1 tabular-nums">
                            {v}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {tab === 'team' && (
                    <div className="divide-y divide-[#ECEFF4] dark:divide-slate-800 border border-[#ECEFF4] dark:border-slate-800 rounded-xl">
                      {detail.teamMembers.map((m) => (
                        <div key={m.email} className="p-4 flex items-center justify-between text-xs">
                          <div>
                            <p className="font-medium text-[#0B0F19] dark:text-white">{m.name}</p>
                            <p className="text-[11px] text-[#647082] dark:text-slate-400">{m.email}</p>
                          </div>
                          <span className="capitalize text-[#525D6D] dark:text-slate-300">{m.role}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {tab === 'support' && (
                    <div className="space-y-3">
                      {detail.supportTickets.length === 0 ? (
                        <p className="text-xs text-[#647082] dark:text-slate-400">
                          No support tickets recorded for this workspace.
                        </p>
                      ) : (
                        detail.supportTickets.map((t) => (
                          <div key={t.id} className="rounded-xl border border-[#ECEFF4] dark:border-slate-800 p-3.5 text-xs space-y-1">
                            <div className="flex justify-between gap-3">
                              <span className="font-medium text-[#0B0F19] dark:text-white">{t.subject}</span>
                              <span className="capitalize text-[#647082] dark:text-slate-400 shrink-0">{t.status}</span>
                            </div>
                            <p className="text-[11px] text-[#525D6D] dark:text-slate-400 line-clamp-2">
                              {t.customerName} · {t.message}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {tab === 'audit' && (
                    <div className="space-y-2.5">
                      {detail.recentAuditLogs.length === 0 ? (
                        <p className="text-xs text-[#647082] dark:text-slate-400">
                          No admin or AI audit events linked to this business yet.
                        </p>
                      ) : (
                        detail.recentAuditLogs.map((l) => (
                          <div key={l.id} className="rounded-lg border border-[#ECEFF4] dark:border-slate-800 p-3 text-xs">
                            <div className="flex justify-between gap-2">
                              <span className="font-medium text-[#0B0F19] dark:text-white">{l.action}</span>
                              <span className="text-[11px] text-[#647082] dark:text-slate-400 tabular-nums">
                                {new Date(l.createdAt).toLocaleString()}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#647082] dark:text-slate-400 mt-0.5">
                              {l.actorEmail} · {l.actorType}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
