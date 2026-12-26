import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { cn, formatCurrency } from '../../lib/utils';
import type {
  AdminOverviewPayload,
  BillingEventRecord,
  CouponRecord,
  PricingPlan,
} from '../../types';

export function AdminBillingView({
  overview,
  plans,
  onPlansUpdated,
  onDataChanged,
}: {
  overview: AdminOverviewPayload | null;
  plans: PricingPlan[];
  onPlansUpdated: (plans: PricingPlan[]) => void;
  onDataChanged?: () => void;
}) {
  const [events, setEvents] = useState<BillingEventRecord[]>([]);
  const [coupons, setCoupons] = useState<CouponRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Manual billing event form
  const [showEventForm, setShowEventForm] = useState(false);
  const [evProvider, setEvProvider] = useState<'manual' | 'stripe' | 'razorpay'>('manual');
  const [evType, setEvType] = useState<BillingEventRecord['eventType']>('payment_succeeded');
  const [evStatus, setEvStatus] = useState<BillingEventRecord['settlementStatus']>('collected');
  const [evPlan, setEvPlan] = useState<'starter' | 'growth' | 'business'>('growth');
  const [evAmountDollars, setEvAmountDollars] = useState('39');
  const [evCurrency, setEvCurrency] = useState('USD');
  const [evNote, setEvNote] = useState('');

  // Coupon form
  const [couponCode, setCouponCode] = useState('');
  const [couponDesc, setCouponDesc] = useState('');
  const [couponType, setCouponType] = useState<'percent' | 'fixed'>('percent');
  const [couponVal, setCouponVal] = useState('20');
  const [couponMax, setCouponMax] = useState('');

  // Plan quick edit
  const [editingPlanSlug, setEditingPlanSlug] = useState<string | null>(null);
  const [planMonthly, setPlanMonthly] = useState('');
  const [planAnnual, setPlanAnnual] = useState('');
  const [planAiLimit, setPlanAiLimit] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [evRes, cpRes] = await Promise.all([
        authFetch('/api/admin/billing/events'),
        authFetch('/api/admin/billing/coupons'),
      ]);
      const evData = await evRes.json();
      const cpData = await cpRes.json();
      if (evRes.ok) setEvents(evData.events ?? []);
      if (cpRes.ok) setCoupons(cpData.coupons ?? []);
    } catch {
      setError('Unable to load billing records.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function submitEvent(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const amountCents = Math.round((Number(evAmountDollars) || 0) * 100);
    try {
      const res = await authFetch('/api/admin/billing/events', {
        method: 'POST',
        body: JSON.stringify({
          provider: evProvider,
          eventType: evType,
          settlementStatus: evStatus,
          planTier: evPlan,
          amountCents,
          currency: evCurrency,
          note: evNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not record event.');
      setShowEventForm(false);
      setEvNote('');
      setNotice('Billing event recorded and audit-logged.');
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record event.');
    }
  }

  async function submitCoupon(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch('/api/admin/billing/coupons', {
        method: 'POST',
        body: JSON.stringify({
          code: couponCode,
          description: couponDesc,
          discountType: couponType,
          discountValue: Number(couponVal) || 1,
          maxRedemptions: couponMax ? Number(couponMax) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create coupon.');
      setCouponCode('');
      setCouponDesc('');
      setCouponMax('');
      setNotice('Coupon created.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create coupon.');
    }
  }

  async function toggleCoupon(id: number, active: boolean) {
    try {
      const res = await authFetch(`/api/admin/billing/coupons/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active }),
      });
      if (res.ok) await loadAll();
    } catch {
      setError('Could not update coupon.');
    }
  }

  async function deleteCoupon(id: number) {
    try {
      const res = await authFetch(`/api/admin/billing/coupons/${id}`, { method: 'DELETE' });
      if (res.ok) await loadAll();
    } catch {
      setError('Could not delete coupon.');
    }
  }

  async function savePlan(plan: PricingPlan) {
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch(`/api/admin/pricing/${plan.slug}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: plan.name,
          audience: plan.audience,
          description: plan.description,
          monthlyPriceCents: Math.round((Number(planMonthly) || 0) * 100),
          annualPriceCents: Math.round((Number(planAnnual) || 0) * 100),
          aiMonthlyLimit: Math.max(1, Number(planAiLimit) || plan.aiMonthlyLimit),
          features: plan.features,
          highlighted: plan.highlighted,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to update pricing plan.');
      if (data.plans) onPlansUpdated(data.plans);
      setEditingPlanSlug(null);
      setNotice(`Updated ${plan.name} plan pricing.`);
      onDataChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update pricing plan.');
    }
  }

  const kpis = overview?.kpis;
  const health = overview?.health;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#0B0F19] dark:text-white">
            Billing & Revenue Control
          </h2>
          <p className="text-xs text-[#647082] dark:text-slate-400 mt-0.5">
            Track collected revenue separately from pending, failed, and refunded transactions.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowEventForm((v) => !v)}
          className="h-9 px-3.5 inline-flex items-center gap-2 rounded-lg bg-[#0B0F19] dark:bg-blue-600 text-white text-xs font-medium hover:opacity-90 self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          Record Billing Event
        </button>
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {/* Revenue Breakdown Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4">
          <p className="text-xs text-[#647082] dark:text-slate-400">MRR / ARR</p>
          <p className="font-mono text-xl font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums mt-1">
            {formatCurrency(kpis?.mrrCents ?? 0)}
          </p>
          <p className="text-[11px] text-[#647082] dark:text-slate-400 tabular-nums mt-0.5">
            ARR {formatCurrency(kpis?.arrCents ?? 0)}
          </p>
        </div>
        <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4">
          <p className="text-xs text-[#647082] dark:text-slate-400">Collected Revenue</p>
          <p className="font-mono text-xl font-semibold text-[#0B0F19] dark:text-white tabular-nums mt-1">
            {formatCurrency(kpis?.collectedRevenueCents ?? 0)}
          </p>
          <p className="text-[11px] text-[#647082] dark:text-slate-400 tabular-nums mt-0.5">
            Settled only
          </p>
        </div>
        <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4">
          <p className="text-xs text-[#647082] dark:text-slate-400">Pending / Failed</p>
          <p className="font-mono text-xl font-semibold text-amber-600 dark:text-amber-400 tabular-nums mt-1">
            {formatCurrency((kpis?.pendingRevenueCents ?? 0) + (kpis?.failedPaymentsCents ?? 0))}
          </p>
          <p className="text-[11px] text-[#647082] dark:text-slate-400 tabular-nums mt-0.5">
            {kpis?.failedPaymentsCount ?? 0} failed events
          </p>
        </div>
        <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4">
          <p className="text-xs text-[#647082] dark:text-slate-400">Refunds</p>
          <p className="font-mono text-xl font-semibold text-[#0B0F19] dark:text-white tabular-nums mt-1">
            {formatCurrency(kpis?.refundsCents ?? 0)}
          </p>
          <p className="text-[11px] text-[#647082] dark:text-slate-400 tabular-nums mt-0.5">
            {kpis?.refundsCount ?? 0} refunded
          </p>
        </div>
      </div>

      {/* Manual Billing Event Form */}
      {showEventForm && (
        <form
          onSubmit={submitEvent}
          className="rounded-xl border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-[#0F172A] p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
        >
          <div>
            <label className="block text-[11px] font-medium text-[#525D6D] dark:text-slate-400 mb-1">Provider</label>
            <select
              value={evProvider}
              onChange={(e) => setEvProvider(e.target.value as 'manual' | 'stripe' | 'razorpay')}
              className="w-full h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs text-[#0B0F19] dark:text-white"
            >
              <option value="manual">Manual</option>
              <option value="stripe">Stripe</option>
              <option value="razorpay">Razorpay</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#525D6D] dark:text-slate-400 mb-1">Event Type</label>
            <select
              value={evType}
              onChange={(e) => setEvType(e.target.value as BillingEventRecord['eventType'])}
              className="w-full h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs text-[#0B0F19] dark:text-white"
            >
              <option value="payment_succeeded">Payment succeeded</option>
              <option value="payment_failed">Payment failed</option>
              <option value="refund">Refund</option>
              <option value="upgrade">Upgrade</option>
              <option value="downgrade">Downgrade</option>
              <option value="cancellation">Cancellation</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#525D6D] dark:text-slate-400 mb-1">Settlement Status</label>
            <select
              value={evStatus}
              onChange={(e) => setEvStatus(e.target.value as BillingEventRecord['settlementStatus'])}
              className="w-full h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs text-[#0B0F19] dark:text-white"
            >
              <option value="collected">Collected</option>
              <option value="pending">Pending</option>
              <option value="failed">Failed</option>
              <option value="refunded">Refunded</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#525D6D] dark:text-slate-400 mb-1">Amount ({evCurrency})</label>
            <div className="flex gap-2">
              <input
                type="number"
                step="0.01"
                min="0"
                value={evAmountDollars}
                onChange={(e) => setEvAmountDollars(e.target.value)}
                className="flex-1 h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-mono text-[#0B0F19] dark:text-white"
              />
              <input
                value={evCurrency}
                onChange={(e) => setEvCurrency(e.target.value.toUpperCase())}
                maxLength={4}
                className="w-16 h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs font-mono text-[#0B0F19] dark:text-white"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#525D6D] dark:text-slate-400 mb-1">Plan Tier</label>
            <select
              value={evPlan}
              onChange={(e) => setEvPlan(e.target.value as 'starter' | 'growth' | 'business')}
              className="w-full h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs text-[#0B0F19] dark:text-white"
            >
              <option value="starter">Starter</option>
              <option value="growth">Growth</option>
              <option value="business">Business</option>
            </select>
          </div>
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-medium text-[#525D6D] dark:text-slate-400 mb-1">Note</label>
            <input
              value={evNote}
              onChange={(e) => setEvNote(e.target.value)}
              placeholder="Invoice reference or verification note"
              className="w-full h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs text-[#0B0F19] dark:text-white"
            />
          </div>
          <div className="flex items-end gap-2">
            <button
              type="submit"
              className="h-9 px-4 rounded-lg bg-[#2563EB] text-white text-xs font-medium hover:bg-[#1D4ED8]"
            >
              Save Event
            </button>
            <button
              type="button"
              onClick={() => setShowEventForm(false)}
              className="h-9 px-3 rounded-lg border border-[#DCE1EA] dark:border-slate-700 text-xs text-[#525D6D] dark:text-slate-300"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Payment Gateway Readiness */}
      <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="flex items-start justify-between gap-4 border-b md:border-b-0 md:border-r border-[#ECEFF4] dark:border-slate-800 pb-4 md:pb-0 md:pr-4">
          <div>
            <p className="font-semibold text-[#0B0F19] dark:text-white">Stripe Webhook</p>
            <p className="text-[11px] text-[#647082] dark:text-slate-400 mt-1 font-mono">
              POST /api/webhooks/stripe
            </p>
            <p className="text-[11px] text-[#525D6D] dark:text-slate-400 mt-1">
              HMAC-verified invoice settlement. Configure STRIPE_SECRET_KEY & STRIPE_WEBHOOK_SECRET in Secrets.
            </p>
          </div>
          <span
            className={cn(
              'text-[11px] font-medium shrink-0',
              health?.stripeConfigured ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400',
            )}
          >
            {health?.stripeConfigured ? 'Configured' : 'Awaiting Keys'}
          </span>
        </div>
        <div className="flex items-start justify-between gap-4 md:pl-2">
          <div>
            <p className="font-semibold text-[#0B0F19] dark:text-white">Razorpay Webhook</p>
            <p className="text-[11px] text-[#647082] dark:text-slate-400 mt-1 font-mono">
              POST /api/webhooks/razorpay
            </p>
            <p className="text-[11px] text-[#525D6D] dark:text-slate-400 mt-1">
              HMAC-verified capture and failure events. Configure RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET & RAZORPAY_WEBHOOK_SECRET.
            </p>
          </div>
          <span
            className={cn(
              'text-[11px] font-medium shrink-0',
              health?.razorpayConfigured ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400',
            )}
          >
            {health?.razorpayConfigured ? 'Configured' : 'Awaiting Keys'}
          </span>
        </div>
      </div>

      {/* Pricing Plans */}
      <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 space-y-4">
        <h3 className="text-sm font-semibold text-[#0B0F19] dark:text-white">
          Live Subscription Plans
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {plans.map((p) => {
            const editing = editingPlanSlug === p.slug;
            return (
              <div
                key={p.slug}
                className="rounded-xl border border-[#ECEFF4] dark:border-slate-800 p-4 space-y-3 text-xs"
              >
                <div className="flex justify-between items-center">
                  <span className="font-semibold text-sm text-[#0B0F19] dark:text-white">{p.name}</span>
                  <span className="font-mono text-[#647082] dark:text-slate-400">{p.slug}</span>
                </div>

                {editing ? (
                  <div className="space-y-2">
                    <label className="block text-[11px] text-[#647082] dark:text-slate-400">
                      Monthly (USD)
                      <input
                        value={planMonthly}
                        onChange={(e) => setPlanMonthly(e.target.value)}
                        className="mt-1 w-full h-8 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-2 font-mono text-[#0B0F19] dark:text-white"
                      />
                    </label>
                    <label className="block text-[11px] text-[#647082] dark:text-slate-400">
                      Annual / mo (USD)
                      <input
                        value={planAnnual}
                        onChange={(e) => setPlanAnnual(e.target.value)}
                        className="mt-1 w-full h-8 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-2 font-mono text-[#0B0F19] dark:text-white"
                      />
                    </label>
                    <label className="block text-[11px] text-[#647082] dark:text-slate-400">
                      Monthly AI Limit
                      <input
                        value={planAiLimit}
                        onChange={(e) => setPlanAiLimit(e.target.value)}
                        className="mt-1 w-full h-8 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-2 font-mono text-[#0B0F19] dark:text-white"
                      />
                    </label>
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void savePlan(p)}
                        className="h-8 px-3 rounded-lg bg-[#2563EB] text-white font-medium"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingPlanSlug(null)}
                        className="h-8 px-3 rounded-lg border border-[#DCE1EA] dark:border-slate-700"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="font-mono text-lg font-semibold text-[#0B0F19] dark:text-white tabular-nums">
                      {p.monthlyPriceCents === 0 ? 'Free' : `${formatCurrency(p.monthlyPriceCents)} / mo`}
                    </p>
                    <p className="text-[11px] text-[#647082] dark:text-slate-400 tabular-nums">
                      Annual {formatCurrency(p.annualPriceCents)}/mo · {p.aiMonthlyLimit.toLocaleString()} AI reqs/mo
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPlanSlug(p.slug);
                        setPlanMonthly(String(p.monthlyPriceCents / 100));
                        setPlanAnnual(String(p.annualPriceCents / 100));
                        setPlanAiLimit(String(p.aiMonthlyLimit));
                      }}
                      className="text-xs font-medium text-[#2563EB] dark:text-blue-400 hover:underline"
                    >
                      Edit pricing & limit
                    </button>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Coupons */}
      <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 space-y-4">
        <h3 className="text-sm font-semibold text-[#0B0F19] dark:text-white">
          Coupons & Discounts
        </h3>
        <form onSubmit={submitCoupon} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <input
            required
            value={couponCode}
            onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
            placeholder="Code (e.g. LAUNCH20)"
            className="h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-mono text-[#0B0F19] dark:text-white"
          />
          <input
            value={couponDesc}
            onChange={(e) => setCouponDesc(e.target.value)}
            placeholder="Description"
            className="h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs text-[#0B0F19] dark:text-white"
          />
          <div className="flex gap-2">
            <select
              value={couponType}
              onChange={(e) => setCouponType(e.target.value as 'percent' | 'fixed')}
              className="h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs text-[#0B0F19] dark:text-white"
            >
              <option value="percent">%</option>
              <option value="fixed">Fixed ¢</option>
            </select>
            <input
              type="number"
              min="1"
              value={couponVal}
              onChange={(e) => setCouponVal(e.target.value)}
              className="flex-1 h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-mono text-[#0B0F19] dark:text-white"
            />
          </div>
          <input
            type="number"
            min="1"
            value={couponMax}
            onChange={(e) => setCouponMax(e.target.value)}
            placeholder="Max uses (optional)"
            className="h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs text-[#0B0F19] dark:text-white"
          />
          <button
            type="submit"
            className="h-9 rounded-lg bg-[#0B0F19] dark:bg-blue-600 text-white text-xs font-medium hover:opacity-90"
          >
            Add Coupon
          </button>
        </form>

        {coupons.length > 0 && (
          <div className="divide-y divide-[#ECEFF4] dark:divide-slate-800 border-t border-[#ECEFF4] dark:border-slate-800">
            {coupons.map((c) => (
              <div key={c.id} className="py-3 flex items-center justify-between gap-4 text-xs">
                <div>
                  <span className="font-mono font-semibold text-[#0B0F19] dark:text-white">{c.code}</span>
                  <span className="text-[#647082] dark:text-slate-400 ml-2">
                    {c.discountType === 'percent' ? `${c.discountValue}% off` : formatCurrency(c.discountValue)}
                    {c.description ? ` · ${c.description}` : ''}
                    {c.maxRedemptions ? ` · ${c.redemptionsCount}/${c.maxRedemptions} used` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void toggleCoupon(c.id, !c.active)}
                    className={cn(
                      'text-[11px] font-medium',
                      c.active ? 'text-emerald-600 dark:text-emerald-400' : 'text-[#647082] dark:text-slate-500',
                    )}
                  >
                    {c.active ? 'Active' : 'Paused'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteCoupon(c.id)}
                    aria-label={`Delete coupon ${c.code}`}
                    className="text-[#647082] hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Billing Events Ledger */}
      <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#ECEFF4] dark:border-slate-800">
          <h3 className="text-sm font-semibold text-[#0B0F19] dark:text-white">Billing Events Ledger</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left bg-[#FAFBFD] dark:bg-[#0B1220] text-[#647082] dark:text-slate-400 border-b border-[#ECEFF4] dark:border-slate-800">
                <th className="py-2.5 px-4 font-medium">Event</th>
                <th className="py-2.5 px-4 font-medium">Provider</th>
                <th className="py-2.5 px-4 font-medium">Settlement</th>
                <th className="py-2.5 px-4 font-medium">Note</th>
                <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                <th className="py-2.5 px-4 font-medium text-right">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEFF4] dark:divide-slate-800">
              {loading && events.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#647082] dark:text-slate-400">
                    Loading ledger…
                  </td>
                </tr>
              ) : events.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#647082] dark:text-slate-400">
                    No billing events recorded yet. Live Stripe/Razorpay webhooks or manual entries will appear here.
                  </td>
                </tr>
              ) : (
                events.map((ev) => (
                  <tr key={ev.id}>
                    <td className="py-3 px-4 font-medium text-[#0B0F19] dark:text-white">
                      {ev.eventType.replace(/_/g, ' ')}
                    </td>
                    <td className="py-3 px-4 capitalize text-[#525D6D] dark:text-slate-300">{ev.provider}</td>
                    <td className="py-3 px-4">
                      <span
                        className={cn(
                          'capitalize font-medium',
                          ev.settlementStatus === 'collected' && 'text-emerald-600 dark:text-emerald-400',
                          ev.settlementStatus === 'failed' && 'text-red-600 dark:text-red-400',
                          ev.settlementStatus === 'refunded' && 'text-amber-600 dark:text-amber-400',
                          ev.settlementStatus === 'pending' && 'text-[#647082] dark:text-slate-400',
                        )}
                      >
                        {ev.settlementStatus}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-[#647082] dark:text-slate-400 max-w-xs truncate">
                      {ev.note || ev.externalRef || '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0B0F19] dark:text-white">
                      {formatCurrency(ev.amountCents, ev.currency)}
                    </td>
                    <td className="py-3 px-4 text-right text-[#647082] dark:text-slate-400 tabular-nums">
                      {new Date(ev.createdAt).toLocaleDateString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
