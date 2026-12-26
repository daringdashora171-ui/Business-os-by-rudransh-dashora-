import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowUpRight,
  Calculator,
  CheckCircle2,
  Coins,
  Info,
  Landmark,
  Loader2,
  PiggyBank,
  Plus,
  Shield,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { Button, Dialog, Input, Label, Select, Textarea } from '../ui/primitives';
import { authFetch } from '../../lib/firebase';
import { cn, formatCompactCurrency, formatCurrency, formatDate } from '../../lib/utils';
import type {
  Business,
  InvestmentPlanRecord,
  OverviewPayload,
  SavingsGoalCategory,
  SavingsGoalRecord,
} from '../../types';

type ActiveTab = 'goals' | 'calculator' | 'planner';
type RiskProfile = 'conservative' | 'balanced' | 'growth';

const CATEGORY_META: Record<
  SavingsGoalCategory,
  { label: string; color: string; defaultReturnPct: number }
> = {
  emergency: { label: 'Emergency Reserve', color: '#2563EB', defaultReturnPct: 4.5 },
  tax: { label: 'Tax Reserve', color: '#64748B', defaultReturnPct: 4.0 },
  fixed_deposit: { label: 'Fixed Deposit / CD', color: '#0F766E', defaultReturnPct: 6.5 },
  sip_mutual_fund: { label: 'Mutual Fund / SIP', color: '#4F46E5', defaultReturnPct: 11.0 },
  bonds: { label: 'Bonds / T-Bills', color: '#0369A1', defaultReturnPct: 6.0 },
  equipment: { label: 'Equipment Upgrade', color: '#B45309', defaultReturnPct: 4.5 },
  expansion: { label: 'Expansion Fund', color: '#7C3AED', defaultReturnPct: 8.5 },
  other: { label: 'General Savings', color: '#475569', defaultReturnPct: 5.0 },
};

const RISK_MIXES: Record<
  RiskProfile,
  {
    label: string;
    subtitle: string;
    expectedReturnPct: number;
    buckets: Array<{ name: string; pct: number; color: string; note: string }>;
  }
> = {
  conservative: {
    label: 'Conservative',
    subtitle: 'Capital protection & high liquidity',
    expectedReturnPct: 6,
    buckets: [
      { name: 'Liquid / Emergency Cash', pct: 45, color: '#2563EB', note: 'High-yield savings, Sweep FD, Liquid funds' },
      { name: 'Fixed Income / T-Bills', pct: 40, color: '#0F766E', note: 'Fixed deposits, CDs, government bonds' },
      { name: 'Broad Index Funds', pct: 15, color: '#4F46E5', note: 'Diversified low-cost equity index ETFs/SIP' },
    ],
  },
  balanced: {
    label: 'Balanced',
    subtitle: 'Steady compounding with buffer',
    expectedReturnPct: 9,
    buckets: [
      { name: 'Liquid / Emergency Cash', pct: 25, color: '#2563EB', note: '3–6 month operating runway' },
      { name: 'Fixed Income / Debt', pct: 35, color: '#0F766E', note: 'FD ladder, corporate/govt debt funds' },
      { name: 'Broad Index Funds', pct: 40, color: '#4F46E5', note: 'Long-term diversified SIP/ETFs' },
    ],
  },
  growth: {
    label: 'Growth',
    subtitle: 'Long-horizon wealth building',
    expectedReturnPct: 12,
    buckets: [
      { name: 'Liquid / Emergency Cash', pct: 15, color: '#2563EB', note: 'Essential short-term cash buffer' },
      { name: 'Fixed Income / Debt', pct: 20, color: '#0F766E', note: 'Stability & tax reserve bucket' },
      { name: 'Broad Index Funds', pct: 65, color: '#4F46E5', note: 'Diversified equity index compounding' },
    ],
  },
};

const STARTER_GOALS: Array<{
  name: string;
  category: SavingsGoalCategory;
  targetMultiplier: number;
  defaultTarget: number;
  expectedReturnPct: number;
  notes: string;
}> = [
  {
    name: 'Emergency Operating Reserve',
    category: 'emergency',
    targetMultiplier: 3,
    defaultTarget: 15000,
    expectedReturnPct: 4.5,
    notes: 'Keep 3–6 months of core expenses liquid and immediately accessible.',
  },
  {
    name: 'Quarterly Tax Buffer',
    category: 'tax',
    targetMultiplier: 1,
    defaultTarget: 5000,
    expectedReturnPct: 4.0,
    notes: 'Set aside estimated taxes monthly so deadlines never strain cash flow.',
  },
  {
    name: 'Long-Term Index SIP',
    category: 'sip_mutual_fund',
    targetMultiplier: 6,
    defaultTarget: 25000,
    expectedReturnPct: 11.0,
    notes: 'Automated monthly compounding into diversified low-cost index funds.',
  },
];

const ALLOCATION_COLORS = ['#2563EB', '#0F766E', '#4F46E5', '#B45309', '#64748B', '#7C3AED'];

function estimateMonthsToGoal(current: number, target: number, monthly: number, annualPct: number): number | null {
  if (current >= target) return 0;
  if (monthly <= 0 && annualPct <= 0) return null;
  const r = annualPct / 100 / 12;
  let balance = current;
  for (let m = 1; m <= 600; m += 1) {
    balance = balance * (1 + r) + monthly;
    if (balance >= target) return m;
  }
  return null;
}

function formatHorizonLabel(months: number): string {
  if (months === 0) return 'Reached';
  if (months < 12) return `${months} mo`;
  const years = Math.floor(months / 12);
  const rem = months % 12;
  return rem > 0 ? `${years}y ${rem}m` : `${years} yr${years > 1 ? 's' : ''}`;
}

