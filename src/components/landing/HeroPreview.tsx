import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  BarChart,
  Bar,
  CartesianGrid,
} from 'recharts';
import { ArrowUpRight, CheckCircle2, Clock } from 'lucide-react';
import { cn } from '../../lib/utils';

type PreviewTab = 'overview' | 'customers' | 'finance' | 'recommendations';

const REVENUE_DATA = [
  { month: 'Jul', revenue: 31200, expenses: 19400 },
  { month: 'Aug', revenue: 35800, expenses: 20100 },
  { month: 'Sep', revenue: 38400, expenses: 21800 },
  { month: 'Oct', revenue: 43900, expenses: 22900 },
  { month: 'Nov', revenue: 48200, expenses: 24100 },
  { month: 'Dec', revenue: 54600, expenses: 25600 },
];

const PIPELINE_DATA = [
  { stage: 'Lead', value: 18400 },
  { stage: 'Contacted', value: 26800 },
  { stage: 'Proposal', value: 19200 },
  { stage: 'Won', value: 42600 },
];

const PREVIEW_CUSTOMERS = [
  { name: 'Northside Roasters', contact: 'Elena Morales', stage: 'Active', value: '$18,500', note: 'Renewed quarterly retainer' },
  { name: 'Alder Studio', contact: 'David Chen', stage: 'Proposal', value: '$9,200', note: 'Review scheduled Thu' },
  { name: 'Harbor Dental Care', contact: 'Priya Nair', stage: 'Contacted', value: '$6,400', note: 'Requested automation quote' },
  { name: 'Fieldwork Logistics', contact: 'Marcus Webb', stage: 'Lead', value: '$14,000', note: 'Inbound inquiry 2h ago' },
];

const PREVIEW_TASKS = [
  { title: 'Send revised proposal to Alder Studio', owner: 'Jordan', due: 'Today', done: false },
  { title: 'Review software renewal overlap', owner: 'Sam', due: 'Thu', done: false },
  { title: 'Publish monthly performance summary', owner: 'Elena', due: 'Fri', done: true },
];

const PREVIEW_INSIGHTS = [
  {
    title: 'Software overlap identified (estimate)',
    detail: 'Recurring SaaS spend rose 24% last quarter compared with prior baseline. Auditing duplicate seats may lower monthly overhead.',
    metric: 'Finance',
  },
  {
    title: 'Proposal follow-up window',
    detail: 'Three open proposals have waited longer than 4 days without a touchpoint. A short recap message typically improves close velocity.',
    metric: 'CRM',
  },
  {
    title: 'Weekday service capacity',
    detail: 'Support ticket volume peaks on Monday mornings. Moving automated FAQ replies ahead of triage may reclaim 3–4 hours weekly.',
    metric: 'Operations',
  },
];

const TABS: Array<{ id: PreviewTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'customers', label: 'Customer Activity' },
  { id: 'finance', label: 'Sales & Cash Flow' },
  { id: 'recommendations', label: 'AI Recommendations' },
];

