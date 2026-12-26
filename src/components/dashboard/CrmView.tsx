import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Search, Trash2, Pencil } from 'lucide-react';
import { Button, ConfirmDialog, Dialog, Input, Label, Select, Textarea } from '../ui/primitives';
import { authFetch } from '../../lib/firebase';
import { cn, formatCurrency, formatDate } from '../../lib/utils';
import type { Business, CustomerRecord } from '../../types';

const STAGES: Array<{ id: 'all' | CustomerRecord['stage']; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'lead', label: 'Lead' },
  { id: 'contacted', label: 'Contacted' },
  { id: 'proposal', label: 'Proposal' },
  { id: 'won', label: 'Won' },
  { id: 'lost', label: 'Lost' },
];

const EMPTY_FORM = {
  name: '',
  company: '',
  email: '',
  phone: '',
  stage: 'lead' as CustomerRecord['stage'],
  estimatedValue: '0',
  lastInteraction: '',
  followUpDate: '',
  notes: '',
};

export function CrmView({ business, onDataChanged }: { business: Business; onDataChanged: () => void }) {
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<'all' | CustomerRecord['stage']>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CustomerRecord | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CustomerRecord | null>(null);

  async function loadCustomers() {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch(`/api/businesses/${business.id}/customers`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load customers.');
      setCustomers(data.customers ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load customers.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCustomers();
  }, [business.id]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (stageFilter !== 'all' && c.stage !== stageFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.company.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q)
      );
    });
  }, [customers, search, stageFilter]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  }

  function openEdit(c: CustomerRecord) {
    setEditing(c);
    setForm({
      name: c.name,
      company: c.company,
      email: c.email,
      phone: c.phone,
      stage: c.stage,
      estimatedValue: String(c.estimatedValueCents / 100),
      lastInteraction: c.lastInteraction,
      followUpDate: c.followUpDate,
      notes: c.notes,
    });
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    setError(null);
    const parsedVal = Math.max(0, Math.round(Number(form.estimatedValue || 0) * 100));
    const payload = {
      name: form.name.trim(),
      company: form.company.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      stage: form.stage,
      estimatedValueCents: Number.isFinite(parsedVal) ? parsedVal : 0,
      lastInteraction: form.lastInteraction.trim(),
      followUpDate: form.followUpDate.trim(),
      notes: form.notes.trim(),
    };
    try {
      const url = editing
        ? `/api/businesses/${business.id}/customers/${editing.id}`
        : `/api/businesses/${business.id}/customers`;
      const res = await authFetch(url, {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to save customer.');
      setModalOpen(false);
      await loadCustomers();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save customer.');
    } finally {
      setSaving(false);
    }
  }

  async function handleStageChange(customer: CustomerRecord, nextStage: CustomerRecord['stage']) {
    try {
      const res = await authFetch(`/api/businesses/${business.id}/customers/${customer.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ stage: nextStage }),
      });
      if (!res.ok) throw new Error('Failed to update stage.');
      setCustomers((prev) => prev.map((c) => (c.id === customer.id ? { ...c, stage: nextStage } : c)));
      onDataChanged();
    } catch {
      setError('Unable to update customer stage.');
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      const res = await authFetch(`/api/businesses/${business.id}/customers/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Delete failed.');
      setDeleteTarget(null);
      await loadCustomers();
      onDataChanged();
    } catch {
      setError('Unable to delete customer.');
    } finally {
      setSaving(false);
    }
  }

  const pipelineTotal = customers
    .filter((c) => c.stage !== 'lost')
    .reduce((acc, c) => acc + c.estimatedValueCents, 0);

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-xs text-[#647082] tabular-nums">
            {customers.length} contacts · Active pipeline {formatCurrency(pipelineTotal, business.currency)}
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="w-4 h-4" />
          Add Customer
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EFF1F6] overflow-x-auto w-fit">
          {STAGES.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setStageFilter(st.id)}
              className={cn(
                'px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors',
                stageFilter === st.id
                  ? 'bg-white text-[#0B0F19] shadow-[0_1px_2px_rgba(11,15,25,0.08)]'
                  : 'text-[#525D6D] hover:text-[#0B0F19]',
              )}
            >
              {st.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-[#8A94A3] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, company, email…"
            className="pl-9"
          />
        </div>
      </div>

      {error ? (
        <div className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-4 py-2.5 text-xs text-[#991B1B]">
          {error}
        </div>
      ) : null}

      {/* Table */}
      <div className="rounded-xl border border-[#E6E9EF] bg-white overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-[#647082]">Loading customers…</div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-[#0B0F19]">No matching contacts</p>
            <p className="text-xs text-[#647082] mt-1">
              {customers.length === 0 ? 'Add your first lead or customer profile to build your pipeline.' : 'Try clearing your search or stage filter.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#ECEFF4] bg-[#FAFBFD] text-xs font-medium text-[#647082]">
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Stage</th>
                  <th className="py-3 px-4">Follow-Up</th>
                  <th className="py-3 px-4">Last Interaction</th>
                  <th className="py-3 px-4 text-right">Est. Value</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F2F6] text-sm">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-[#FAFBFD] transition-colors">
                    <td className="py-3 px-4">
                      <p className="font-medium text-[#0B0F19]">
                        {c.name}
                        {c.isSample ? (
                          <span className="ml-2 text-[11px] font-normal text-[#8A94A3]">· Sample</span>
                        ) : null}
                      </p>
                      <p className="text-xs text-[#647082]">
                        {[c.company, c.email].filter(Boolean).join(' · ') || 'No company listed'}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={c.stage}
                        onChange={(e) => handleStageChange(c, e.target.value as CustomerRecord['stage'])}
                        aria-label={`Change stage for ${c.name}`}
                        className="h-8 rounded-md border border-[#E2E6EE] bg-white px-2 text-xs text-[#0B0F19] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/20"
                      >
                        <option value="lead">Lead</option>
                        <option value="contacted">Contacted</option>
                        <option value="proposal">Proposal</option>
                        <option value="won">Won</option>
                        <option value="lost">Lost</option>
                      </select>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#525D6D] tabular-nums whitespace-nowrap">
                      {c.followUpDate ? formatDate(c.followUpDate) : '—'}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#525D6D] max-w-[240px] truncate">
                      {c.lastInteraction || '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-medium text-[#0B0F19] tabular-nums whitespace-nowrap">
                      {formatCurrency(c.estimatedValueCents, business.currency)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          aria-label={`Edit ${c.name}`}
                          className="h-8 w-8 inline-flex items-center justify-center rounded-md text-[#525D6D] hover:text-[#0B0F19] hover:bg-[#EFF1F6]"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(c)}
                          aria-label={`Delete ${c.name}`}
                          className="h-8 w-8 inline-flex items-center justify-center rounded-md text-[#525D6D] hover:text-[#DC2626] hover:bg-[#FEF2F2]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit Dialog */}
      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Customer' : 'Add Customer'}
        description="Track lead stage, contact info, estimated deal value, and follow-up date."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="cust-name">Full name *</Label>
              <Input
                id="cust-name"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Jordan Blake"
              />
            </div>
            <div>
              <Label htmlFor="cust-company">Company</Label>
              <Input
                id="cust-company"
                value={form.company}
                onChange={(e) => setForm({ ...form, company: e.target.value })}
                placeholder="Acme Studio"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="cust-email">Email</Label>
              <Input
                id="cust-email"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="jordan@example.com"
              />
            </div>
            <div>
              <Label htmlFor="cust-phone">Phone</Label>
              <Input
                id="cust-phone"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+1 415 555 0100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <Label htmlFor="cust-stage">Stage</Label>
              <Select
                id="cust-stage"
                value={form.stage}
                onChange={(e) => setForm({ ...form, stage: e.target.value as CustomerRecord['stage'] })}
              >
                <option value="lead">Lead</option>
                <option value="contacted">Contacted</option>
                <option value="proposal">Proposal</option>
                <option value="won">Won</option>
                <option value="lost">Lost</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="cust-val">Est. value ({business.currency})</Label>
              <Input
                id="cust-val"
                type="number"
                min="0"
                step="0.01"
                value={form.estimatedValue}
                onChange={(e) => setForm({ ...form, estimatedValue: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="cust-followup">Follow-up date</Label>
              <Input
                id="cust-followup"
                type="date"
                value={form.followUpDate}
                onChange={(e) => setForm({ ...form, followUpDate: e.target.value })}
              />
            </div>
          </div>

          <div>
            <Label htmlFor="cust-last">Last interaction</Label>
            <Input
              id="cust-last"
              value={form.lastInteraction}
              onChange={(e) => setForm({ ...form, lastInteraction: e.target.value })}
              placeholder="Sent proposal after discovery call"
            />
          </div>

          <div>
            <Label htmlFor="cust-notes">Notes</Label>
            <Textarea
              id="cust-notes"
              rows={3}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Context, goals, or next step details…"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : editing ? 'Save Changes' : 'Add Customer'}
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title="Delete customer?"
        description={`Remove ${deleteTarget?.name ?? 'this contact'} permanently from ${business.name}?`}
        confirmLabel="Delete"
        danger
        busy={saving}
      />
    </div>
  );
}
