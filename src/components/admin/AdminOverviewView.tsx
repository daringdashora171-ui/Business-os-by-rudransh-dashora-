import React from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  ArrowUpRight,
  Database,
  RefreshCw,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { formatCurrency } from '../../lib/utils';
import type { AdminOverviewPayload, AdminSection } from '../../types';

function KpiCard({
  label,
  value,
  sub,
  tone = 'default',
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: 'default' | 'positive' | 'warn';
}) {
  return (
    <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 flex flex-col justify-between gap-2">
      <p className="text-xs font-medium text-[#525D6D] dark:text-slate-400">{label}</p>
      <div>
        <p
          className={
            tone === 'warn'
              ? 'font-mono text-2xl font-semibold tracking-tight tabular-nums text-amber-600 dark:text-amber-400'
              : tone === 'positive'
                ? 'font-mono text-2xl font-semibold tracking-tight tabular-nums text-emerald-600 dark:text-emerald-400'
                : 'font-mono text-2xl font-semibold tracking-tight tabular-nums text-[#0B0F19] dark:text-white'
          }
        >
          {value}
        </p>
        {sub ? (
          <p className="mt-1 text-[11px] text-[#647082] dark:text-slate-400 tabular-nums">{sub}</p>
        ) : null}
      </div>
    </div>
  );
}

