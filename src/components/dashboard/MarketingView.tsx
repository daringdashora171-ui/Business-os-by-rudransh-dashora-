import React, { useEffect, useState } from 'react';
import { Check, Copy, Loader2, Trash2 } from 'lucide-react';
import { Button, Input, Label, Select, Textarea } from '../ui/primitives';
import { authFetch } from '../../lib/firebase';
import { formatDate } from '../../lib/utils';
import type { Business, CampaignRecord } from '../../types';

export function MarketingView({
  business,
  onQuotaChange,
}: {
  business: Business;
  onQuotaChange: (used: number, limit: number) => void;
}) {
  const [campaigns, setCampaigns] = useState<CampaignRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const [channel, setChannel] = useState<CampaignRecord['channel']>('social');
  const [goal, setGoal] = useState('');
  const [offerDetails, setOfferDetails] = useState('');

  async function loadCampaigns() {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch(`/api/businesses/${business.id}/campaigns`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to load campaigns.');
      setCampaigns(data.campaigns ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load campaigns.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCampaigns();
  }, [business.id]);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    if (goal.trim().length < 4) {
      setError('Describe your campaign goal in at least 4 characters.');
      return;
    }
    setGenerating(true);
    setError(null);
    setNotice(null);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 30_000);
    try {
      const res = await authFetch(`/api/businesses/${business.id}/ai/marketing`, {
        method: 'POST',
        body: JSON.stringify({ channel, goal: goal.trim(), offerDetails: offerDetails.trim() }),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || `Failed to generate campaign (status ${res.status}).`);
        return;
      }
      if (!data?.campaign) {
        setError('Server returned an unexpected response. Please try again.');
        return;
      }
      setCampaigns((prev) => [data.campaign, ...prev]);
      setGoal('');
      setOfferDetails('');
      setNotice('Campaign draft generated and saved to your library.');
      if (data.quota) onQuotaChange(data.quota.used, data.quota.limit);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('Generation took too long and timed out. Please try again.');
      } else {
        setError(err instanceof Error ? err.message : 'Unable to reach the marketing generator.');
      }
    } finally {
      window.clearTimeout(timer);
      setGenerating(false);
    }
  }

  async function updateStatus(c: CampaignRecord, status: CampaignRecord['status']) {
    try {
      const res = await authFetch(`/api/businesses/${business.id}/campaigns/${c.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      if (!res.ok) return;
      setCampaigns((prev) => prev.map((item) => (item.id === c.id ? { ...item, status } : item)));
    } catch {
      setError('Unable to update campaign status.');
    }
  }

  async function handleDelete(id: number) {
    try {
      const res = await authFetch(`/api/businesses/${business.id}/campaigns/${id}`, { method: 'DELETE' });
      if (!res.ok) return;
      setCampaigns((prev) => prev.filter((item) => item.id !== id));
    } catch {
      setError('Unable to delete campaign.');
    }
  }

  function handleCopy(c: CampaignRecord) {
    navigator.clipboard.writeText(c.content).catch(() => {});
    setCopiedId(c.id);
    setTimeout(() => setCopiedId(null), 1800);
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
      {/* Generator Panel */}
      <form
        onSubmit={handleGenerate}
        className="lg:col-span-5 rounded-xl border border-[#E6E9EF] bg-white p-6 space-y-4"
      >
        <div>
          <h3 className="text-base font-semibold text-[#0B0F19]">Generate Campaign Copy</h3>
          <p className="text-xs text-[#647082] mt-1">
            Tailored for {business.name} ({business.industry}). Saved automatically to your draft library.
          </p>
        </div>

        <div>
          <Label htmlFor="mkt-channel">Deliverable type</Label>
          <Select
            id="mkt-channel"
            value={channel}
            onChange={(e) => setChannel(e.target.value as CampaignRecord['channel'])}
          >
            <option value="social">Social media caption</option>
            <option value="email">Email marketing draft</option>
            <option value="ad">Paid advertisement copy</option>
            <option value="promo">Promotional campaign plan</option>
          </Select>
        </div>

        <div>
          <Label htmlFor="mkt-goal">Campaign goal *</Label>
          <Input
            id="mkt-goal"
            required
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="Re-engage quiet customers for our spring launch"
          />
        </div>

        <div>
          <Label htmlFor="mkt-offer">Key offer or audience context</Label>
          <Textarea
            id="mkt-offer"
            rows={4}
            value={offerDetails}
            onChange={(e) => setOfferDetails(e.target.value)}
            placeholder="Optional: mention discounts, booking deadlines, tone preferences, or target audience…"
          />
        </div>

        {error ? (
          <div className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2 text-xs text-[#991B1B]">
            {error}
          </div>
        ) : null}

        {notice ? (
          <div className="rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] px-3.5 py-2 text-xs text-[#065F46]">
            {notice}
          </div>
        ) : null}

        <Button type="submit" disabled={generating} className="w-full">
          {generating ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Drafting campaign…
            </>
          ) : (
            'Generate & Save Draft'
          )}
        </Button>
      </form>

      {/* Saved Drafts */}
      <div className="lg:col-span-7 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#0B0F19]">Saved Campaigns & Drafts</h3>
          <span className="text-xs text-[#647082] tabular-nums">{campaigns.length} saved</span>
        </div>

        {loading ? (
          <div className="rounded-xl border border-[#E6E9EF] bg-white p-10 text-center text-sm text-[#647082]">
            Loading campaigns…
          </div>
        ) : campaigns.length === 0 ? (
          <div className="rounded-xl border border-[#E6E9EF] bg-white p-10 text-center text-sm text-[#647082]">
            No campaigns drafted yet. Use the form on the left to generate your first post, email, or promo plan.
          </div>
        ) : (
          <div className="space-y-4">
            {campaigns.map((c) => (
              <div key={c.id} className="rounded-xl border border-[#E6E9EF] bg-white p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-[#647082] capitalize">
                      {c.channel} · {formatDate(c.createdAt)}
                      {c.isSample ? ' · Sample' : ''}
                    </p>
                    <h4 className="text-sm font-semibold text-[#0B0F19] mt-0.5">{c.title}</h4>
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      value={c.status}
                      onChange={(e) => updateStatus(c, e.target.value as CampaignRecord['status'])}
                      aria-label={`Campaign status for ${c.title}`}
                      className="h-8 rounded-md border border-[#E2E6EE] bg-white px-2 text-xs text-[#0B0F19]"
                    >
                      <option value="draft">Draft</option>
                      <option value="scheduled">Scheduled</option>
                      <option value="published">Published</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => handleCopy(c)}
                      className="h-8 px-2.5 inline-flex items-center gap-1 rounded-md border border-[#E2E6EE] text-xs text-[#374151] hover:bg-[#F7F8FA]"
                    >
                      {copiedId === c.id ? <Check className="w-3.5 h-3.5 text-[#15803D]" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedId === c.id ? 'Copied' : 'Copy'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(c.id)}
                      aria-label={`Delete ${c.title}`}
                      className="h-8 w-8 inline-flex items-center justify-center rounded-md text-[#647082] hover:text-[#DC2626] hover:bg-[#FEF2F2]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <pre className="whitespace-pre-wrap font-sans text-sm text-[#374151] leading-relaxed bg-[#FAFBFD] border border-[#ECEFF4] rounded-lg p-4">
                  {c.content}
                </pre>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
