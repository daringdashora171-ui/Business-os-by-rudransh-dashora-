import React from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
} from 'recharts';
import { ArrowUpRight, Database, Loader2, Trash2 } from 'lucide-react';
import { Button } from '../ui/primitives';
import { formatCompactCurrency, formatCurrency, formatDate } from '../../lib/utils';
import type { Business, DashboardSection, OverviewPayload } from '../../types';

export function OverviewView({
  business,
  overview,
  aiMonthlyLimit,
  loading,
  seeding,
  onSeedSample,
  onClearSample,
  onNavigate,
}: {
  business: Business;
  overview: OverviewPayload | null;
  aiMonthlyLimit: number;
  loading: boolean;
  seeding: boolean;
  onSeedSample: () => void;
  onClearSample: () => void;
  onNavigate: (section: DashboardSection) => void;
}) {
  if (loading || !overview) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-[132px] rounded-lg bg-[#14171E] border border-[#222733]" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 h-80 rounded-lg bg-[#14171E] border border-[#222733]" />
          <div className="h-80 rounded-lg bg-[#14171E] border border-[#222733]" />
        </div>
      </div>
    );
  }

  const m = overview.metrics;
  const isEmpty =
    m.customerCount === 0 &&
    m.totalRevenueCents === 0 &&
    m.totalExpenseCents === 0 &&
    m.pendingTasks === 0 &&
    m.completedTasks === 0 &&
    m.openTickets === 0;

  const latestPeriod = overview.monthlySeries[overview.monthlySeries.length - 1]?.month;

  return (
    <div className="space-y-6">
      {/* Sample Data Banner / Empty Onboarding */}
      {isEmpty ? (
        <div className="rounded-lg border border-[#222733] bg-[#14171E] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bos-v2-metric">
          <div>
            <h3 className="text-base font-semibold text-white">Your workspace is ready</h3>
            <p className="text-sm text-[#7E8696] mt-1 max-w-xl">
              Start by adding real customers and transactions, or load clearly labeled sample records to explore charts and AI insights right away.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Button variant="secondary" onClick={onSeedSample} disabled={seeding}>
              {seeding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Database className="w-4 h-4" />}
              Load Sample Data
            </Button>
            <Button onClick={() => onNavigate('crm')}>Add First Customer</Button>
          </div>
        </div>
      ) : overview.hasSampleData ? (
        <div className="rounded-lg border border-[#222733] bg-[#14171E] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#7E8696]">
            This workspace currently includes <span className="font-semibold text-white">sample data</span> labeled in each module so you can test charts and AI tools before adding live records.
          </p>
          <button
            type="button"
            onClick={onClearSample}
            disabled={seeding}
            className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.06em] text-red-400 hover:text-red-300 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Remove sample rows
          </button>
        </div>
      ) : null}

      {/* Top 4 Stat Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-lg border border-[#222733] bg-[#14171E] px-[22px] py-5 flex flex-col justify-between bos-v2-metric">
          <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#7E8696]">
            Total Revenue
          </span>
          <p className="mt-2.5 mb-1.5 text-[2.1rem] leading-none font-bold tracking-[-0.04em] text-white tabular-nums">
            {formatCurrency(m.totalRevenueCents, business.currency)}
          </p>
          <span className="font-mono text-[10.5px] text-[#7E8696] tabular-nums">
            Expenses {formatCompactCurrency(m.totalExpenseCents, business.currency)}
          </span>
        </div>

        <div className="rounded-lg border border-[#222733] bg-[#14171E] px-[22px] py-5 flex flex-col justify-between bos-v2-metric">
          <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#7E8696]">
            Net Profit (Ledger)
          </span>
          <p className="mt-2.5 mb-1.5 text-[2.1rem] leading-none font-bold tracking-[-0.04em] text-white tabular-nums">
            {formatCurrency(m.netProfitCents, business.currency)}
          </p>
          <span
            className={`font-mono text-[10.5px] tabular-nums ${
              m.profitMargin >= 0 ? 'text-[#10B981]' : 'text-red-400'
            }`}
          >
            Margin {m.profitMargin}%
          </span>
        </div>

        <div className="rounded-lg border border-[#222733] bg-[#14171E] px-[22px] py-5 flex flex-col justify-between bos-v2-metric">
          <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#7E8696]">
            CRM Pipeline
          </span>
          <p className="mt-2.5 mb-1.5 text-[2.1rem] leading-none font-bold tracking-[-0.04em] text-white tabular-nums">
            {formatCurrency(m.pipelineValueCents, business.currency)}
          </p>
          <span className="font-mono text-[10.5px] text-[#7E8696] tabular-nums">
            {m.customerCount} contacts · {m.conversionRate}% won
          </span>
        </div>

        <div className="rounded-lg border border-[#222733] bg-[#14171E] px-[22px] py-5 flex flex-col justify-between bos-v2-metric">
          <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#7E8696]">
            Monthly AI Allowance
          </span>
          <p className="mt-2.5 mb-1.5 text-[2.1rem] leading-none font-bold tracking-[-0.04em] text-white tabular-nums">
            {m.aiUsedThisMonth} / {aiMonthlyLimit}
          </p>
          <span className="font-mono text-[10.5px] text-[#7E8696] tabular-nums">
            {m.pendingTasks} open tasks · {m.openTickets} open tickets
          </span>
        </div>
      </div>

      {/* Analytics Row: Revenue Chart (2fr) + Pipeline by Stage (1fr) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 rounded-lg border border-[#222733] bg-[#14171E] p-6 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <h3 className="text-[15px] font-semibold text-white">Revenue vs. Expenses</h3>
              <p className="font-mono text-[11px] text-[#7E8696] mt-1">
                Monthly totals logged in {business.currency}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('finance')}
              className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.06em] text-[#2563EB] hover:text-blue-400 transition-colors whitespace-nowrap"
            >
              Open ledger
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {overview.monthlySeries.length === 0 ? (
            <div className="h-[240px] flex items-center justify-center rounded-md border border-dashed border-[#222733] bg-black/15 font-mono text-xs text-[#7E8696]">
              Add transactions to visualize monthly trends.
            </div>
          ) : (
            <>
              <div className="h-[230px]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={overview.monthlySeries} margin={{ top: 10, right: 8, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="v2GridBlue" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#2563EB" stopOpacity={0.35} />
                        <stop offset="100%" stopColor="#2563EB" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#1E232E" />
                    <XAxis
                      dataKey="month"
                      tick={{ fontSize: 10.5, fill: '#7E8696', fontFamily: 'Space Mono, monospace' }}
                      axisLine={{ stroke: '#252A36' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 10.5, fill: '#7E8696', fontFamily: 'Space Mono, monospace' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#1B202B',
                        border: '1px solid #343C4E',
                        borderRadius: '6px',
                        fontSize: '12px',
                        fontFamily: 'Space Mono, monospace',
                        color: '#EDEFF5',
                      }}
                      itemStyle={{ color: '#EDEFF5' }}
                      labelStyle={{ color: '#7E8696', marginBottom: '4px' }}
                      formatter={(val: unknown) => [Number(val).toLocaleString(), '']}
                    />
                    <Area
                      type="monotone"
                      dataKey="revenue"
                      name="Revenue"
                      stroke="#2563EB"
                      strokeWidth={2.5}
                      fill="url(#v2GridBlue)"
                      activeDot={{ r: 5, fill: '#2563EB', stroke: '#FFFFFF', strokeWidth: 1.5 }}
                    />
                    <Area
                      type="monotone"
                      dataKey="expenses"
                      name="Expenses"
                      stroke="#6B7685"
                      strokeWidth={1.5}
                      fill="transparent"
                      strokeDasharray="4 4"
                      activeDot={{ r: 4, fill: '#14171E', stroke: '#94A3B8', strokeWidth: 1.5 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-3 pt-2 border-t border-[#1E232E] flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px] text-[#7E8696] tabular-nums">
                <span>0 {business.currency}</span>
                <span>
                  {latestPeriod ? `${latestPeriod} · ` : ''}REV {formatCompactCurrency(m.totalRevenueCents, business.currency)} · EXP{' '}
                  {formatCompactCurrency(m.totalExpenseCents, business.currency)}
                </span>
                <span>{formatCompactCurrency(m.totalRevenueCents, business.currency)}</span>
              </div>
            </>
          )}
        </div>

        <div className="rounded-lg border border-[#222733] bg-[#14171E] p-6 flex flex-col">
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <h3 className="text-[15px] font-semibold text-white">Pipeline by Stage</h3>
              <p className="font-mono text-[11px] text-[#7E8696] mt-1">
                Active CRM opportunity value
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('crm')}
              className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.06em] text-[#2563EB] hover:text-blue-400 transition-colors whitespace-nowrap"
            >
              CRM
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {m.customerCount === 0 ? (
            <div className="flex-1 min-h-[220px] flex items-center justify-center rounded-md border border-dashed border-[#222733] bg-black/15 font-mono text-xs text-[#7E8696] px-4 text-center">
              No CRM opportunities yet.
            </div>
          ) : (
            <div className="flex-1 min-h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={overview.pipelineByStage.map((s) => ({
                    stage: s.stage.charAt(0).toUpperCase() + s.stage.slice(1),
                    value: s.valueCents / 100,
                  }))}
                  margin={{ top: 8, right: 6, left: -18, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#1E232E" />
                  <XAxis
                    dataKey="stage"
                    tick={{ fontSize: 10.5, fill: '#7E8696', fontFamily: 'Space Mono, monospace' }}
                    axisLine={{ stroke: '#252A36' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 10.5, fill: '#7E8696', fontFamily: 'Space Mono, monospace' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#1B202B',
                      border: '1px solid #343C4E',
                      borderRadius: '6px',
                      fontSize: '12px',
                      fontFamily: 'Space Mono, monospace',
                      color: '#EDEFF5',
                    }}
                    formatter={(val: unknown) => [Number(val).toLocaleString(), 'Value']}
                  />
                  <Bar dataKey="value" fill="#2563EB" radius={[4, 4, 0, 0]} maxBarSize={42} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Lower Split Row: Upcoming Tasks & Support Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-lg border border-[#222733] bg-[#14171E] px-6 py-5 min-h-[172px] flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-[15px] font-semibold text-white">Upcoming Tasks</h3>
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#2563EB] hover:text-blue-400 transition-colors"
            >
              View all
            </button>
          </div>
          {overview.upcomingTasks.length === 0 ? (
            <p className="font-mono text-xs text-[#7E8696]">No pending tasks right now.</p>
          ) : (
            <div className="divide-y divide-[#222733]">
              {overview.upcomingTasks.map((t) => (
                <div key={t.id} className="py-2.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#EDEFF5] truncate">{t.title}</p>
                    <p className="font-mono text-[10.5px] text-[#7E8696] mt-0.5">
                      {t.assignee} · {t.priority}
                      {t.isSample ? ' · Sample' : ''}
                    </p>
                  </div>
                  <span className="font-mono text-[11px] text-[#7E8696] tabular-nums shrink-0">
                    {t.dueDate ? formatDate(t.dueDate) : 'No date'}
                  </span>
                </div>
              ))}
            </div>
          )}
          <div className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#7E8696]">
            {m.pendingTasks === 0 ? 'Queue · Idle' : `${m.pendingTasks} open · ${m.completedTasks} done`}
          </div>
        </div>

        <div className="rounded-lg border border-[#222733] bg-[#14171E] px-6 py-5 min-h-[172px] flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-[15px] font-semibold text-white">Recent Support Tickets</h3>
            <button
              type="button"
              onClick={() => onNavigate('support')}
              className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#2563EB] hover:text-blue-400 transition-colors"
            >
              Open inbox
            </button>
          </div>
          {overview.recentTickets.length === 0 ? (
            <p className="font-mono text-xs text-[#7E8696]">No support tickets logged yet.</p>
          ) : (
            <div className="divide-y divide-[#222733]">
              {overview.recentTickets.map((ticket) => (
                <div key={ticket.id} className="py-2.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#EDEFF5] truncate">{ticket.subject}</p>
                    <p className="font-mono text-[10.5px] text-[#7E8696] mt-0.5">
                      {ticket.customerName} · {ticket.status}
                      {ticket.isSample ? ' · Sample' : ''}
                    </p>
                  </div>
                  <span className="font-mono text-[10.5px] uppercase text-[#7E8696] shrink-0">
                    {ticket.priority}
                  </span>
                </div>
              ))}
            </div>
          )}
          <div className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#7E8696]">
            {m.openTickets === 0 ? 'Tickets · Clear' : `${m.openTickets} open · ${m.escalatedTickets} escalated`}
          </div>
        </div>
      </div>
    </div>
  );
}