function formatUptime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export function AdminOverviewView({
  overview,
  loading,
  onRefresh,
  onNavigate,
  isDark,
}: {
  overview: AdminOverviewPayload | null;
  loading: boolean;
  onRefresh: () => void;
  onNavigate: (section: AdminSection) => void;
  isDark: boolean;
}) {
  if (loading && !overview) {
    return (
      <div className="py-20 text-center text-sm text-[#647082] dark:text-slate-400">
        Loading real-time platform telemetry from PostgreSQL…
      </div>
    );
  }

  if (!overview) {
    return (
      <div className="rounded-xl border border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/40 p-6 text-sm text-red-700 dark:text-red-300">
        Unable to load platform overview. Click refresh to try again.
      </div>
    );
  }

  const { kpis, health } = overview;
  const gridColor = isDark ? '#1E293B' : '#ECEFF4';
  const tickColor = isDark ? '#94A3B8' : '#647082';
  const tooltipStyle = {
    backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
    borderColor: isDark ? '#334155' : '#DCE1EA',
    color: isDark ? '#F1F5F9' : '#0B0F19',
    borderRadius: '10px',
    fontSize: '12px',
  };

  return (
    <div className="space-y-6">
      {/* Top Action Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#0B0F19] dark:text-white">
            Global Platform Overview
          </h2>
          <p className="text-xs text-[#647082] dark:text-slate-400 mt-0.5 tabular-nums">
            Live database metrics · Last checked {new Date(health.checkedAt).toLocaleTimeString()}
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="h-9 px-3.5 inline-flex items-center gap-2 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-[#0B0F19] dark:text-slate-100 hover:bg-[#F7F8FA] dark:hover:bg-slate-800 transition-colors self-start sm:self-auto"
        >
          <RefreshCw className={loading ? 'w-3.5 h-3.5 animate-spin' : 'w-3.5 h-3.5'} />
          Refresh metrics
        </button>
      </div>

      {/* Primary Revenue & Growth KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard
          label="Monthly Recurring Revenue"
          value={formatCurrency(kpis.mrrCents)}
          sub={`ARR ${formatCurrency(kpis.arrCents)}`}
          tone="positive"
        />
        <KpiCard
          label="Collected Payments"
          value={formatCurrency(kpis.collectedRevenueCents)}
          sub={`30d ${formatCurrency(kpis.collectedThisMonthCents)} · 7d ${formatCurrency(kpis.collectedThisWeekCents)}`}
        />
        <KpiCard
          label="Registered Users"
          value={kpis.totalUsers.toLocaleString()}
          sub={`+${kpis.registrationsToday} today · +${kpis.registrationsWeek} 7d · +${kpis.registrationsMonth} 30d`}
        />
        <KpiCard
          label="Registered Businesses"
          value={kpis.totalBusinesses.toLocaleString()}
          sub={`${kpis.activeBusinesses} active · ${kpis.suspendedBusinesses} suspended`}
        />
      </div>

      {/* Secondary Lifecycle & Risk KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard
          label="Active Subscriptions"
          value={kpis.activeSubscriptions.toLocaleString()}
          sub={`Conversion ${kpis.conversionRate}% · Churn ${kpis.churnRate}%`}
        />
        <KpiCard
          label="Trials & Cancellations"
          value={kpis.trialUsers.toLocaleString()}
          sub={`${kpis.expiredTrials} expired · ${kpis.cancelledSubscriptions} cancelled · ${kpis.pastDueSubscriptions} past due`}
        />
        <KpiCard
          label="Pending / Failed / Refunded"
          value={formatCurrency(kpis.failedPaymentsCents)}
          sub={`${kpis.failedPaymentsCount} failed · ${formatCurrency(kpis.refundsCents)} refunded · ${formatCurrency(kpis.pendingRevenueCents)} pending`}
          tone={kpis.failedPaymentsCount > 0 ? 'warn' : 'default'}
        />
        <KpiCard
          label="AI Usage & Platform Errors"
          value={kpis.aiRequestsThisMonth.toLocaleString()}
          sub={`AI requests this month · ${kpis.errorsLast24h} errors (24h)`}
          tone={kpis.errorsLast24h > 0 ? 'warn' : 'default'}
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-[#0B0F19] dark:text-white">
                Registrations (Last 14 Days)
              </h3>
              <p className="text-[11px] text-[#647082] dark:text-slate-400">
                Daily new users and business workspaces created
              </p>
            </div>
          </div>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={overview.registrationSeries} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="regUsersGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2563EB" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="#2563EB" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="regBizGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#7C3AED" stopOpacity={0.22} />
                    <stop offset="100%" stopColor="#7C3AED" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: tickColor }} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: tickColor }} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Area type="monotone" dataKey="users" name="Users" stroke="#2563EB" strokeWidth={2} fill="url(#regUsersGrad)" />
                <Area type="monotone" dataKey="businesses" name="Businesses" stroke="#7C3AED" strokeWidth={2} fill="url(#regBizGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Plan Distribution */}
        <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5">
          <h3 className="text-sm font-semibold text-[#0B0F19] dark:text-white">
            Plan Distribution
          </h3>
          <p className="text-[11px] text-[#647082] dark:text-slate-400 mb-4">
            Workspaces grouped by subscription tier
          </p>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={overview.planDistribution} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="plan" tick={{ fontSize: 11, fill: tickColor }} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: tickColor }} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="count" name="Businesses" fill="#2563EB" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Feature Usage + Countries + System Health */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5">
          <h3 className="text-sm font-semibold text-[#0B0F19] dark:text-white mb-1">
            Most Popular Features
          </h3>
          <p className="text-[11px] text-[#647082] dark:text-slate-400 mb-4">
            Actual records persisted across all workspaces
          </p>
          <div className="space-y-3">
            {overview.featureUsage.map((f) => {
              const max = Math.max(...overview.featureUsage.map((x) => x.records), 1);
              const pct = Math.round((f.records / max) * 100);
              return (
                <div key={f.feature}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[#374151] dark:text-slate-200 font-medium">{f.feature}</span>
                    <span className="font-mono text-[#647082] dark:text-slate-400 tabular-nums">
                      {f.records.toLocaleString()}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#ECEFF4] dark:bg-slate-800 overflow-hidden">
                    <div className="h-full rounded-full bg-[#2563EB]" style={{ width: `${Math.max(pct, f.records > 0 ? 4 : 0)}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5">
          <h3 className="text-sm font-semibold text-[#0B0F19] dark:text-white mb-1">
            Geography Distribution
          </h3>
          <p className="text-[11px] text-[#647082] dark:text-slate-400 mb-4">
            Registered workspaces by country
          </p>
          {overview.countryDistribution.length === 0 ? (
            <p className="text-xs text-[#647082] dark:text-slate-400">No geographic data yet.</p>
          ) : (
            <div className="divide-y divide-[#ECEFF4] dark:divide-slate-800">
              {overview.countryDistribution.map((c) => (
                <div key={c.country} className="py-2.5 flex items-center justify-between text-xs">
                  <span className="text-[#374151] dark:text-slate-200">{c.country}</span>
                  <span className="font-mono text-[#0B0F19] dark:text-white tabular-nums">{c.count}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-[#0B0F19] dark:text-white">
                Server & Database Health
              </h3>
              <span
                className={
                  health.status === 'healthy'
                    ? 'text-[11px] font-medium text-emerald-600 dark:text-emerald-400'
                    : 'text-[11px] font-medium text-amber-600 dark:text-amber-400'
                }
              >
                {health.status === 'healthy' ? 'Healthy' : 'Degraded'}
              </span>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-[#525D6D] dark:text-slate-400">
                  <Database className="w-3.5 h-3.5" /> PostgreSQL Ping
                </span>
                <span className="font-mono text-[#0B0F19] dark:text-white tabular-nums">
                  {health.databaseLatencyMs} ms
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-[#525D6D] dark:text-slate-400">
                  <Server className="w-3.5 h-3.5" /> Server Uptime
                </span>
                <span className="font-mono text-[#0B0F19] dark:text-white tabular-nums">
                  {formatUptime(health.uptimeSeconds)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#525D6D] dark:text-slate-400">Heap Memory</span>
                <span className="font-mono text-[#0B0F19] dark:text-white tabular-nums">
                  {health.memoryUsedMb} MB
                </span>
              </div>
              <div className="pt-3 border-t border-[#ECEFF4] dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[#525D6D] dark:text-slate-400">Gemini AI Key</span>
                  <span className="font-mono text-[11px] text-[#0B0F19] dark:text-slate-200">
                    {health.aiConfigured ? 'Configured' : 'Missing'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#525D6D] dark:text-slate-400">Stripe</span>
                  <span className="font-mono text-[11px] text-[#0B0F19] dark:text-slate-200">
                    {health.stripeConfigured ? 'Configured' : 'Not configured'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#525D6D] dark:text-slate-400">Razorpay</span>
                  <span className="font-mono text-[11px] text-[#0B0F19] dark:text-slate-200">
                    {health.razorpayConfigured ? 'Configured' : 'Not configured'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('security')}
            className="mt-4 pt-3 border-t border-[#ECEFF4] dark:border-slate-800 flex items-center justify-between text-xs font-medium text-[#2563EB] dark:text-blue-400 hover:underline"
          >
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" /> Inspect Security & Audit Logs
            </span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Top Businesses + Recent Billing + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-[#0B0F19] dark:text-white">
              Most Active Businesses
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('businesses')}
              className="text-xs font-medium text-[#2563EB] dark:text-blue-400 hover:underline"
            >
              View all
            </button>
          </div>
          {overview.topBusinesses.length === 0 ? (
            <p className="text-xs text-[#647082] dark:text-slate-400 py-4">No businesses registered yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-[#647082] dark:text-slate-400 border-b border-[#ECEFF4] dark:border-slate-800">
                    <th className="pb-2 font-medium">Business</th>
                    <th className="pb-2 font-medium">Plan</th>
                    <th className="pb-2 font-medium text-right">Records</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEFF4] dark:divide-slate-800">
                  {overview.topBusinesses.map((b) => (
                    <tr key={b.id}>
                      <td className="py-2.5 pr-3">
                        <p className="font-medium text-[#0B0F19] dark:text-white">{b.name}</p>
                        <p className="text-[11px] text-[#647082] dark:text-slate-400">
                          {b.industry} · {b.country}
                        </p>
                      </td>
                      <td className="py-2.5 pr-3 capitalize text-[#374151] dark:text-slate-300">
                        {b.planTier} · {b.subscriptionStatus.replace('_', ' ')}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-[#0B0F19] dark:text-white">
                        {b.activityCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-[#0B0F19] dark:text-white">
              Recent Activity & Billing Events
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('billing')}
              className="text-xs font-medium text-[#2563EB] dark:text-blue-400 hover:underline"
            >
              Billing ledger
            </button>
          </div>
          <div className="space-y-3 max-h-[260px] overflow-y-auto pr-1">
            {overview.recentBillingEvents.slice(0, 4).map((ev) => (
              <div
                key={`be-${ev.id}`}
                className="flex items-start justify-between gap-3 text-xs pb-2.5 border-b border-[#ECEFF4] dark:border-slate-800 last:border-b-0"
              >
                <div className="min-w-0">
                  <p className="font-medium text-[#0B0F19] dark:text-white truncate">
                    {ev.eventType.replace(/_/g, ' ')} · {ev.provider}
                  </p>
                  <p className="text-[11px] text-[#647082] dark:text-slate-400 truncate">
                    {ev.businessName || ev.planTier} · {ev.settlementStatus}
                  </p>
                </div>
                <span className="font-mono tabular-nums text-[#0B0F19] dark:text-white shrink-0">
                  {formatCurrency(ev.amountCents, ev.currency)}
                </span>
              </div>
            ))}

            {overview.recentActivity.slice(0, 5).map((log) => (
              <div
                key={`al-${log.id}`}
                className="flex items-start justify-between gap-3 text-xs pb-2.5 border-b border-[#ECEFF4] dark:border-slate-800 last:border-b-0"
              >
                <div className="min-w-0">
                  <p className="font-medium text-[#374151] dark:text-slate-200 truncate">
                    {log.action}
                  </p>
                  <p className="text-[11px] text-[#647082] dark:text-slate-400 truncate">
                    {log.actorEmail} · {log.actorType}
                  </p>
                </div>
                <span className="text-[11px] text-[#647082] dark:text-slate-400 shrink-0 tabular-nums">
                  {new Date(log.createdAt).toLocaleDateString()}
                </span>
              </div>
            ))}

            {overview.recentActivity.length === 0 && overview.recentBillingEvents.length === 0 && (
              <p className="text-xs text-[#647082] dark:text-slate-400 py-4">
                No recent admin or billing events recorded yet.
              </p>
            )}
          </div>

          {overview.recentErrors.length > 0 && (
            <div className="mt-4 pt-3 border-t border-[#ECEFF4] dark:border-slate-800 flex items-center gap-2 text-xs text-amber-600 dark:text-amber-400">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{overview.recentErrors.length} recent error(s) logged.</span>
              <button
                type="button"
                onClick={() => onNavigate('security')}
                className="underline font-medium ml-auto"
              >
                Review
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
