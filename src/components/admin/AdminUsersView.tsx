import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { cn } from '../../lib/utils';
import type { AdminUserDetail, AdminUserRow, AdminUsersPayload } from '../../types';

type UserDetailTab =
  | 'overview'
  | 'access'
  | 'organizations'
  | 'logins'
  | 'usage'
  | 'support'
  | 'audit';

function formatProvider(provider: string): string {
  if (provider === 'password') return 'Email & Password';
  if (provider === 'google.com') return 'Google';
  return provider || 'Unknown';
}

function formatDateTime(iso: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString();
}

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString();
}

export function AdminUsersView({
  currentAdminId,
  onDataChanged,
}: {
  currentAdminId?: number;
  onDataChanged?: () => void;
}) {
  const [payload, setPayload] = useState<AdminUsersPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [dateRange, setDateRange] = useState('all');
  const [countryFilter, setCountryFilter] = useState('all');
  const [planFilter, setPlanFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [verifiedFilter, setVerifiedFilter] = useState('all');
  const [roleFilter, setRoleFilter] = useState('all');

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [tab, setTab] = useState<UserDetailTab>('overview');
  const [mutating, setMutating] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [trialDays, setTrialDays] = useState(14);
  const [confirmSuspendOpen, setConfirmSuspendOpen] = useState(false);

  const buildFilterQuery = useCallback(() => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (dateRange !== 'all') params.set('dateRange', dateRange);
    if (countryFilter !== 'all') params.set('country', countryFilter);
    if (planFilter !== 'all') params.set('plan', planFilter);
    if (statusFilter !== 'all') params.set('status', statusFilter);
    if (verifiedFilter !== 'all') params.set('verified', verifiedFilter);
    if (roleFilter !== 'all') params.set('role', roleFilter);
    return params.toString();
  }, [countryFilter, dateRange, planFilter, roleFilter, search, statusFilter, verifiedFilter]);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = buildFilterQuery();
      const res = await authFetch(`/api/admin/users${qs ? `?${qs}` : ''}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to load users.');
      setPayload(data as AdminUsersPayload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load users.');
    } finally {
      setLoading(false);
    }
  }, [buildFilterQuery]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadUsers(), 180);
    return () => window.clearTimeout(t);
  }, [loadUsers]);

  const openDetail = useCallback(async (id: number) => {
    setSelectedId(id);
    setTab('overview');
    setActionMessage(null);
    setActionError(null);
    setReason('');
    setConfirmSuspendOpen(false);
    setLoadingDetail(true);
    try {
      const res = await authFetch(`/api/admin/users/${id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to load user profile.');
      setDetail(data as AdminUserDetail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load user profile.');
      setSelectedId(null);
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  async function handleExportCsv() {
    setExporting(true);
    setError(null);
    try {
      const qs = buildFilterQuery();
      const res = await authFetch(`/api/admin/users/export/csv${qs ? `?${qs}` : ''}`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Unable to export users CSV.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `businessos-users-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to export users CSV.');
    } finally {
      setExporting(false);
    }
  }

  async function updateUserStatus(nextStatus: 'active' | 'suspended') {
    if (!selectedId) return;
    setMutating(true);
    setActionMessage(null);
    setActionError(null);
    try {
      const res = await authFetch(`/api/admin/users/${selectedId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          accountStatus: nextStatus,
          ...(reason.trim() ? { reason: reason.trim() } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to update account status.');
      setDetail(data.detail as AdminUserDetail);
      setConfirmSuspendOpen(false);
      setReason('');
      setActionMessage(
        nextStatus === 'suspended'
          ? 'User account suspended and recorded in audit log.'
          : 'User account reactivated and recorded in audit log.',
      );
      await loadUsers();
      onDataChanged?.();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update account status.');
    } finally {
      setMutating(false);
    }
  }

  async function updateSubscription(patch: Record<string, unknown>, okText: string) {
    if (!selectedId) return;
    setMutating(true);
    setActionMessage(null);
    setActionError(null);
    try {
      const res = await authFetch(`/api/admin/users/${selectedId}/subscription`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...patch,
          ...(reason.trim() ? { reason: reason.trim() } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to update subscription.');
      setDetail(data.detail as AdminUserDetail);
      setReason('');
      setActionMessage(okText);
      await loadUsers();
      onDataChanged?.();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update subscription.');
    } finally {
      setMutating(false);
    }
  }

  const summary = payload?.summary;
  const rows: AdminUserRow[] = payload?.users ?? [];
  const countries = payload?.countries ?? [];

  const kpis = [
    { label: 'Total Registered', value: summary?.totalUsers ?? 0, tone: 'neutral' },
    { label: 'New Today', value: summary?.newToday ?? 0, tone: 'blue' },
    { label: 'This Week', value: summary?.newWeek ?? 0, tone: 'blue' },
    { label: 'This Month', value: summary?.newMonth ?? 0, tone: 'blue' },
    { label: 'Active (30d)', value: summary?.activeUsers ?? 0, tone: 'emerald' },
    { label: 'Verified Users', value: summary?.verifiedUsers ?? 0, tone: 'emerald' },
    { label: 'Unverified', value: summary?.unverifiedUsers ?? 0, tone: 'amber' },
    { label: 'Trial Users', value: summary?.trialUsers ?? 0, tone: 'neutral' },
    { label: 'Paid Subscribers', value: summary?.paidSubscribers ?? 0, tone: 'emerald' },
    { label: 'Suspended', value: summary?.suspendedAccounts ?? 0, tone: 'red' },
  ] as const;

  const isSelectedSelf = Boolean(detail && currentAdminId && detail.user.id === currentAdminId);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#0B0F19] dark:text-white">
            Users Database
          </h2>
          <p className="text-xs text-[#647082] dark:text-slate-400 mt-0.5">
            Live registered accounts, verification status, login activity, plan access, and safe exports.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            disabled={exporting || rows.length === 0}
            className="h-9 px-3.5 inline-flex items-center gap-2 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-[#0B0F19] dark:text-slate-100 hover:bg-[#F7F8FA] dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
          <button
            type="button"
            onClick={() => void loadUsers()}
            className="h-9 px-3.5 inline-flex items-center gap-2 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-[#0B0F19] dark:text-slate-100 hover:bg-[#F7F8FA] dark:hover:bg-slate-800"
          >
            <RefreshCw className={loading ? 'w-3.5 h-3.5 animate-spin' : 'w-3.5 h-3.5'} />
            Refresh
          </button>
        </div>
      </div>

      {/* 10 Live KPI Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-3.5"
          >
            <p className="text-[11px] text-[#647082] dark:text-slate-400 truncate">{kpi.label}</p>
            <p
              className={cn(
                'font-mono text-2xl font-semibold tabular-nums mt-1',
                kpi.tone === 'emerald'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : kpi.tone === 'blue'
                    ? 'text-[#2563EB] dark:text-blue-400'
                    : kpi.tone === 'amber'
                      ? 'text-amber-600 dark:text-amber-400'
                      : kpi.tone === 'red'
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-[#0B0F19] dark:text-white',
              )}
            >
              {kpi.value.toLocaleString()}
            </p>
          </div>
        ))}
      </div>

      {/* Search & Filter Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative sm:col-span-2 lg:col-span-2">
          <Search className="w-4 h-4 text-[#8A94A3] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, email, organization, or country…"
            className="w-full h-10 pl-9 pr-3 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-[#0F172A] text-xs text-[#0B0F19] dark:text-white placeholder:text-[#8A94A3] dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
          />
        </div>

        <select
          value={dateRange}
          onChange={(e) => setDateRange(e.target.value)}
          className="h-10 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-[#0F172A] px-3 text-xs text-[#0B0F19] dark:text-white"
        >
          <option value="all">All registration dates</option>
          <option value="today">Registered today</option>
          <option value="7d">Last 7 days</option>
          <option value="30d">Last 30 days</option>
          <option value="90d">Last 90 days</option>
        </select>

        <select
          value={countryFilter}
          onChange={(e) => setCountryFilter(e.target.value)}
          className="h-10 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-[#0F172A] px-3 text-xs text-[#0B0F19] dark:text-white"
        >
          <option value="all">All countries</option>
          {countries.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={planFilter}
          onChange={(e) => setPlanFilter(e.target.value)}
          className="h-10 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-[#0F172A] px-3 text-xs text-[#0B0F19] dark:text-white"
        >
          <option value="all">All plans</option>
          <option value="starter">Starter</option>
          <option value="growth">Growth</option>
          <option value="business">Business</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-10 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-[#0F172A] px-3 text-xs text-[#0B0F19] dark:text-white"
        >
          <option value="all">All account statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </select>

        <select
          value={verifiedFilter}
          onChange={(e) => setVerifiedFilter(e.target.value)}
          className="h-10 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-[#0F172A] px-3 text-xs text-[#0B0F19] dark:text-white"
        >
          <option value="all">All verification states</option>
          <option value="verified">Verified only</option>
          <option value="unverified">Unverified only</option>
        </select>

        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="h-10 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-[#0F172A] px-3 text-xs text-[#0B0F19] dark:text-white"
        >
          <option value="all">All roles</option>
          <option value="user">User</option>
          <option value="admin">Admin</option>
        </select>
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Users Table */}
      <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left bg-[#FAFBFD] dark:bg-[#0B1220] text-[#647082] dark:text-slate-400 border-b border-[#ECEFF4] dark:border-slate-800">
                <th className="py-3 px-4 font-medium">User</th>
                <th className="py-3 px-4 font-medium">Provider & Verification</th>
                <th className="py-3 px-4 font-medium">Organization</th>
                <th className="py-3 px-4 font-medium">Plan & Trial</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Last Login</th>
                <th className="py-3 px-4 font-medium text-right">Joined</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEFF4] dark:divide-slate-800">
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[#647082] dark:text-slate-400">
                    Loading registered users…
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[#647082] dark:text-slate-400">
                    No users match your current filters.
                  </td>
                </tr>
              ) : (
                rows.map((u) => (
                  <tr
                    key={u.id}
                    onClick={() => void openDetail(u.id)}
                    className="cursor-pointer hover:bg-[#F7F8FA] dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        {u.photoUrl ? (
                          <img
                            src={u.photoUrl}
                            alt={u.displayName}
                            referrerPolicy="no-referrer"
                            className="w-8 h-8 rounded-md object-cover border border-[#E6E9EF] dark:border-slate-700 shrink-0"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-md bg-[#F1F3F7] dark:bg-slate-800 border border-[#E6E9EF] dark:border-slate-700 flex items-center justify-center text-xs font-semibold text-[#0B0F19] dark:text-white shrink-0">
                            {(u.displayName || u.email).slice(0, 1).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="font-medium text-[#0B0F19] dark:text-white truncate">
                              {u.displayName}
                            </p>
                            {u.role === 'admin' && (
                              <span className="font-mono text-[10px] uppercase tracking-wider text-[#2563EB] dark:text-blue-400">
                                Admin
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[#647082] dark:text-slate-400 truncate">
                            {u.email}
                            {u.country ? ` · ${u.country}` : ''}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="text-[#374151] dark:text-slate-200">{formatProvider(u.authProvider)}</p>
                      <p
                        className={cn(
                          'text-[11px] inline-flex items-center gap-1 mt-0.5',
                          u.emailVerified
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400',
                        )}
                      >
                        {u.emailVerified ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <XCircle className="w-3 h-3" />
                        )}
                        {u.emailVerified ? 'Verified' : 'Unverified'}
                      </p>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="text-[#0B0F19] dark:text-slate-200">
                        {u.primaryBusinessName || '—'}
                      </p>
                      <p className="text-[11px] text-[#647082] dark:text-slate-400">
                        {u.organizationCount} workspace{u.organizationCount === 1 ? '' : 's'}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 capitalize text-[#374151] dark:text-slate-200">
                      <p>{u.planTier}</p>
                      <p className="text-[11px] text-[#647082] dark:text-slate-400">
                        {u.subscriptionStatus.replace(/_/g, ' ')}
                      </p>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={cn(
                          'text-[11px] font-medium capitalize',
                          u.accountStatus === 'active'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400',
                        )}
                      >
                        {u.accountStatus}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right text-[#525D6D] dark:text-slate-300 tabular-nums whitespace-nowrap">
                      {u.lastLoginAt ? formatDate(u.lastLoginAt) : '—'}
                    </td>
                    <td className="py-3.5 px-4 text-right text-[#647082] dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {formatDate(u.createdAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* User Profile Detail Slide-Over */}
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
              <div className="flex items-center gap-3 min-w-0">
                {detail?.user.photoUrl ? (
                  <img
                    src={detail.user.photoUrl}
                    alt={detail.user.displayName}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-lg object-cover border border-[#DCE1EA] dark:border-slate-700 shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-lg bg-[#F1F3F7] dark:bg-slate-800 flex items-center justify-center text-sm font-semibold text-[#0B0F19] dark:text-white shrink-0">
                    {detail ? (detail.user.displayName || detail.user.email).slice(0, 1).toUpperCase() : '?'}
                  </div>
                )}
                <div className="min-w-0">
                  <h3 className="font-display text-lg font-semibold text-[#0B0F19] dark:text-white truncate">
                    {detail?.user.displayName ?? 'Loading user profile…'}
                  </h3>
                  {detail && (
                    <p className="text-xs text-[#647082] dark:text-slate-400 truncate">
                      {detail.user.email} · ID #{detail.user.id} · {formatProvider(detail.user.authProvider)}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label="Close user profile"
                className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-[#525D6D] dark:text-slate-400 hover:bg-[#F1F3F7] dark:hover:bg-slate-800 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Tabs */}
            <div className="px-6 border-b border-[#ECEFF4] dark:border-slate-800 flex items-center gap-5 overflow-x-auto text-xs font-medium">
              {(
                [
                  { id: 'overview', label: 'Overview' },
                  { id: 'access', label: 'Access & Plan' },
                  { id: 'organizations', label: 'Organizations' },
                  { id: 'logins', label: 'Login History' },
                  { id: 'usage', label: 'Usage' },
                  { id: 'support', label: 'Support' },
                  { id: 'audit', label: 'Audit' },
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
                <p className="text-xs text-[#647082] dark:text-slate-400">Loading account details…</p>
              ) : (
                <>
                  {actionMessage && (
                    <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 px-3.5 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                      {actionMessage}
                    </div>
                  )}
                  {actionError && (
                    <div className="rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 px-3.5 py-2 text-xs text-red-700 dark:text-red-300">
                      {actionError}
                    </div>
                  )}

                  {tab === 'overview' && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 gap-3 text-xs">
                        <div className="rounded-lg border border-[#ECEFF4] dark:border-slate-800 p-3.5">
                          <p className="text-[#647082] dark:text-slate-400">Account status</p>
                          <p
                            className={cn(
                              'font-semibold capitalize mt-1',
                              detail.user.accountStatus === 'active'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-red-600 dark:text-red-400',
                            )}
                          >
                            {detail.user.accountStatus}
                          </p>
                        </div>
                        <div className="rounded-lg border border-[#ECEFF4] dark:border-slate-800 p-3.5">
                          <p className="text-[#647082] dark:text-slate-400">Email verification</p>
                          <p className="font-semibold text-[#0B0F19] dark:text-white mt-1">
                            {detail.user.emailVerified ? 'Verified' : 'Unverified'}
                          </p>
                        </div>
                        <div className="rounded-lg border border-[#ECEFF4] dark:border-slate-800 p-3.5">
                          <p className="text-[#647082] dark:text-slate-400">Role</p>
                          <p className="font-semibold text-[#0B0F19] dark:text-white capitalize mt-1">
                            {detail.user.role}
                          </p>
                        </div>
                        <div className="rounded-lg border border-[#ECEFF4] dark:border-slate-800 p-3.5">
                          <p className="text-[#647082] dark:text-slate-400">Country</p>
                          <p className="font-semibold text-[#0B0F19] dark:text-white mt-1">
                            {detail.user.country || 'Not provided'}
                          </p>
                        </div>
                        <div className="rounded-lg border border-[#ECEFF4] dark:border-slate-800 p-3.5">
                          <p className="text-[#647082] dark:text-slate-400">Registered</p>
                          <p className="font-mono text-[#0B0F19] dark:text-white mt-1 tabular-nums text-[11px]">
                            {formatDateTime(detail.user.createdAt)}
                          </p>
                        </div>
                        <div className="rounded-lg border border-[#ECEFF4] dark:border-slate-800 p-3.5">
                          <p className="text-[#647082] dark:text-slate-400">Last login</p>
                          <p className="font-mono text-[#0B0F19] dark:text-white mt-1 tabular-nums text-[11px]">
                            {formatDateTime(detail.user.lastLoginAt)}
                          </p>
                        </div>
                        <div className="rounded-lg border border-[#ECEFF4] dark:border-slate-800 p-3.5">
                          <p className="text-[#647082] dark:text-slate-400">Last active</p>
                          <p className="font-mono text-[#0B0F19] dark:text-white mt-1 tabular-nums text-[11px]">
                            {formatDateTime(detail.user.lastActiveAt)}
                          </p>
                        </div>
                        <div className="rounded-lg border border-[#ECEFF4] dark:border-slate-800 p-3.5">
                          <p className="text-[#647082] dark:text-slate-400">Onboarding</p>
                          <p className="font-semibold text-[#0B0F19] dark:text-white mt-1">
                            {detail.user.onboardingCompleted ? 'Completed' : 'In progress'}
                          </p>
                        </div>
                      </div>

                      <div className="rounded-lg border border-[#ECEFF4] dark:border-slate-800 bg-[#FAFBFD] dark:bg-[#0B1220] p-3.5 flex items-start gap-2.5 text-[11px] text-[#647082] dark:text-slate-400">
                        <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>
                          Credentials and tokens are never stored in the application database or exposed in this dashboard. Authentication reference ID: <span className="font-mono">{detail.user.uid}</span>
                        </span>
                      </div>
                    </div>
                  )}

                  {tab === 'access' && (
                    <div className="space-y-5">
                      <div>
                        <label className="block text-xs font-medium text-[#374151] dark:text-slate-300 mb-1.5">
                          Audit reason (optional)
                        </label>
                        <input
                          value={reason}
                          onChange={(e) => setReason(e.target.value)}
                          placeholder="e.g., Support upgrade, trial extension, or policy review"
                          className="w-full h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs text-[#0B0F19] dark:text-white"
                        />
                      </div>

                      <div className="rounded-xl border border-[#ECEFF4] dark:border-slate-800 p-4 space-y-3">
                        <p className="text-xs font-semibold text-[#0B0F19] dark:text-white">
                          Primary Workspace Plan ({detail.user.primaryBusinessName || 'None'})
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {(['starter', 'growth', 'business'] as const).map((tier) => (
                            <button
                              key={tier}
                              type="button"
                              disabled={mutating || !detail.user.primaryBusinessId || detail.user.planTier === tier}
                              onClick={() =>
                                void updateSubscription(
                                  { planTier: tier },
                                  `Plan updated to ${tier.toUpperCase()}.`,
                                )
                              }
                              className={cn(
                                'h-8 px-3.5 rounded-lg text-xs font-medium capitalize border transition-colors disabled:opacity-50',
                                detail.user.planTier === tier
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
                          Subscription Status
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {(
                            ['trial', 'active', 'expired_trial', 'past_due', 'cancelled'] as const
                          ).map((st) => (
                            <button
                              key={st}
                              type="button"
                              disabled={
                                mutating ||
                                !detail.user.primaryBusinessId ||
                                detail.user.subscriptionStatus === st
                              }
                              onClick={() =>
                                void updateSubscription(
                                  { subscriptionStatus: st },
                                  `Subscription status updated to ${st.replace(/_/g, ' ')}.`,
                                )
                              }
                              className={cn(
                                'h-8 px-3 rounded-lg text-xs font-medium capitalize border transition-colors disabled:opacity-50',
                                detail.user.subscriptionStatus === st
                                  ? 'border-[#2563EB] bg-blue-50 dark:bg-blue-950/60 text-[#2563EB] dark:text-blue-300'
                                  : 'border-[#DCE1EA] dark:border-slate-700 text-[#374151] dark:text-slate-200 hover:bg-[#F7F8FA] dark:hover:bg-slate-800',
                              )}
                            >
                              {st.replace(/_/g, ' ')}
                            </button>
                          ))}
                        </div>
                        <div className="pt-2 flex items-center gap-2">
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
                            disabled={mutating || !detail.user.primaryBusinessId}
                            onClick={() =>
                              void updateSubscription(
                                { extendTrialDays: trialDays },
                                `Extended trial by ${trialDays} days.`,
                              )
                            }
                            className="h-8 px-3.5 rounded-lg bg-[#0B0F19] dark:bg-white text-white dark:text-[#0B0F19] text-xs font-medium disabled:opacity-50"
                          >
                            Extend trial (days)
                          </button>
                        </div>
                      </div>

                      <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/60 dark:bg-amber-950/30 p-4 space-y-3">
                        <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-300">
                          <ShieldAlert className="w-4 h-4" />
                          Account Access Control
                        </div>

                        {isSelectedSelf || detail.user.role === 'admin' ? (
                          <p className="text-[11px] text-amber-800 dark:text-amber-200/80">
                            Super-admin accounts are protected from suspension inside this console.
                          </p>
                        ) : detail.user.accountStatus === 'active' ? (
                          confirmSuspendOpen ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs text-red-700 dark:text-red-300 font-medium">
                                Confirm suspending {detail.user.email}?
                              </span>
                              <button
                                type="button"
                                disabled={mutating}
                                onClick={() => void updateUserStatus('suspended')}
                                className="h-8 px-3 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium disabled:opacity-50"
                              >
                                Yes, suspend
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmSuspendOpen(false)}
                                className="h-8 px-3 rounded-lg border border-[#DCE1EA] dark:border-slate-700 text-xs text-[#374151] dark:text-slate-200"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={mutating}
                              onClick={() => setConfirmSuspendOpen(true)}
                              className="h-8 px-3.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium disabled:opacity-50"
                            >
                              Suspend User Account
                            </button>
                          )
                        ) : (
                          <button
                            type="button"
                            disabled={mutating}
                            onClick={() => void updateUserStatus('active')}
                            className="h-8 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium disabled:opacity-50"
                          >
                            Reactivate User Account
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {tab === 'organizations' && (
                    <div className="space-y-3">
                      {detail.businesses.length === 0 ? (
                        <p className="text-xs text-[#647082] dark:text-slate-400">
                          No organizations created by this user yet.
                        </p>
                      ) : (
                        detail.businesses.map((b) => (
                          <div
                            key={b.id}
                            className="rounded-xl border border-[#ECEFF4] dark:border-slate-800 p-4 text-xs space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-[#0B0F19] dark:text-white">
                                {b.name}
                              </span>
                              <span className="capitalize font-mono text-[11px] text-[#2563EB] dark:text-blue-400">
                                {b.planTier} · {b.subscriptionStatus.replace(/_/g, ' ')}
                              </span>
                            </div>
                            <p className="text-[#647082] dark:text-slate-400">
                              {b.industry} · {b.country} · {b.currency} · Account: {b.accountStatus}
                            </p>
                            <p className="text-[11px] text-[#8A94A3] dark:text-slate-500 tabular-nums">
                              Created {formatDate(b.createdAt)}
                              {b.trialEndsAt ? ` · Trial ends ${formatDate(b.trialEndsAt)}` : ''}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {tab === 'logins' && (
                    <div className="space-y-2.5">
                      {detail.loginHistory.length === 0 ? (
                        <p className="text-xs text-[#647082] dark:text-slate-400">
                          No login events recorded yet for this account.
                        </p>
                      ) : (
                        detail.loginHistory.map((ev) => (
                          <div
                            key={ev.id}
                            className="rounded-lg border border-[#ECEFF4] dark:border-slate-800 p-3.5 text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium text-[#0B0F19] dark:text-white capitalize">
                                {ev.eventType.replace(/_/g, ' ')} · {formatProvider(ev.provider)}
                              </span>
                              <span className="text-[11px] font-mono text-[#647082] dark:text-slate-400 tabular-nums">
                                {formatDateTime(ev.createdAt)}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#647082] dark:text-slate-400 truncate">
                              IP: {ev.ipAddress || '—'} {ev.userAgent ? `· ${ev.userAgent}` : ''}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {tab === 'usage' && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                      {[
                        ['AI Requests (Month)', detail.usage.aiRequestsThisMonth],
                        ['AI Requests (Total)', detail.usage.aiRequestsTotal],
                        ['CRM Contacts', detail.usage.customersCount],
                        ['Finance Entries', detail.usage.transactionsCount],
                        ['Tasks', detail.usage.tasksCount],
                        ['Campaigns', detail.usage.campaignsCount],
                        ['Support Tickets', detail.usage.ticketsCount],
                      ].map(([label, val]) => (
                        <div
                          key={String(label)}
                          className="rounded-lg border border-[#ECEFF4] dark:border-slate-800 p-3.5"
                        >
                          <p className="text-[#647082] dark:text-slate-400">{label}</p>
                          <p className="font-mono text-xl font-semibold text-[#0B0F19] dark:text-white mt-1 tabular-nums">
                            {Number(val).toLocaleString()}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {tab === 'support' && (
                    <div className="space-y-3">
                      {detail.supportHistory.length === 0 ? (
                        <p className="text-xs text-[#647082] dark:text-slate-400">
                          No support tickets recorded across this user&apos;s workspaces.
                        </p>
                      ) : (
                        detail.supportHistory.map((t) => (
                          <div
                            key={t.id}
                            className="rounded-xl border border-[#ECEFF4] dark:border-slate-800 p-3.5 text-xs space-y-1"
                          >
                            <div className="flex justify-between gap-3">
                              <span className="font-medium text-[#0B0F19] dark:text-white">
                                {t.subject}
                              </span>
                              <span className="capitalize text-[#647082] dark:text-slate-400 shrink-0">
                                {t.status}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#647082] dark:text-slate-400">
                              {t.businessName} · {t.customerName} · {formatDate(t.createdAt)}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {tab === 'audit' && (
                    <div className="space-y-2.5">
                      {detail.auditRecords.length === 0 ? (
                        <p className="text-xs text-[#647082] dark:text-slate-400">
                          No audit records linked to this user yet.
                        </p>
                      ) : (
                        detail.auditRecords.map((a) => (
                          <div
                            key={a.id}
                            className="rounded-lg border border-[#ECEFF4] dark:border-slate-800 p-3 text-xs"
                          >
                            <div className="flex justify-between gap-2">
                              <span className="font-medium text-[#0B0F19] dark:text-white">
                                {a.action}
                              </span>
                              <span className="text-[11px] text-[#647082] dark:text-slate-400 tabular-nums">
                                {formatDateTime(a.createdAt)}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#647082] dark:text-slate-400 mt-0.5">
                              {a.actorEmail} · {a.actorType}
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