export function HeroPreview({ onLaunch }: { onLaunch: () => void }) {
  const [activeTab, setActiveTab] = useState<PreviewTab>('overview');

  return (
    <div className="relative rounded-2xl border border-[#E2E6EE] bg-white elevation-soft overflow-hidden">
      {/* Subtle window header bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 border-b border-[#ECEFF4] bg-[#FAFBFD]">
        <div className="flex items-center gap-4 min-w-0">
          <span className="font-display text-sm font-semibold text-[#0B0F19] whitespace-nowrap">
            Workspace Preview
          </span>
          <span className="text-xs text-[#6B7685] hidden sm:inline whitespace-nowrap">
            Illustrative sample data · Not live customer records
          </span>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EFF1F6]" role="tablist" aria-label="Dashboard preview tabs">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-all duration-150',
                activeTab === tab.id
                  ? 'bg-white text-[#0B0F19] shadow-[0_1px_2px_rgba(11,15,25,0.08)]'
                  : 'text-[#525D6D] hover:text-[#0B0F19]',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Interactive body */}
      <div className="p-6 md:p-7 min-h-[410px]">
        <AnimatePresence mode="wait">
          {activeTab === 'overview' && (
            <motion.div
              key="overview"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-6"
            >
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 pb-6 border-b border-[#ECEFF4]">
                <div>
                  <p className="text-xs text-[#647082]">Monthly Revenue</p>
                  <p className="mt-1.5 font-mono text-2xl font-semibold text-[#0B0F19] tabular-nums">$54,600</p>
                  <p className="mt-1 text-xs text-[#15803D] tabular-nums">+13.3% vs Nov</p>
                </div>
                <div>
                  <p className="text-xs text-[#647082]">Operational Efficiency</p>
                  <p className="mt-1.5 font-mono text-2xl font-semibold text-[#0B0F19] tabular-nums">53.1%</p>
                  <p className="mt-1 text-xs text-[#525D6D] tabular-nums">Net margin (est.)</p>
                </div>
                <div>
                  <p className="text-xs text-[#647082]">Active Pipeline</p>
                  <p className="mt-1.5 font-mono text-2xl font-semibold text-[#0B0F19] tabular-nums">$48,100</p>
                  <p className="mt-1 text-xs text-[#525D6D]">14 open opportunities</p>
                </div>
                <div>
                  <p className="text-xs text-[#647082]">Business Health Index</p>
                  <p className="mt-1.5 font-mono text-2xl font-semibold text-[#0B0F19] tabular-nums">86 / 100</p>
                  <p className="mt-1 text-xs text-[#2563EB]">Sample composite metric</p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-7 items-stretch">
                <div className="lg:col-span-2 flex flex-col">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h4 className="text-sm font-semibold text-[#0B0F19]">Revenue & Expense Trend</h4>
                      <p className="text-xs text-[#647082]">6-month rolling sample ledger</p>
                    </div>
                    <div className="flex items-center gap-4 text-xs text-[#525D6D]">
                      <span>Revenue</span>
                      <span>·</span>
                      <span className="text-[#8A94A3]">Expenses</span>
                    </div>
                  </div>
                  <div className="h-[220px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={REVENUE_DATA} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                        <defs>
                          <linearGradient id="previewRevGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#2563EB" stopOpacity={0.18} />
                            <stop offset="95%" stopColor="#2563EB" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF1F6" />
                        <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#647082' }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fontSize: 11, fill: '#647082' }} axisLine={false} tickLine={false} tickFormatter={(v) => `$${v / 1000}k`} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#FFFFFF',
                            border: '1px solid #E2E6EE',
                            borderRadius: '10px',
                            fontSize: '12px',
                            boxShadow: '0 8px 24px -10px rgba(11,15,25,0.12)',
                          }}
                          formatter={(value: unknown) => [`$${Number(value).toLocaleString()}`, '']}
                        />
                        <Area type="monotone" dataKey="revenue" name="Revenue" stroke="#2563EB" strokeWidth={2} fill="url(#previewRevGrad)" />
                        <Area type="monotone" dataKey="expenses" name="Expenses" stroke="#94A3B8" strokeWidth={1.75} fill="transparent" strokeDasharray="4 3" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="flex flex-col justify-between border-t lg:border-t-0 lg:border-l border-[#ECEFF4] pt-5 lg:pt-0 lg:pl-6">
                  <div>
                    <h4 className="text-sm font-semibold text-[#0B0F19]">Pending Tasks</h4>
                    <p className="text-xs text-[#647082] mb-4">Priorities surfaced for this week</p>
                    <div className="divide-y divide-[#F0F2F6]">
                      {PREVIEW_TASKS.map((task) => (
                        <div key={task.title} className="py-3 flex items-start gap-2.5">
                          {task.done ? (
                            <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
                          ) : (
                            <Clock className="w-4 h-4 text-[#647082] shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <p className={cn('text-xs font-medium text-[#0B0F19]', task.done && 'line-through text-[#7A8595]')}>
                              {task.title}
                            </p>
                            <p className="text-[11px] text-[#647082] mt-0.5">
                              {task.owner} · Due {task.due}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onLaunch}
                    className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#2563EB] hover:text-[#1D4ED8] transition-colors w-fit"
                  >
                    Open your live workspace
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </motion.div>
          )}

          {activeTab === 'customers' && (
            <motion.div
              key="customers"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            >
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h4 className="text-sm font-semibold text-[#0B0F19]">Recent Customer Activity</h4>
                  <p className="text-xs text-[#647082]">Unified CRM profiles, stage progression, and follow-up context</p>
                </div>
                <span className="text-xs text-[#647082] tabular-nums">4 sample records</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E6E9EF] text-xs font-medium text-[#647082]">
                      <th className="py-2.5 pr-4">Account</th>
                      <th className="py-2.5 pr-4">Primary Contact</th>
                      <th className="py-2.5 pr-4">Stage</th>
                      <th className="py-2.5 pr-4">Latest Activity</th>
                      <th className="py-2.5 text-right">Est. Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F2F6] text-sm">
                    {PREVIEW_CUSTOMERS.map((row) => (
                      <tr key={row.name} className="hover:bg-[#FAFBFD] transition-colors">
                        <td className="py-3.5 pr-4 font-medium text-[#0B0F19] whitespace-nowrap">{row.name}</td>
                        <td className="py-3.5 pr-4 text-[#525D6D] whitespace-nowrap">{row.contact}</td>
                        <td className="py-3.5 pr-4 text-xs font-medium text-[#374151] whitespace-nowrap">{row.stage}</td>
                        <td className="py-3.5 pr-4 text-xs text-[#647082]">{row.note}</td>
                        <td className="py-3.5 text-right font-mono text-xs font-medium text-[#0B0F19] tabular-nums whitespace-nowrap">
                          {row.value}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </motion.div>
          )}

          {activeTab === 'finance' && (
            <motion.div
              key="finance"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-[#0B0F19]">Sales Pipeline & Conversion Breakdown</h4>
                  <p className="text-xs text-[#647082]">Sample dollar volume distributed across deal stages</p>
                </div>
                <span className="text-xs text-[#647082]">Estimates shown for preview only</span>
              </div>
              <div className="h-[260px] w-full pt-2">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={PIPELINE_DATA} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF1F6" />
                    <XAxis dataKey="stage" tick={{ fontSize: 12, fill: '#525D6D' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#647082' }} axisLine={false} tickLine={false} tickFormatter={(v) => `$${v / 1000}k`} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #E2E6EE',
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                      formatter={(value: unknown) => [`$${Number(value).toLocaleString()}`, 'Pipeline Value']}
                    />
                    <Bar dataKey="value" fill="#2563EB" radius={[6, 6, 0, 0]} maxBarSize={68} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </motion.div>
          )}

          {activeTab === 'recommendations' && (
            <motion.div
              key="recommendations"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-4"
            >
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#ECEFF4]">
                <div>
                  <h4 className="text-sm font-semibold text-[#0B0F19]">Example AI-Generated Recommendations</h4>
                  <p className="text-xs text-[#647082]">
                    AI suggestions are estimates to support human judgment, not guaranteed financial advice
                  </p>
                </div>
              </div>
              <div className="divide-y divide-[#ECEFF4]">
                {PREVIEW_INSIGHTS.map((item, idx) => (
                  <div key={item.title} className="py-4 flex items-start justify-between gap-6">
                    <div>
                      <p className="text-xs text-[#647082] mb-1">
                        0{idx + 1}. {item.metric}
                      </p>
                      <h5 className="text-sm font-semibold text-[#0B0F19]">{item.title}</h5>
                      <p className="text-sm text-[#525D6D] mt-1 max-w-2xl leading-relaxed">{item.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
