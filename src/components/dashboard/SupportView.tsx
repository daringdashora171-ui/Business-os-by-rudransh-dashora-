import React, { useEffect, useState } from 'react';
import { Check, Copy, Loader2, Plus, Trash2 } from 'lucide-react';
import { Button, Dialog, Input, Label, Select, Textarea } from '../ui/primitives';
import { authFetch } from '../../lib/firebase';
import { formatDate } from '../../lib/utils';
import type { Business, TicketRecord } from '../../types';

export function SupportView({
  business,
  onDataChanged,
  onQuotaChange,
}: {
  business: Business;
  onDataChanged: () => void;
  onQuotaChange: (used: number, limit: number) => void;
}) {
  const [tickets, setTickets] = useState<TicketRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [draftingId, setDraftingId] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [tone, setTone] = useState<'Warm & concise' | 'Formal & precise' | 'Direct & action-oriented'>('Warm & concise');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    customerName: '',
    customerEmail: '',
    subject: '',
    message: '',
    priority: 'normal' as TicketRecord['priority'],
  });

  async function loadTickets() {
    setLoading(true);
    try {
      const res = await authFetch(`/api/businesses/${business.id}/tickets`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to load tickets.');
      setTickets(data.tickets ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load support queue.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTickets();
  }, [business.id]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await authFetch(`/api/businesses/${business.id}/tickets`, {
        method: 'POST',
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to log ticket.');
      setModalOpen(false);
      setForm({ customerName: '', customerEmail: '', subject: '', message: '', priority: 'normal' });
      await loadTickets();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save ticket.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDraftReply(ticket: TicketRecord) {
    setDraftingId(ticket.id);
    setError(null);
    try {
      const res = await authFetch(`/api/businesses/${business.id}/ai/support-draft`, {
        method: 'POST',
        body: JSON.stringify({ ticketId: ticket.id, tone }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to draft response.');
        return;
      }
      setTickets((prev) => prev.map((t) => (t.id === ticket.id ? data.ticket : t)));
      if (data.quota) onQuotaChange(data.quota.used, data.quota.limit);
    } catch {
      setError('Unable to reach the reply drafter.');
    } finally {
      setDraftingId(null);
    }
  }

  async function updateStatus(ticket: TicketRecord, status: TicketRecord['status']) {
    try {
      const res = await authFetch(`/api/businesses/${business.id}/tickets/${ticket.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      if (!res.ok) return;
      setTickets((prev) => prev.map((t) => (t.id === ticket.id ? { ...t, status } : t)));
      onDataChanged();
    } catch {
      setError('Unable to update ticket status.');
    }
  }

  async function handleDelete(id: number) {
    try {
      const res = await authFetch(`/api/businesses/${business.id}/tickets/${id}`, { method: 'DELETE' });
      if (!res.ok) return;
      setTickets((prev) => prev.filter((t) => t.id !== id));
      onDataChanged();
    } catch {
      setError('Unable to delete ticket.');
    }
  }

  function handleCopy(ticket: TicketRecord) {
    navigator.clipboard.writeText(ticket.aiDraftReply).catch(() => {});
    setCopiedId(ticket.id);
    setTimeout(() => setCopiedId(null), 1800);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <label htmlFor="reply-tone" className="text-xs font-medium text-[#525D6D]">
            Draft tone
          </label>
          <Select
            id="reply-tone"
            value={tone}
            onChange={(e) => setTone(e.target.value as typeof tone)}
            className="w-52 h-9 text-xs"
          >
            <option value="Warm & concise">Warm & concise</option>
            <option value="Formal & precise">Formal & precise</option>
            <option value="Direct & action-oriented">Direct & action-oriented</option>
          </Select>
        </div>

        <Button onClick={() => setModalOpen(true)}>
          <Plus className="w-4 h-4" />
          Log Ticket
        </Button>
      </div>

      {error ? (
        <div className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-4 py-2.5 text-xs text-[#991B1B]">
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="rounded-xl border border-[#E6E9EF] bg-white p-10 text-center text-sm text-[#647082]">
          Loading tickets…
        </div>
      ) : tickets.length === 0 ? (
        <div className="rounded-xl border border-[#E6E9EF] bg-white p-12 text-center text-sm text-[#647082]">
          No support tickets in the queue. Log a customer inquiry to draft replies and manage escalations.
        </div>
      ) : (
        <div className="space-y-4">
          {tickets.map((ticket) => (
            <div key={ticket.id} className="rounded-xl border border-[#E6E9EF] bg-white p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs text-[#647082]">
                    {ticket.customerName}
                    {ticket.customerEmail ? ` · ${ticket.customerEmail}` : ''}
                    {' · '}Priority: {ticket.priority} · {formatDate(ticket.createdAt)}
                    {ticket.isSample ? ' · Sample' : ''}
                  </p>
                  <h4 className="text-base font-semibold text-[#0B0F19] mt-0.5">{ticket.subject}</h4>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={ticket.status}
                    onChange={(e) => updateStatus(ticket, e.target.value as TicketRecord['status'])}
                    aria-label={`Status for ${ticket.subject}`}
                    className="h-8 rounded-md border border-[#E2E6EE] bg-white px-2 text-xs text-[#0B0F19]"
                  >
                    <option value="open">Open</option>
                    <option value="pending">Pending</option>
                    <option value="escalated">Escalated to human</option>
                    <option value="resolved">Resolved</option>
                  </select>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => handleDraftReply(ticket)}
                    disabled={draftingId === ticket.id}
                  >
                    {draftingId === ticket.id ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Drafting…
                      </>
                    ) : ticket.aiDraftReply ? (
                      'Regenerate Draft'
                    ) : (
                      'Draft AI Reply'
                    )}
                  </Button>
                  <button
                    type="button"
                    onClick={() => handleDelete(ticket.id)}
                    aria-label={`Delete ticket ${ticket.subject}`}
                    className="h-8 w-8 inline-flex items-center justify-center rounded-md text-[#647082] hover:text-[#DC2626] hover:bg-[#FEF2F2]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <p className="text-sm text-[#374151] leading-relaxed">{ticket.message}</p>

              {ticket.aiDraftReply ? (
                <div className="rounded-lg border border-[#DCE1EA] bg-[#FAFBFD] p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#2563EB]">
                      Suggested reply (review before sending)
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(ticket)}
                      className="inline-flex items-center gap-1 text-xs text-[#374151] hover:text-[#0B0F19]"
                    >
                      {copiedId === ticket.id ? <Check className="w-3.5 h-3.5 text-[#15803D]" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedId === ticket.id ? 'Copied' : 'Copy reply'}
                    </button>
                  </div>
                  <p className="text-sm text-[#374151] whitespace-pre-wrap leading-relaxed">
                    {ticket.aiDraftReply}
                  </p>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}

      <Dialog open={modalOpen} onClose={() => setModalOpen(false)} title="Log Support Ticket" description="Record an incoming customer message to triage and draft a response.">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="tk-name">Customer name *</Label>
              <Input
                id="tk-name"
                required
                value={form.customerName}
                onChange={(e) => setForm({ ...form, customerName: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="tk-email">Customer email</Label>
              <Input
                id="tk-email"
                type="email"
                value={form.customerEmail}
                onChange={(e) => setForm({ ...form, customerEmail: e.target.value })}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <Label htmlFor="tk-subj">Subject *</Label>
              <Input
                id="tk-subj"
                required
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="tk-prio">Priority</Label>
              <Select
                id="tk-prio"
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value as TicketRecord['priority'] })}
              >
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="urgent">Urgent</option>
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor="tk-msg">Customer message *</Label>
            <Textarea
              id="tk-msg"
              rows={4}
              required
              value={form.message}
              onChange={(e) => setForm({ ...form, message: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Create Ticket'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
