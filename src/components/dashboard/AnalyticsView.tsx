import React from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
} from 'recharts';
import { Download } from 'lucide-react';
import { Button } from '../ui/primitives';
import { downloadCSV, formatCurrency } from '../../lib/utils';
import type { Business, OverviewPayload } from '../../types';

export function AnalyticsView({
  business,
  overview,
}: {
  business: Business;
  overview: OverviewPayload | null;
}) {
  if (!overview) {
    return <div className="p-10 text-center text-sm text-[#647082]">Loading analytics…</div>;
  }

  const m = overview.metrics;
  const totalTasks = m.pendingTasks + m.completedTasks;
  const taskCompletion = totalTasks > 0 ? Math.round((m.completedTasks / totalTasks) * 100) : 0;

  function exportSummary() {
    downloadCSV(
      `${business.name.toLowerCase().replace(/\s+/g, '-')}-analytics.csv`,
      overview!.monthlySeries.map((row) => ({
        month: row.month,
        revenue: row.revenue,
        expenses: row.expenses,
        net: row.revenue - row.expenses,
        currency: business.currency,
      })),
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-xs text-[#647082]">
          {overview.hasSampleData ? 'Includes sample records · ' : 'Live workspace metrics · '}
          Currency: {business.currency}
        </p>
        <Button variant="secondary" onClick={exportSummary} disabled={overview.monthlySeries.length === 0}>
          <Download className="w-4 h-4" />
          Export Monthly CSV
        </Button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="rounded-xl border border-[#E6E9EF] bg-white p-5">
          <p className="text-xs text-[#647082]">Sales Conversion Rate</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-[#0B0F19] tabular-nums">
            {m.conversionRate}%
          </p>
          <p className="mt-1 text-xs text-[#525D6D] tabular-nums">
            {m.wonCount} won of {m.customerCount} contacts
          </p>
        </div>

        <div className="rounded-xl border border-[#E6E9EF] bg-white p-5">
          <p className="text-xs text-[#647082]">Profit Margin</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-[#0B0F19] tabular-nums">
            {m.profitMargin}%
          </p>
          <p className="mt-1 text-xs text-[#525D6D] tabular-nums">
            Net {formatCurrency(m.netProfitCents, business.currency)}
          </p>
        </div>

        <div className="rounded-xl border border-[#E6E9EF] bg-white p-5">
          <p className="text-xs text-[#647082]">Task Completion</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-[#0B0F19] tabular-nums">
            {taskCompletion}%
          </p>
          <p className="mt-1 text-xs text-[#525D6D] tabular-nums">
            {m.completedTasks} of {totalTasks} completed
          </p>
        </div>

        <div className="rounded-xl border border-[#E6E9EF] bg-white p-5">
          <p className="text-xs text-[#647082]">Escalated Tickets</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-[#0B0F19] tabular-nums">
            {m.escalatedTickets}
          </p>
          <p className="mt-1 text-xs text-[#525D6D] tabular-nums">
            {m.openTickets} open total
          </p>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-[#E6E9EF] bg-white p-6">
          <h3 className="text-sm font-semibold text-[#0B0F19]">Cash Flow Trend</h3>
          <p className="text-xs text-[#647082] mb-4">Revenue, expenses, and net difference over time</p>
          {overview.monthlySeries.length === 0 ? (
            <div className="h-[260px] flex items-center justify-center text-sm text-[#647082]">
              No financial data recorded yet.
            </div>
          ) : (
            <div className="h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={overview.monthlySeries.map((r) => ({ ...r, net: r.revenue - r.expenses }))}
                  margin={{ top: 8, right: 12, left: -10, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF1F6" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#647082' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#647082' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#fff', border: '1px solid #E2E6EE', borderRadius: '10px', fontSize: '12px' }}
                  />
                  <Line type="monotone" dataKey="revenue" name="Revenue" stroke="#2563EB" strokeWidth={2} dot={{ r: 3 }} />
                  <Line type="monotone" dataKey="expenses" name="Expenses" stroke="#94A3B8" strokeWidth={1.75} dot={{ r: 2 }} />
                  <Line type="monotone" dataKey="net" name="Net Profit" stroke="#15803D" strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#E6E9EF] bg-white p-6">
          <h3 className="text-sm font-semibold text-[#0B0F19]">CRM Opportunity Count by Stage</h3>
          <p className="text-xs text-[#647082] mb-4">Distribution across your sales funnel</p>
          {m.customerCount === 0 ? (
            <div className="h-[260px] flex items-center justify-center text-sm text-[#647082]">
              No CRM contacts recorded yet.
            </div>
          ) : (
            <div className="h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={overview.pipelineByStage.map((s) => ({
                    stage: s.stage.charAt(0).toUpperCase() + s.stage.slice(1),
                    count: s.count,
                  }))}
                  margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF1F6" />
                  <XAxis dataKey="stage" tick={{ fontSize: 11, fill: '#647082' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#647082' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#fff', border: '1px solid #E2E6EE', borderRadius: '10px', fontSize: '12px' }}
                  />
                  <Bar dataKey="count" name="Contacts" fill="#6D28D9" radius={[5, 5, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Expense Breakdown Table */}
      <div className="rounded-xl border border-[#E6E9EF] bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-[#ECEFF4]">
          <h3 className="text-sm font-semibold text-[#0B0F19]">Top Expense Categories</h3>
        </div>
        {overview.expenseBreakdown.length === 0 ? (
          <p className="p-8 text-sm text-[#647082]">No expense categories to display yet.</p>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#ECEFF4] bg-[#FAFBFD] text-xs font-medium text-[#647082]">
                <th className="py-2.5 px-6">Category</th>
                <th className="py-2.5 px-6 text-right">Total Spent</th>
                <th className="py-2.5 px-6 text-right">Share of Expenses</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F2F6] text-sm">
              {overview.expenseBreakdown.map((row) => {
                const share =
                  m.totalExpenseCents > 0
                    ? Math.round((row.amount * 100 * 100) / m.totalExpenseCents)
                    : 0;
                return (
                  <tr key={row.category}>
                    <td className="py-3 px-6 text-[#0B0F19]">{row.category}</td>
                    <td className="py-3 px-6 text-right font-mono text-xs tabular-nums text-[#0B0F19]">
                      {formatCurrency(Math.round(row.amount * 100), business.currency)}
                    </td>
                    <td className="py-3 px-6 text-right font-mono text-xs tabular-nums text-[#525D6D]">
                      {share}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
