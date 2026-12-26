import React, { useEffect, useState } from 'react';
import { Check, Loader2, Plus, Trash2 } from 'lucide-react';
import { Button, ConfirmDialog, Input, Label, Select, Textarea } from '../ui/primitives';
import { authFetch } from '../../lib/firebase';
import { formatCurrency } from '../../lib/utils';
import type { Business, PricingPlan, UserProfile } from '../../types';

export function SettingsView({
  user,
  business,
  businesses,
  plans,
  onWorkspaceUpdated,
  onBusinessCreated,
  onPlansUpdated,
  onAccountDeleted,
  onSeedSample,
  onClearSample,
  hasSampleData,
}: {
  user: UserProfile;
  business: Business;
  businesses: Business[];
  plans: PricingPlan[];
  onWorkspaceUpdated: (updated: Business) => void;
  onBusinessCreated: (created: Business) => void;
  onPlansUpdated: (plans: PricingPlan[]) => void;
  onAccountDeleted: () => void;
  onSeedSample: () => void;
  onClearSample: () => void;
  hasSampleData: boolean;
}) {
  const [name, setName] = useState(business.name);
  const [industry, setIndustry] = useState(business.industry);
  const [currency, setCurrency] = useState(business.currency);
  const [savingBiz, setSavingBiz] = useState(false);
  const [newBizName, setNewBizName] = useState('');
  const [newBizIndustry, setNewBizIndustry] = useState('Retail');
  const [newBizCurrency, setNewBizCurrency] = useState('USD');
  const [creatingBiz, setCreatingBiz] = useState(false);
  const [switchingPlan, setSwitchingPlan] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  // Admin pricing editor state
  const [editingPlanSlug, setEditingPlanSlug] = useState<'starter' | 'growth' | 'business'>('growth');
  const [planDraft, setPlanDraft] = useState({
    name: '',
    audience: '',
    description: '',
    monthlyPrice: '0',
    annualPrice: '0',
    aiMonthlyLimit: '25',
    featuresText: '',
    highlighted: false,
  });
  const [savingPlanConfig, setSavingPlanConfig] = useState(false);

  useEffect(() => {
    setName(business.name);
    setIndustry(business.industry);
    setCurrency(business.currency);
  }, [business]);

  useEffect(() => {
    const selected = plans.find((p) => p.slug === editingPlanSlug);
    if (!selected) return;
    setPlanDraft({
      name: selected.name,
      audience: selected.audience,
      description: selected.description,
      monthlyPrice: String(selected.monthlyPriceCents / 100),
      annualPrice: String(selected.annualPriceCents / 100),
      aiMonthlyLimit: String(selected.aiMonthlyLimit),
      featuresText: selected.features.join('\n'),
      highlighted: selected.highlighted,
    });
  }, [editingPlanSlug, plans]);

  async function saveBusinessProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingBiz(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await authFetch(`/api/businesses/${business.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: name.trim(), industry: industry.trim(), currency }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save workspace settings.');
      onWorkspaceUpdated(data.business);
      setStatusMsg('Workspace profile saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSavingBiz(false);
    }
  }

  async function handleCreateBusiness(e: React.FormEvent) {
    e.preventDefault();
    if (!newBizName.trim()) return;
    setCreatingBiz(true);
    setError(null);
    try {
      const res = await authFetch('/api/businesses', {
        method: 'POST',
        body: JSON.stringify({
          name: newBizName.trim(),
          industry: newBizIndustry.trim() || 'General Business',
          currency: newBizCurrency,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to create workspace.');
      setNewBizName('');
      onBusinessCreated(data.business);
      setStatusMsg(`Created workspace "${data.business.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create workspace.');
    } finally {
      setCreatingBiz(false);
    }
  }

  async function handleSelectPlan(slug: 'starter' | 'growth' | 'business') {
    setSwitchingPlan(slug);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await authFetch(`/api/businesses/${business.id}/plan`, {
        method: 'POST',
        body: JSON.stringify({ planTier: slug }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to switch plan.');
      onWorkspaceUpdated(data.business);
      setStatusMsg(
        data.billingMode === 'preview'
          ? `Workspace plan updated to ${slug.toUpperCase()} (preview mode — no card charged; add STRIPE_SECRET_KEY when enabling live billing).`
          : `Workspace plan updated to ${slug.toUpperCase()}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update plan.');
    } finally {
      setSwitchingPlan(null);
    }
  }

  async function handleSaveAdminPricing(e: React.FormEvent) {
    e.preventDefault();
    setSavingPlanConfig(true);
    setError(null);
    setStatusMsg(null);
    try {
      const features = planDraft.featuresText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await authFetch(`/api/admin/pricing/${editingPlanSlug}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: planDraft.name.trim(),
          audience: planDraft.audience.trim(),
          description: planDraft.description.trim(),
          monthlyPriceCents: Math.max(0, Math.round(Number(planDraft.monthlyPrice || 0) * 100)),
          annualPriceCents: Math.max(0, Math.round(Number(planDraft.annualPrice || 0) * 100)),
          aiMonthlyLimit: Math.max(1, Math.round(Number(planDraft.aiMonthlyLimit || 25))),
          features,
          highlighted: planDraft.highlighted,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to save pricing configuration.');
      onPlansUpdated(data.plans);
      setStatusMsg(`Updated public pricing for ${data.plan.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update pricing.');
    } finally {
      setSavingPlanConfig(false);
    }
  }

  async function handleDeleteAccount() {
    setDeletingAccount(true);
    setError(null);
    try {
      const res = await authFetch('/api/account', { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to delete account.');
      setConfirmDeleteOpen(false);
      onAccountDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete account.');
      setDeletingAccount(false);
    }
  }

  return (
    <div className="space-y-8 max-w-4xl">
      {statusMsg ? (
        <div className="rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] px-4 py-2.5 text-xs text-[#166534]">
          {statusMsg}
        </div>
      ) : null}
      {error ? (
        <div className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-4 py-2.5 text-xs text-[#991B1B]">
          {error}
        </div>
      ) : null}

      {/* Workspace Details */}
      <form onSubmit={saveBusinessProfile} className="rounded-xl border border-[#E6E9EF] bg-white p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-[#0B0F19]">Workspace Profile</h3>
          <p className="text-xs text-[#647082] mt-0.5">
            Active business: {businesses.length} workspace{businesses.length === 1 ? '' : 's'} linked to {user.email}
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <Label htmlFor="biz-name">Business name</Label>
            <Input id="biz-name" required value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="biz-ind">Industry</Label>
            <Input id="biz-ind" required value={industry} onChange={(e) => setIndustry(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="biz-curr">Currency</Label>
            <Select id="biz-curr" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {['USD', 'EUR', 'GBP', 'INR', 'SGD', 'AUD', 'CAD'].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex items-center gap-3">
            {hasSampleData ? (
              <Button type="button" variant="secondary" size="sm" onClick={onClearSample}>
                Remove Sample Rows
              </Button>
            ) : (
              <Button type="button" variant="secondary" size="sm" onClick={onSeedSample}>
                Load Sample Data
              </Button>
            )}
          </div>
          <Button type="submit" disabled={savingBiz}>
            {savingBiz ? 'Saving…' : 'Save Workspace'}
          </Button>
        </div>
      </form>

      {/* Add Additional Business */}
      <form onSubmit={handleCreateBusiness} className="rounded-xl border border-[#E6E9EF] bg-white p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-[#0B0F19]">Create Another Business Workspace</h3>
          <p className="text-xs text-[#647082] mt-0.5">
            Each business keeps isolated customers, finances, tasks, support tickets, and AI conversations.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Input
            required
            placeholder="New business name"
            value={newBizName}
            onChange={(e) => setNewBizName(e.target.value)}
          />
          <Input
            placeholder="Industry (e.g. Restaurant)"
            value={newBizIndustry}
            onChange={(e) => setNewBizIndustry(e.target.value)}
          />
          <div className="flex gap-2">
            <Select value={newBizCurrency} onChange={(e) => setNewBizCurrency(e.target.value)} className="w-24">
              {['USD', 'EUR', 'GBP', 'INR', 'SGD', 'AUD', 'CAD'].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
            <Button type="submit" disabled={creatingBiz} className="flex-1">
              <Plus className="w-4 h-4" />
              Create
            </Button>
          </div>
        </div>
      </form>

      {/* Subscription Plan */}
      <div className="rounded-xl border border-[#E6E9EF] bg-white p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-[#0B0F19]">Plan & Monthly AI Allowance</h3>
          <p className="text-xs text-[#647082] mt-0.5">
            Current plan: <span className="font-medium text-[#0B0F19] capitalize">{business.planTier}</span>. In preview mode, switching tiers updates workspace limits immediately without billing a card.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {plans.map((plan) => {
            const active = business.planTier === plan.slug;
            return (
              <div
                key={plan.slug}
                className={`rounded-xl border p-4 flex flex-col justify-between ${
                  active ? 'border-[#2563EB] bg-[#FAFBFD]' : 'border-[#E6E9EF]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-[#0B0F19]">{plan.name}</h4>
                    {active ? <Check className="w-4 h-4 text-[#2563EB]" /> : null}
                  </div>
                  <p className="mt-1 font-mono text-lg font-semibold text-[#0B0F19] tabular-nums">
                    {plan.monthlyPriceCents === 0 ? 'Free' : `${formatCurrency(plan.monthlyPriceCents)}/mo`}
                  </p>
                  <p className="text-xs text-[#647082] mt-1 tabular-nums">
                    {plan.aiMonthlyLimit.toLocaleString()} AI requests / month
                  </p>
                </div>
                <Button
                  size="sm"
                  variant={active ? 'secondary' : 'primary'}
                  disabled={active || switchingPlan === plan.slug}
                  onClick={() => handleSelectPlan(plan.slug)}
                  className="mt-4 w-full"
                >
                  {switchingPlan === plan.slug ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : active ? (
                    'Current Plan'
                  ) : (
                    `Switch to ${plan.name}`
                  )}
                </Button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Admin Pricing Configuration (only visible to admin role) */}
      {user.role === 'admin' && (
        <form onSubmit={handleSaveAdminPricing} className="rounded-xl border border-[#DCE1EA] bg-[#FAFBFD] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-[#0B0F19]">Admin Pricing Configuration</h3>
              <p className="text-xs text-[#647082] mt-0.5">
                Changes save directly to PostgreSQL and update the public landing page pricing table.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-white border border-[#E2E6EE]">
              {(['starter', 'growth', 'business'] as const).map((slug) => (
                <button
                  key={slug}
                  type="button"
                  onClick={() => setEditingPlanSlug(slug)}
                  className={`px-3 py-1 text-xs font-medium rounded capitalize ${
                    editingPlanSlug === slug ? 'bg-[#0B0F19] text-white' : 'text-[#525D6D]'
                  }`}
                >
                  {slug}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label>Plan name</Label>
              <Input
                value={planDraft.name}
                onChange={(e) => setPlanDraft({ ...planDraft, name: e.target.value })}
              />
            </div>
            <div>
              <Label>Audience label</Label>
              <Input
                value={planDraft.audience}
                onChange={(e) => setPlanDraft({ ...planDraft, audience: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <Label>Monthly price (USD)</Label>
              <Input
                type="number"
                min="0"
                step="1"
                value={planDraft.monthlyPrice}
                onChange={(e) => setPlanDraft({ ...planDraft, monthlyPrice: e.target.value })}
              />
            </div>
            <div>
              <Label>Annual monthly rate (USD)</Label>
              <Input
                type="number"
                min="0"
                step="1"
                value={planDraft.annualPrice}
                onChange={(e) => setPlanDraft({ ...planDraft, annualPrice: e.target.value })}
              />
            </div>
            <div>
              <Label>Monthly AI request limit</Label>
              <Input
                type="number"
                min="1"
                step="1"
                value={planDraft.aiMonthlyLimit}
                onChange={(e) => setPlanDraft({ ...planDraft, aiMonthlyLimit: e.target.value })}
              />
            </div>
          </div>

          <div>
            <Label>Description</Label>
            <Input
              value={planDraft.description}
              onChange={(e) => setPlanDraft({ ...planDraft, description: e.target.value })}
            />
          </div>

          <div>
            <Label>Features (one per line)</Label>
            <Textarea
              rows={5}
              value={planDraft.featuresText}
              onChange={(e) => setPlanDraft({ ...planDraft, featuresText: e.target.value })}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-[#374151]">
              <input
                type="checkbox"
                checked={planDraft.highlighted}
                onChange={(e) => setPlanDraft({ ...planDraft, highlighted: e.target.checked })}
                className="rounded border-[#CBD5E1]"
              />
              Highlight as recommended tier
            </label>
            <Button type="submit" disabled={savingPlanConfig}>
              {savingPlanConfig ? 'Saving…' : `Update ${planDraft.name || editingPlanSlug}`}
            </Button>
          </div>
        </form>
      )}

      {/* Account Deletion */}
      <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2]/40 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-[#991B1B]">Delete Account & All Workspaces</h3>
          <p className="text-xs text-[#7F1D1D] mt-1">
            Permanently removes your profile and all associated business records from PostgreSQL.
          </p>
        </div>
        <Button variant="danger" size="sm" onClick={() => setConfirmDeleteOpen(true)}>
          <Trash2 className="w-3.5 h-3.5" />
          Delete Account
        </Button>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        onConfirm={handleDeleteAccount}
        title="Delete your BusinessOS account?"
        description="This permanently deletes all businesses, customers, transactions, tasks, tickets, and AI history tied to your profile."
        confirmLabel="Permanently Delete"
        danger
        busy={deletingAccount}
      />
    </div>
  );
}