export function InvestmentsView({
  business,
  overview,
  onQuotaChange,
}: {
  business: Business;
  overview: OverviewPayload | null;
  onQuotaChange: (used: number, limit: number) => void;
}) {
  const [activeTab, setActiveTab] = useState<ActiveTab>('goals');
  const [goals, setGoals] = useState<SavingsGoalRecord[]>([]);
  const [plans, setPlans] = useState<InvestmentPlanRecord[]>([]);
  const [loadingGoals, setLoadingGoals] = useState(true);
  const [loadingPlans, setLoadingPlans] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Goal create/edit modal state
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoalRecord | null>(null);
  const [savingGoal, setSavingGoal] = useState(false);
  const [goalForm, setGoalForm] = useState({
    name: '',
    category: 'emergency' as SavingsGoalCategory,
    targetAmount: '',
    currentAmount: '0',
    monthlyContribution: '',
    expectedReturnPct: '5.5',
    targetDate: '',
    notes: '',
  });

  // Quick deposit modal state
  const [depositGoal, setDepositGoal] = useState<SavingsGoalRecord | null>(null);
  const [depositAmount, setDepositAmount] = useState('');
  const [depositing, setDepositing] = useState(false);

  // Compound growth calculator state
  const defaultBaseAmount = business.currency === 'INR' ? 50000 : 2000;
  const defaultMonthlyAmount = business.currency === 'INR' ? 15000 : 500;
  const [calcInitial, setCalcInitial] = useState(defaultBaseAmount);
  const [calcMonthly, setCalcMonthly] = useState(defaultMonthlyAmount);
  const [calcRate, setCalcRate] = useState(9);
  const [calcYears, setCalcYears] = useState(5);
  const [adjustInflation, setAdjustInflation] = useState(false);
  const [explorerRisk, setExplorerRisk] = useState<RiskProfile>('balanced');

  // AI Investment Planner state
  const suggestedSurplus =
    overview && overview.metrics.netProfitCents > 0
      ? Math.max(100, Math.round((overview.metrics.netProfitCents / 100) * 0.2))
      : defaultMonthlyAmount;
  const [plannerMonthly, setPlannerMonthly] = useState(String(suggestedSurplus));
  const [plannerRisk, setPlannerRisk] = useState<RiskProfile>('balanced');
  const [plannerHorizonMonths, setPlannerHorizonMonths] = useState(36);
  const [plannerGoalText, setPlannerGoalText] = useState('');
  const [plannerLang, setPlannerLang] = useState<'en-US' | 'hi-IN'>('en-US');
  const [generatingPlan, setGeneratingPlan] = useState(false);
  const [selectedPlanId, setSelectedPlanId] = useState<number | null>(null);

  useEffect(() => {
    setCalcInitial(business.currency === 'INR' ? 50000 : 2000);
    setCalcMonthly(business.currency === 'INR' ? 15000 : 500);
  }, [business.currency]);

  async function loadGoals() {
    setLoadingGoals(true);
    try {
      const res = await authFetch(`/api/businesses/${business.id}/savings-goals`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to load savings goals.');
      setGoals(data.goals ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load savings goals.');
    } finally {
      setLoadingGoals(false);
    }
  }

  async function loadPlans() {
    setLoadingPlans(true);
    try {
      const res = await authFetch(`/api/businesses/${business.id}/investment-plans`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to load investment plans.');
      const list = (data.plans ?? []) as InvestmentPlanRecord[];
      setPlans(list);
      if (list.length > 0 && !selectedPlanId) {
        setSelectedPlanId(list[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load investment plans.');
    } finally {
      setLoadingPlans(false);
    }
  }

  useEffect(() => {
    setSelectedPlanId(null);
    loadGoals();
    loadPlans();
  }, [business.id]);

  const kpis = useMemo(() => {
    const totalSavedCents = goals.reduce((s, g) => s + g.currentAmountCents, 0);
    const totalTargetCents = goals.reduce((s, g) => s + g.targetAmountCents, 0);
    const totalMonthlyCents = goals.reduce((s, g) => s + g.monthlyContributionCents, 0);
    const overallProgress = totalTargetCents > 0 ? Math.min(100, Math.round((totalSavedCents / totalTargetCents) * 100)) : 0;
    return { totalSavedCents, totalTargetCents, totalMonthlyCents, overallProgress };
  }, [goals]);

  const projection = useMemo(() => {
    const principal = Math.max(0, Number(calcInitial) || 0);
    const monthly = Math.max(0, Number(calcMonthly) || 0);
    const annualPct = Math.max(0, Math.min(30, Number(calcRate) || 0));
    const years = Math.max(1, Math.min(30, Math.round(Number(calcYears) || 1)));
    const effectiveAnnualPct = adjustInflation ? ((1 + annualPct / 100) / 1.05 - 1) * 100 : annualPct;
    const r = effectiveAnnualPct / 100 / 12;

    const points: Array<{ year: string; invested: number; value: number; gains: number }> = [
      { year: 'Now', invested: Math.round(principal), value: Math.round(principal), gains: 0 },
    ];

    let balance = principal;
    let totalInvested = principal;
    for (let y = 1; y <= years; y += 1) {
      for (let m = 0; m < 12; m += 1) {
        balance = balance * (1 + r) + monthly;
        totalInvested += monthly;
      }
      points.push({
        year: `Yr ${y}`,
        invested: Math.round(totalInvested),
        value: Math.round(balance),
        gains: Math.round(balance - totalInvested),
      });
    }

    const last = points[points.length - 1];
    return {
      points,
      totalInvested: last.invested,
      finalValue: last.value,
      estimatedReturns: last.gains,
      multiple: last.invested > 0 ? last.value / last.invested : 1,
    };
  }, [calcInitial, calcMonthly, calcRate, calcYears, adjustInflation]);

  const activePlan = useMemo(
    () => plans.find((p) => p.id === selectedPlanId) ?? plans[0] ?? null,
    [plans, selectedPlanId],
  );

  function openNewGoalModal(preset?: {
    name?: string;
    category?: SavingsGoalCategory;
    targetAmount?: string;
    currentAmount?: string;
    monthlyContribution?: string;
    expectedReturnPct?: string;
    notes?: string;
  }) {
    setEditingGoal(null);
    setError(null);
    setNotice(null);
    setGoalForm({
      name: preset?.name ?? '',
      category: preset?.category ?? 'emergency',
      targetAmount: preset?.targetAmount ?? '',
      currentAmount: preset?.currentAmount ?? '0',
      monthlyContribution: preset?.monthlyContribution ?? '',
      expectedReturnPct: preset?.expectedReturnPct ?? '5.5',
      targetDate: '',
      notes: preset?.notes ?? '',
    });
    setGoalModalOpen(true);
  }

  function openEditGoalModal(goal: SavingsGoalRecord) {
    setEditingGoal(goal);
    setError(null);
    setNotice(null);
    setGoalForm({
      name: goal.name,
      category: goal.category,
      targetAmount: String(goal.targetAmountCents / 100),
      currentAmount: String(goal.currentAmountCents / 100),
      monthlyContribution: String(goal.monthlyContributionCents / 100),
      expectedReturnPct: String(goal.expectedReturnBps / 100),
      targetDate: goal.targetDate,
      notes: goal.notes,
    });
    setGoalModalOpen(true);
  }

  async function handleSaveGoal(e: React.FormEvent) {
    e.preventDefault();
    const targetCents = Math.round(Number(goalForm.targetAmount) * 100);
    const currentCents = Math.round((Number(goalForm.currentAmount) || 0) * 100);
    const monthlyCents = Math.round((Number(goalForm.monthlyContribution) || 0) * 100);
    const expectedReturnBps = Math.max(0, Math.min(3000, Math.round((Number(goalForm.expectedReturnPct) || 0) * 100)));

    if (!goalForm.name.trim()) {
      setError('Enter a name for this savings or investment goal.');
      return;
    }
    if (!Number.isFinite(targetCents) || targetCents <= 0) {
      setError('Target amount must be greater than 0.');
      return;
    }

    setSavingGoal(true);
    setError(null);
    setNotice(null);
    try {
      const payload = {
        name: goalForm.name.trim(),
        category: goalForm.category,
        targetAmountCents: targetCents,
        currentAmountCents: Math.max(0, currentCents),
        monthlyContributionCents: Math.max(0, monthlyCents),
        expectedReturnBps,
        targetDate: goalForm.targetDate,
        notes: goalForm.notes.trim(),
      };
      const url = editingGoal
        ? `/api/businesses/${business.id}/savings-goals/${editingGoal.id}`
        : `/api/businesses/${business.id}/savings-goals`;
      const res = await authFetch(url, {
        method: editingGoal ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to save goal.');

      if (editingGoal) {
        setGoals((prev) => prev.map((g) => (g.id === editingGoal.id ? data.goal : g)));
        setNotice('Savings goal updated.');
      } else {
        setGoals((prev) => [data.goal, ...prev]);
        setNotice('New savings goal created.');
      }
      setGoalModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save goal.');
    } finally {
      setSavingGoal(false);
    }
  }

  async function handleQuickDeposit(e: React.FormEvent) {
    e.preventDefault();
    if (!depositGoal) return;
    const addAmountCents = Math.round(Number(depositAmount) * 100);
    if (!Number.isFinite(addAmountCents) || addAmountCents <= 0) {
      setError('Enter a valid deposit amount greater than 0.');
      return;
    }
    setDepositing(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch(`/api/businesses/${business.id}/savings-goals/${depositGoal.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ addAmountCents }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to record deposit.');
      setGoals((prev) => prev.map((g) => (g.id === depositGoal.id ? data.goal : g)));
      setNotice(`Added ${formatCurrency(addAmountCents, business.currency)} to "${depositGoal.name}".`);
      setDepositGoal(null);
      setDepositAmount('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record deposit.');
    } finally {
      setDepositing(false);
    }
  }

  async function handleDeleteGoal(id: number) {
    try {
      const res = await authFetch(`/api/businesses/${business.id}/savings-goals/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        setError('Unable to delete goal.');
        return;
      }
      setGoals((prev) => prev.filter((g) => g.id !== id));
    } catch {
      setError('Unable to delete goal.');
    }
  }

  async function handleGeneratePlan(e: React.FormEvent) {
    e.preventDefault();
    const monthlyAmountCents = Math.round(Number(plannerMonthly) * 100);
    if (!Number.isFinite(monthlyAmountCents) || monthlyAmountCents <= 0) {
      setError('Enter a monthly amount greater than 0 to generate a plan.');
      return;
    }
    setGeneratingPlan(true);
    setError(null);
    setNotice(null);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 45_000);
    try {
      const res = await authFetch(`/api/businesses/${business.id}/ai/investment-plan`, {
        method: 'POST',
        body: JSON.stringify({
          monthlyAmountCents,
          riskProfile: plannerRisk,
          horizonMonths: plannerHorizonMonths,
          goalSummary: plannerGoalText.trim(),
          language: plannerLang,
        }),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || `Unable to generate investment plan (status ${res.status}).`);
        return;
      }
      if (!data.plan) {
        setError('Server returned an unexpected response.');
        return;
      }
      setPlans((prev) => [data.plan, ...prev]);
      setSelectedPlanId(data.plan.id);
      setNotice(
        plannerLang === 'hi-IN'
          ? 'बचत और निवेश योजना तैयार कर के सेव कर ली गई है।'
          : 'Savings & investment plan generated and saved.',
      );
      if (data.quota) onQuotaChange(data.quota.used, data.quota.limit);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('Plan generation timed out. Please try again.');
      } else {
        setError(err instanceof Error ? err.message : 'Unable to reach the AI planner.');
      }
    } finally {
      window.clearTimeout(timer);
      setGeneratingPlan(false);
    }
  }

  async function handleDeletePlan(id: number) {
    try {
      const res = await authFetch(`/api/businesses/${business.id}/investment-plans/${id}`, { method: 'DELETE' });
      if (!res.ok) return;
      setPlans((prev) => {
        const next = prev.filter((p) => p.id !== id);
        if (selectedPlanId === id) {
          setSelectedPlanId(next[0]?.id ?? null);
        }
        return next;
      });
    } catch {
      setError('Unable to delete saved plan.');
    }
  }

  return (
    <div className="space-y-6">
      {/* Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-[#E6E9EF] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs text-[#647082]">Total Saved & Invested</p>
            <PiggyBank className="w-4 h-4 text-[#0F766E]" />
          </div>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-[#0B0F19] tabular-nums">
            {formatCurrency(kpis.totalSavedCents, business.currency)}
          </p>
          <p className="mt-1 text-[11px] text-[#647082] tabular-nums">
            Across {goals.length} active {goals.length === 1 ? 'goal' : 'goals'}
          </p>
        </div>

        <div className="rounded-xl border border-[#E6E9EF] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs text-[#647082]">Combined Target</p>
            <Target className="w-4 h-4 text-[#2563EB]" />
          </div>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-[#0B0F19] tabular-nums">
            {formatCurrency(kpis.totalTargetCents, business.currency)}
          </p>
          <div className="mt-2 h-1.5 w-full rounded-full bg-[#EFF1F6] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#2563EB] transition-all duration-300"
              style={{ width: `${kpis.overallProgress}%` }}
            />
          </div>
        </div>

        <div className="rounded-xl border border-[#E6E9EF] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs text-[#647082]">Monthly Allocation</p>
            <Coins className="w-4 h-4 text-[#4F46E5]" />
          </div>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-[#0B0F19] tabular-nums">
            {formatCurrency(kpis.totalMonthlyCents, business.currency)}
          </p>
          <p className="mt-1 text-[11px] text-[#647082] tabular-nums">
            {formatCurrency(kpis.totalMonthlyCents * 12, business.currency)} / year
          </p>
        </div>

        <div className="rounded-xl border border-[#E6E9EF] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs text-[#647082]">Workspace Net Profit</p>
            <TrendingUp className="w-4 h-4 text-[#15803D]" />
          </div>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-[#0B0F19] tabular-nums">
            {formatCurrency(overview?.metrics.netProfitCents ?? 0, business.currency)}
          </p>
          <p className="mt-1 text-[11px] text-[#647082] tabular-nums">
            Margin: {overview?.metrics.profitMargin ?? 0}% · Live from Finance
          </p>
        </div>
      </div>

      {/* Subtle Educational Disclaimer */}
      <div className="flex items-start gap-2.5 rounded-xl border border-[#DCE1EA] bg-[#FAFBFD] px-4 py-3 text-xs text-[#525D6D]">
        <Info className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
        <p>
          Projections, allocation mixes, and AI-generated plans are for educational and planning estimates only—they do
          not constitute licensed financial, investment, or tax advice. Review decisions with a qualified advisor.
        </p>
      </div>

      {/* Navigation Tabs & Primary Action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EFF1F6]">
          <button
            type="button"
            onClick={() => setActiveTab('goals')}
            className={cn(
              'px-3.5 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors',
              activeTab === 'goals'
                ? 'bg-white text-[#0B0F19] shadow-[0_1px_2px_rgba(11,15,25,0.08)]'
                : 'text-[#525D6D] hover:text-[#0B0F19]',
            )}
          >
            <Target className="w-3.5 h-3.5" />
            Goals & Reserves
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('calculator')}
            className={cn(
              'px-3.5 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors',
              activeTab === 'calculator'
                ? 'bg-white text-[#0B0F19] shadow-[0_1px_2px_rgba(11,15,25,0.08)]'
                : 'text-[#525D6D] hover:text-[#0B0F19]',
            )}
          >
            <Calculator className="w-3.5 h-3.5" />
            Growth Calculator
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('planner')}
            className={cn(
              'px-3.5 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors',
              activeTab === 'planner'
                ? 'bg-white text-[#0B0F19] shadow-[0_1px_2px_rgba(11,15,25,0.08)]'
                : 'text-[#525D6D] hover:text-[#0B0F19]',
            )}
          >
            <Sparkles className="w-3.5 h-3.5" />
            AI Strategy Planner
          </button>
        </div>

        <Button onClick={() => openNewGoalModal()}>
          <Plus className="w-4 h-4" />
          New Goal
        </Button>
      </div>

      {error ? (
        <div className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-4 py-2.5 text-xs text-[#991B1B]">
          {error}
        </div>
      ) : null}

      {notice ? (
        <div className="rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] px-4 py-2.5 text-xs text-[#065F46]">
          {notice}
        </div>
      ) : null}

      {/* TAB 1: GOALS & RESERVES */}
      {activeTab === 'goals' && (
        <div className="space-y-6">
          {loadingGoals ? (
            <div className="rounded-xl border border-[#E6E9EF] bg-white p-12 text-center text-sm text-[#647082]">
              Loading savings goals…
            </div>
          ) : goals.length === 0 ? (
            <div className="rounded-xl border border-[#E6E9EF] bg-white p-8 space-y-6">
              <div className="max-w-lg">
                <h3 className="text-base font-semibold text-[#0B0F19]">Start building reserves & investments</h3>
                <p className="text-sm text-[#647082] mt-1">
                  Track emergency cash, tax reserves, fixed deposits, and recurring index investments in one place.
                  Pick a starter template below or create a custom goal.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {STARTER_GOALS.map((tpl) => {
                  const base = business.currency === 'INR' ? tpl.defaultTarget * 10 : tpl.defaultTarget;
                  return (
                    <div
                      key={tpl.name}
                      className="rounded-xl border border-[#ECEFF4] bg-[#FAFBFD] p-5 flex flex-col justify-between gap-4"
                    >
                      <div>
                        <p className="text-[11px] font-medium text-[#647082]">
                          {CATEGORY_META[tpl.category].label} · ~{tpl.expectedReturnPct}% est.
                        </p>
                        <h4 className="text-sm font-semibold text-[#0B0F19] mt-1">{tpl.name}</h4>
                        <p className="text-xs text-[#525D6D] mt-1.5 leading-relaxed">{tpl.notes}</p>
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          openNewGoalModal({
                            name: tpl.name,
                            category: tpl.category,
                            targetAmount: String(base),
                            monthlyContribution: String(Math.round(base / 12)),
                            expectedReturnPct: String(tpl.expectedReturnPct),
                            notes: tpl.notes,
                          })
                        }
                      >
                        Use template
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {goals.map((goal) => {
                const meta = CATEGORY_META[goal.category] ?? CATEGORY_META.other;
                const pct =
                  goal.targetAmountCents > 0
                    ? Math.min(100, Math.round((goal.currentAmountCents / goal.targetAmountCents) * 100))
                    : 0;
                const etaMonths = estimateMonthsToGoal(
                  goal.currentAmountCents / 100,
                  goal.targetAmountCents / 100,
                  goal.monthlyContributionCents / 100,
                  goal.expectedReturnBps / 100,
                );
                return (
                  <div
                    key={goal.id}
                    className="rounded-xl border border-[#E6E9EF] bg-white p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[11px] font-medium text-[#647082] flex items-center gap-1.5">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: meta.color }}
                            />
                            {meta.label}
                          </p>
                          <h4 className="text-base font-semibold text-[#0B0F19] mt-0.5 truncate">{goal.name}</h4>
                        </div>
                        <span className="font-mono text-xs font-semibold text-[#0B0F19] tabular-nums">{pct}%</span>
                      </div>

                      <div>
                        <div className="h-2 w-full rounded-full bg-[#EFF1F6] overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{ width: `${pct}%`, backgroundColor: meta.color }}
                          />
                        </div>
                        <div className="flex items-center justify-between mt-2 text-xs text-[#525D6D] font-mono tabular-nums">
                          <span>{formatCurrency(goal.currentAmountCents, business.currency)} saved</span>
                          <span>Goal: {formatCurrency(goal.targetAmountCents, business.currency)}</span>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#F0F2F6] text-xs">
                        <div>
                          <p className="text-[11px] text-[#647082]">Monthly</p>
                          <p className="font-mono font-medium text-[#0B0F19] tabular-nums mt-0.5">
                            {formatCurrency(goal.monthlyContributionCents, business.currency)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-[#647082]">Est. Return</p>
                          <p className="font-mono font-medium text-[#0B0F19] tabular-nums mt-0.5">
                            {(goal.expectedReturnBps / 100).toFixed(1)}% / yr
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-[#647082]">Projected ETA</p>
                          <p className="font-mono font-medium text-[#0B0F19] tabular-nums mt-0.5">
                            {etaMonths === null ? '—' : formatHorizonLabel(etaMonths)}
                          </p>
                        </div>
                      </div>

                      {goal.notes ? (
                        <p className="text-xs text-[#647082] leading-relaxed">{goal.notes}</p>
                      ) : null}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F0F2F6]">
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="accent"
                          onClick={() => {
                            setDepositGoal(goal);
                            setDepositAmount(
                              goal.monthlyContributionCents > 0 ? String(goal.monthlyContributionCents / 100) : '',
                            );
                          }}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add Funds
                        </Button>
                        <Button type="button" size="sm" variant="secondary" onClick={() => openEditGoalModal(goal)}>
                          Edit
                        </Button>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteGoal(goal.id)}
                        aria-label={`Delete ${goal.name}`}
                        className="h-8 w-8 inline-flex items-center justify-center rounded-md text-[#647082] hover:text-[#DC2626] hover:bg-[#FEF2F2]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Quick Allocation Guide Card */}
          <div className="rounded-xl border border-[#E6E9EF] bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <div>
                <h3 className="text-sm font-semibold text-[#0B0F19]">Suggested Allocation Reference</h3>
                <p className="text-xs text-[#647082] mt-0.5">
                  Explore typical mixes across liquidity, fixed income, and diversified growth.
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EFF1F6]">
                {(['conservative', 'balanced', 'growth'] as RiskProfile[]).map((risk) => (
                  <button
                    key={risk}
                    type="button"
                    onClick={() => setExplorerRisk(risk)}
                    className={cn(
                      'px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors',
                      explorerRisk === risk ? 'bg-white text-[#0B0F19] shadow-[0_1px_2px_rgba(11,15,25,0.08)]' : 'text-[#525D6D]',
                    )}
                  >
                    {risk}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
              <div className="md:col-span-4 h-[190px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={RISK_MIXES[explorerRisk].buckets}
                      dataKey="pct"
                      nameKey="name"
                      innerRadius={52}
                      outerRadius={80}
                      paddingAngle={2}
                    >
                      {RISK_MIXES[explorerRisk].buckets.map((b) => (
                        <Cell key={b.name} fill={b.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#fff',
                        border: '1px solid #E2E6EE',
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                      formatter={(val: unknown) => [`${val}%`, 'Allocation']}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="md:col-span-8 space-y-3">
                <p className="text-xs text-[#525D6D]">
                  <strong className="text-[#0B0F19]">{RISK_MIXES[explorerRisk].label}:</strong>{' '}
                  {RISK_MIXES[explorerRisk].subtitle} · Est. long-run blend ~
                  {RISK_MIXES[explorerRisk].expectedReturnPct}% / yr.
                </p>
                <div className="space-y-2.5">
                  {RISK_MIXES[explorerRisk].buckets.map((b) => (
                    <div key={b.name} className="flex items-start justify-between gap-4">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-sm mt-1 shrink-0"
                          style={{ backgroundColor: b.color }}
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#0B0F19]">{b.name}</p>
                          <p className="text-xs text-[#647082]">{b.note}</p>
                        </div>
                      </div>
                      <span className="font-mono text-sm font-semibold text-[#0B0F19] tabular-nums shrink-0">
                        {b.pct}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: COMPOUND GROWTH CALCULATOR */}
      {activeTab === 'calculator' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Controls */}
          <div className="lg:col-span-4 rounded-xl border border-[#E6E9EF] bg-white p-6 space-y-5">
            <div>
              <h3 className="text-base font-semibold text-[#0B0F19]">Savings & SIP Growth Calculator</h3>
              <p className="text-xs text-[#647082] mt-1">
                Model compounding across savings accounts, fixed deposits, or recurring index investments.
              </p>
            </div>

            <div>
              <Label htmlFor="calc-initial">Initial deposit ({business.currency})</Label>
              <Input
                id="calc-initial"
                type="number"
                min="0"
                step="100"
                value={calcInitial}
                onChange={(e) => setCalcInitial(Math.max(0, Number(e.target.value) || 0))}
              />
            </div>

            <div>
              <Label htmlFor="calc-monthly">Monthly contribution ({business.currency})</Label>
              <Input
                id="calc-monthly"
                type="number"
                min="0"
                step="50"
                value={calcMonthly}
                onChange={(e) => setCalcMonthly(Math.max(0, Number(e.target.value) || 0))}
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <Label htmlFor="calc-rate" className="mb-0">Expected annual return</Label>
                <span className="font-mono text-xs font-semibold text-[#2563EB] tabular-nums">{calcRate}%</span>
              </div>
              <input
                id="calc-rate"
                type="range"
                min={2}
                max={18}
                step={0.5}
                value={calcRate}
                onChange={(e) => setCalcRate(Number(e.target.value))}
                className="w-full accent-[#2563EB]"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {[
                  { label: 'FD / HYSA (6%)', rate: 6 },
                  { label: 'Balanced (9%)', rate: 9 },
                  { label: 'Index SIP (12%)', rate: 12 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setCalcRate(preset.rate)}
                    className={cn(
                      'px-2 py-1 rounded-md border text-[11px] font-medium transition-colors',
                      calcRate === preset.rate
                        ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8]'
                        : 'border-[#E6E9EF] bg-[#FAFBFD] text-[#525D6D] hover:text-[#0B0F19]',
                    )}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <Label htmlFor="calc-years" className="mb-0">Time horizon</Label>
                <span className="font-mono text-xs font-semibold text-[#0B0F19] tabular-nums">
                  {calcYears} {calcYears === 1 ? 'year' : 'years'}
                </span>
              </div>
              <input
                id="calc-years"
                type="range"
                min={1}
                max={25}
                step={1}
                value={calcYears}
                onChange={(e) => setCalcYears(Number(e.target.value))}
                className="w-full accent-[#0B0F19]"
              />
            </div>

            <label className="flex items-center gap-2.5 text-xs text-[#374151] cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={adjustInflation}
                onChange={(e) => setAdjustInflation(e.target.checked)}
                className="rounded border-[#DCE1EA] accent-[#2563EB]"
              />
              Adjust for ~5% annual inflation (real value)
            </label>

            <Button
              type="button"
              variant="secondary"
              className="w-full"
              onClick={() =>
                openNewGoalModal({
                  name: `${calcYears}-Year ${calcRate >= 10 ? 'Growth SIP' : calcRate >= 7.5 ? 'Balanced Fund' : 'Savings Reserve'}`,
                  category: calcRate >= 10 ? 'sip_mutual_fund' : calcRate >= 7.5 ? 'expansion' : 'fixed_deposit',
                  targetAmount: String(projection.finalValue),
                  currentAmount: String(calcInitial),
                  monthlyContribution: String(calcMonthly),
                  expectedReturnPct: String(calcRate),
                  notes: `Projected from calculator (${calcYears} yrs at ${calcRate}% expected annual return).`,
                })
              }
            >
              Save Projection as Goal
            </Button>
          </div>

          {/* Projection Output & Chart */}
          <div className="lg:col-span-8 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-xl border border-[#E6E9EF] bg-white p-5">
                <p className="text-xs text-[#647082]">Total Contributed</p>
                <p className="mt-1.5 font-mono text-xl font-semibold text-[#0B0F19] tabular-nums">
                  {formatCurrency(projection.totalInvested * 100, business.currency)}
                </p>
              </div>
              <div className="rounded-xl border border-[#E6E9EF] bg-white p-5">
                <p className="text-xs text-[#647082]">
                  Est. Compounding Gains {adjustInflation ? '(real)' : ''}
                </p>
                <p className="mt-1.5 font-mono text-xl font-semibold text-[#15803D] tabular-nums">
                  +{formatCurrency(projection.estimatedReturns * 100, business.currency)}
                </p>
              </div>
              <div className="rounded-xl border border-[#E6E9EF] bg-white p-5">
                <p className="text-xs text-[#647082]">Projected Value</p>
                <p className="mt-1.5 font-mono text-xl font-semibold text-[#2563EB] tabular-nums">
                  {formatCurrency(projection.finalValue * 100, business.currency)}
                </p>
                <p className="mt-0.5 text-[11px] text-[#647082] tabular-nums">
                  {projection.multiple.toFixed(2)}x total contributed
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-[#E6E9EF] bg-white p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h4 className="text-sm font-semibold text-[#0B0F19]">Projected Growth Curve</h4>
                  <p className="text-xs text-[#647082]">
                    {adjustInflation ? 'Inflation-adjusted purchasing power' : 'Nominal compounded estimate'} ({business.currency})
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs text-[#525D6D]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#2563EB]" />
                    Projected Value
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#94A3B8]" />
                    Total Contributed
                  </span>
                </div>
              </div>
              <div className="h-[310px]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={projection.points} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                    <defs>
                      <linearGradient id="invValueGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2563EB" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#2563EB" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF1F6" />
                    <XAxis dataKey="year" tick={{ fontSize: 11, fill: '#647082' }} axisLine={false} tickLine={false} />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#647082' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v: number) => formatCompactCurrency(v * 100, business.currency)}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#fff',
                        border: '1px solid #E2E6EE',
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                      formatter={(val: unknown, name: unknown) => [
                        formatCurrency(Number(val) * 100, business.currency),
                        name === 'value' ? 'Projected Value' : 'Total Contributed',
                      ]}
                    />
                    <Area
                      type="monotone"
                      dataKey="invested"
                      stroke="#94A3B8"
                      strokeWidth={2}
                      fill="#F1F5F9"
                      fillOpacity={0.7}
                    />
                    <Area
                      type="monotone"
                      dataKey="value"
                      stroke="#2563EB"
                      strokeWidth={2.5}
                      fill="url(#invValueGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: AI SAVINGS & INVESTMENT PLANNER */}
      {activeTab === 'planner' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Input Form */}
          <form
            onSubmit={handleGeneratePlan}
            className="lg:col-span-4 rounded-xl border border-[#E6E9EF] bg-white p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-[#0B0F19]">AI Strategy Planner</h3>
                <p className="text-xs text-[#647082] mt-0.5">
                  Uses {business.name}&apos;s live revenue, expenses &amp; currency ({business.currency}).
                </p>
              </div>
              <div className="flex items-center rounded-md border border-[#DCE1EA] overflow-hidden shrink-0">
                <button
                  type="button"
                  onClick={() => setPlannerLang('en-US')}
                  className={cn(
                    'px-2 py-1 text-[11px] font-medium',
                    plannerLang === 'en-US' ? 'bg-[#0B0F19] text-white' : 'bg-white text-[#525D6D]',
                  )}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setPlannerLang('hi-IN')}
                  className={cn(
                    'px-2 py-1 text-[11px] font-medium',
                    plannerLang === 'hi-IN' ? 'bg-[#0B0F19] text-white' : 'bg-white text-[#525D6D]',
                  )}
                >
                  हिंदी
                </button>
              </div>
            </div>

            <div>
              <Label htmlFor="pln-monthly">Monthly surplus to invest ({business.currency}) *</Label>
              <Input
                id="pln-monthly"
                type="number"
                required
                min="1"
                step="1"
                value={plannerMonthly}
                onChange={(e) => setPlannerMonthly(e.target.value)}
              />
            </div>

            <div>
              <Label htmlFor="pln-risk">Risk comfort</Label>
              <Select
                id="pln-risk"
                value={plannerRisk}
                onChange={(e) => setPlannerRisk(e.target.value as RiskProfile)}
              >
                <option value="conservative">Conservative — safety &amp; liquidity first</option>
                <option value="balanced">Balanced — reserve + steady compounding</option>
                <option value="growth">Growth — longer horizon, higher upside</option>
              </Select>
            </div>

            <div>
              <Label htmlFor="pln-horizon">Time horizon</Label>
              <Select
                id="pln-horizon"
                value={String(plannerHorizonMonths)}
                onChange={(e) => setPlannerHorizonMonths(Number(e.target.value))}
              >
                <option value="6">6 months (short-term reserve)</option>
                <option value="12">1 year</option>
                <option value="36">3 years</option>
                <option value="60">5 years</option>
                <option value="120">10 years+</option>
              </Select>
            </div>

            <div>
              <Label htmlFor="pln-goal">Goals or notes</Label>
              <Textarea
                id="pln-goal"
                rows={3}
                value={plannerGoalText}
                onChange={(e) => setPlannerGoalText(e.target.value)}
                placeholder={
                  plannerLang === 'hi-IN'
                    ? 'जैसे: इमरजेंसी फंड, टैक्स बचत, या नया उपकरण खरीदना...'
                    : 'e.g., Build a 6-month runway, set aside tax savings, then start index SIPs…'
                }
              />
            </div>

            <Button type="submit" disabled={generatingPlan} className="w-full">
              {generatingPlan ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {plannerLang === 'hi-IN' ? 'योजना बना रहे हैं…' : 'Building plan…'}
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  {plannerLang === 'hi-IN' ? 'निवेश योजना बनाएं' : 'Generate Allocation Plan'}
                </>
              )}
            </Button>
          </form>

          {/* Saved Plan Viewer */}
          <div className="lg:col-span-8 space-y-5">
            {loadingPlans ? (
              <div className="rounded-xl border border-[#E6E9EF] bg-white p-12 text-center text-sm text-[#647082]">
                Loading saved plans…
              </div>
            ) : !activePlan ? (
              <div className="rounded-xl border border-[#E6E9EF] bg-white p-12 text-center space-y-2">
                <Landmark className="w-8 h-8 text-[#94A3B8] mx-auto" />
                <p className="text-sm font-medium text-[#0B0F19]">No investment plans generated yet</p>
                <p className="text-xs text-[#647082] max-w-md mx-auto">
                  Enter your monthly investable surplus and risk profile to get a diversified savings &amp; investment
                  split tailored to {business.country || business.currency}.
                </p>
              </div>
            ) : (
              <>
                {plans.length > 1 && (
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {plans.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedPlanId(p.id)}
                        className={cn(
                          'shrink-0 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors',
                          activePlan.id === p.id
                            ? 'border-[#0B0F19] bg-[#0B0F19] text-white'
                            : 'border-[#E6E9EF] bg-white text-[#525D6D] hover:text-[#0B0F19]',
                        )}
                      >
                        {formatCurrency(p.monthlyAmountCents, business.currency)}/mo · {p.riskProfile}
                      </button>
                    ))}
                  </div>
                )}

                <div className="rounded-xl border border-[#E6E9EF] bg-white p-6 space-y-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-[#647082] capitalize">
                        {activePlan.riskProfile} · {formatHorizonLabel(activePlan.horizonMonths)} horizon ·{' '}
                        {formatDate(activePlan.createdAt)}
                      </p>
                      <h3 className="text-lg font-semibold text-[#0B0F19] mt-0.5">{activePlan.plan.title}</h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeletePlan(activePlan.id)}
                      aria-label="Delete plan"
                      className="h-8 px-2.5 inline-flex items-center gap-1 rounded-md border border-[#E2E6EE] text-xs text-[#647082] hover:text-[#DC2626] hover:bg-[#FEF2F2]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </div>

                  <p className="text-sm text-[#374151] leading-relaxed">{activePlan.plan.summary}</p>

                  {/* Visual allocation strip */}
                  <div>
                    <div className="h-3 w-full rounded-full overflow-hidden flex bg-[#EFF1F6]">
                      {activePlan.plan.allocations.map((a, idx) => (
                        <div
                          key={a.bucket}
                          style={{
                            width: `${a.percentage}%`,
                            backgroundColor: ALLOCATION_COLORS[idx % ALLOCATION_COLORS.length],
                          }}
                          title={`${a.bucket}: ${a.percentage}%`}
                        />
                      ))}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
                      {activePlan.plan.allocations.map((a, idx) => (
                        <div
                          key={a.bucket}
                          className="rounded-xl border border-[#ECEFF4] bg-[#FAFBFD] p-4 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-sm shrink-0"
                                style={{ backgroundColor: ALLOCATION_COLORS[idx % ALLOCATION_COLORS.length] }}
                              />
                              <h4 className="text-sm font-semibold text-[#0B0F19] truncate">{a.bucket}</h4>
                            </div>
                            <span className="font-mono text-xs font-semibold text-[#0B0F19] tabular-nums shrink-0">
                              {a.percentage}%
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-xs text-[#525D6D] font-mono tabular-nums">
                            <span>{formatCurrency(Math.round(a.monthlyAmount * 100), business.currency)} / mo</span>
                            <span>~{a.expectedAnnualReturnPct}% est. · {a.riskLevel} risk</span>
                          </div>
                          <p className="text-xs text-[#525D6D] leading-relaxed">{a.rationale}</p>
                          {a.suggestedVehicles.length > 0 && (
                            <p className="text-[11px] text-[#374151] pt-1 border-t border-[#E6E9EF]">
                              <span className="font-medium text-[#0B0F19]">Examples:</span>{' '}
                              {a.suggestedVehicles.join(' · ')}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Emergency fund callout */}
                  {activePlan.plan.emergencyFundAdvice && (
                    <div className="rounded-xl border border-[#DBEAFE] bg-[#F8FBFF] p-4 flex items-start gap-3">
                      <Shield className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs font-semibold text-[#0B0F19]">Emergency Runway Guidance</p>
                        <p className="text-xs text-[#374151] mt-1 leading-relaxed">
                          {activePlan.plan.emergencyFundAdvice}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Action Steps & Key Risks */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2 border-t border-[#F0F2F6]">
                    {activePlan.plan.actionSteps.length > 0 && (
                      <div>
                        <h4 className="text-xs font-semibold text-[#0B0F19] uppercase tracking-wide mb-2.5">
                          Next Steps
                        </h4>
                        <ul className="space-y-2">
                          {activePlan.plan.actionSteps.map((step) => (
                            <li key={step} className="flex items-start gap-2 text-xs text-[#374151] leading-relaxed">
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D] shrink-0 mt-0.5" />
                              <span>{step}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {activePlan.plan.keyRisks.length > 0 && (
                      <div>
                        <h4 className="text-xs font-semibold text-[#0B0F19] uppercase tracking-wide mb-2.5">
                          Watchouts &amp; Risks
                        </h4>
                        <ul className="space-y-2">
                          {activePlan.plan.keyRisks.map((risk) => (
                            <li key={risk} className="text-xs text-[#525D6D] leading-relaxed flex items-start gap-2">
                              <span className="text-[#B45309] font-bold leading-none mt-1">•</span>
                              <span>{risk}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  <p className="text-[11px] text-[#647082] pt-3 border-t border-[#F0F2F6]">
                    {activePlan.plan.disclaimer}
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Create / Edit Goal Modal */}
      <Dialog
        open={goalModalOpen}
        onClose={() => setGoalModalOpen(false)}
        title={editingGoal ? 'Edit Savings Goal' : 'New Savings or Investment Goal'}
        description="Track reserves, fixed deposits, SIPs, or future business investments."
      >
        <form onSubmit={handleSaveGoal} className="space-y-4">
          <div>
            <Label htmlFor="goal-name">Goal name *</Label>
            <Input
              id="goal-name"
              required
              value={goalForm.name}
              onChange={(e) => setGoalForm({ ...goalForm, name: e.target.value })}
              placeholder="6-Month Emergency Reserve"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="goal-cat">Category</Label>
              <Select
                id="goal-cat"
                value={goalForm.category}
                onChange={(e) => {
                  const nextCat = e.target.value as SavingsGoalCategory;
                  setGoalForm({
                    ...goalForm,
                    category: nextCat,
                    expectedReturnPct: editingGoal
                      ? goalForm.expectedReturnPct
                      : String(CATEGORY_META[nextCat].defaultReturnPct),
                  });
                }}
              >
                {(Object.keys(CATEGORY_META) as SavingsGoalCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_META[cat].label}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="goal-return">Est. annual return (%)</Label>
              <Input
                id="goal-return"
                type="number"
                min="0"
                max="30"
                step="0.1"
                value={goalForm.expectedReturnPct}
                onChange={(e) => setGoalForm({ ...goalForm, expectedReturnPct: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="goal-target">Target ({business.currency}) *</Label>
              <Input
                id="goal-target"
                type="number"
                required
                min="1"
                step="0.01"
                value={goalForm.targetAmount}
                onChange={(e) => setGoalForm({ ...goalForm, targetAmount: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="goal-current">Already saved ({business.currency})</Label>
              <Input
                id="goal-current"
                type="number"
                min="0"
                step="0.01"
                value={goalForm.currentAmount}
                onChange={(e) => setGoalForm({ ...goalForm, currentAmount: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="goal-monthly">Monthly contribution ({business.currency})</Label>
              <Input
                id="goal-monthly"
                type="number"
                min="0"
                step="0.01"
                value={goalForm.monthlyContribution}
                onChange={(e) => setGoalForm({ ...goalForm, monthlyContribution: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="goal-date">Target date (optional)</Label>
              <Input
                id="goal-date"
                type="date"
                value={goalForm.targetDate}
                onChange={(e) => setGoalForm({ ...goalForm, targetDate: e.target.value })}
              />
            </div>
          </div>

          <div>
            <Label htmlFor="goal-notes">Notes</Label>
            <Textarea
              id="goal-notes"
              rows={2}
              value={goalForm.notes}
              onChange={(e) => setGoalForm({ ...goalForm, notes: e.target.value })}
              placeholder="Account, fund name, or reminder…"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setGoalModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={savingGoal}>
              {savingGoal ? 'Saving…' : editingGoal ? 'Update Goal' : 'Create Goal'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Quick Deposit Modal */}
      <Dialog
        open={Boolean(depositGoal)}
        onClose={() => setDepositGoal(null)}
        title={depositGoal ? `Add Funds to ${depositGoal.name}` : 'Add Funds'}
        description={
          depositGoal
            ? `Current balance: ${formatCurrency(depositGoal.currentAmountCents, business.currency)} of ${formatCurrency(depositGoal.targetAmountCents, business.currency)}`
            : undefined
        }
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleQuickDeposit} className="space-y-4">
          <div>
            <Label htmlFor="dep-amt">Amount to add ({business.currency}) *</Label>
            <Input
              id="dep-amt"
              type="number"
              required
              min="0.01"
              step="0.01"
              value={depositAmount}
              onChange={(e) => setDepositAmount(e.target.value)}
              placeholder="e.g., 1000"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setDepositGoal(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={depositing}>
              {depositing ? 'Updating…' : 'Confirm Deposit'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
