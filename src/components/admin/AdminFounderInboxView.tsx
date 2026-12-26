import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  Check,
  ExternalLink,
  Inbox,
  Mail,
  MailOpen,
  RefreshCw,
  Save,
  Search,
  Send,
  Star,
  Trash2,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { cn } from '../../lib/utils';
import {
  FOUNDER_INQUIRY_STATUSES,
  FOUNDER_INQUIRY_TYPES,
  getInquiryStatusLabel,
  getInquiryTypeLabel,
} from '../../lib/founder-constants';
import type {
  FounderInquiryRecord,
  FounderInquiryStats,
  FounderInquiryStatus,
} from '../../types';

interface EmailIntegrationStatus {
  resendConfigured: boolean;
  smtpConfigured: boolean;
  founderEmailEnvConfigured: boolean;
  emailFromConfigured: boolean;
  activeProvider: 'resend' | 'smtp' | 'none';
}

const STATUS_STYLE: Record<FounderInquiryStatus, string> = {
  new: 'text-[#2563EB] dark:text-blue-400',
  in_progress: 'text-amber-700 dark:text-amber-400',
  replied: 'text-emerald-700 dark:text-emerald-400',
  resolved: 'text-[#525D6D] dark:text-slate-400',
  archived: 'text-[#8A94A3] dark:text-slate-500',
};

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function AdminFounderInboxView({
  onUnreadChange,
  onOpenSettings,
}: {
  onUnreadChange?: (count: number) => void;
  onOpenSettings?: () => void;
}) {
  const [inquiries, setInquiries] = useState<FounderInquiryRecord[]>([]);
  const [stats, setStats] = useState<FounderInquiryStats>({
    total: 0,
    unread: 0,
    important: 0,
    newCount: 0,
    inProgressCount: 0,
    repliedCount: 0,
    resolvedCount: 0,
    archivedCount: 0,
  });
  const [countries, setCountries] = useState<string[]>([]);
  const [emailIntegration, setEmailIntegration] = useState<EmailIntegrationStatus | null>(null);
  const [founderEmailConfigured, setFounderEmailConfigured] = useState(true);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [countryFilter, setCountryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('active');
  const [readFilter, setReadFilter] = useState('all');
  const [importantOnly, setImportantOnly] = useState(false);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<FounderInquiryRecord | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [notesDraft, setNotesDraft] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);

  const [replySubject, setReplySubject] = useState('');
  const [replyMessage, setReplyMessage] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    setLoadingList(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (typeFilter !== 'all') qs.set('inquiryType', typeFilter);
      if (countryFilter !== 'all') qs.set('country', countryFilter);
      if (statusFilter !== 'active') qs.set('status', statusFilter);
      if (readFilter !== 'all') qs.set('read', readFilter);
      if (importantOnly) qs.set('important', 'true');

      const res = await authFetch(`/api/admin/founder-inquiries?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to load founder inquiries.');

      const list = (data.inquiries ?? []) as FounderInquiryRecord[];
      setInquiries(list);
      if (data.stats) {
        setStats(data.stats as FounderInquiryStats);
        onUnreadChange?.(Number(data.stats.unread ?? 0));
      }
      if (Array.isArray(data.countries)) setCountries(data.countries as string[]);
      if (data.emailIntegration) setEmailIntegration(data.emailIntegration as EmailIntegrationStatus);
      setFounderEmailConfigured(Boolean(data.founderEmailConfigured));

      setSelectedId((prev) => {
        if (prev && list.some((item) => item.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load founder inquiries.');
    } finally {
      setLoadingList(false);
    }
  }, [countryFilter, importantOnly, onUnreadChange, readFilter, search, statusFilter, typeFilter]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadList();
    }, 180);
    return () => window.clearTimeout(t);
  }, [loadList]);

  const loadDetail = useCallback(async (id: number) => {
    setLoadingDetail(true);
    try {
      const res = await authFetch(`/api/admin/founder-inquiries/${id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to load inquiry.');
      const inq = data.inquiry as FounderInquiryRecord;
      setDetail(inq);
      setNotesDraft(inq.privateNotes || '');
      setReplySubject(`Re: ${inq.subject}`);
      setReplyMessage('');
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load inquiry details.');
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    if (selectedId) {
      void loadDetail(selectedId);
    } else {
      setDetail(null);
    }
  }, [selectedId, loadDetail]);

  async function patchInquiry(
    id: number,
    payload: Partial<{
      status: FounderInquiryStatus;
      isRead: boolean;
      isImportant: boolean;
      privateNotes: string;
    }>,
    successMessage?: string,
  ) {
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch(`/api/admin/founder-inquiries/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update inquiry.');
      const updated = data.inquiry as FounderInquiryRecord;
      if (detail?.id === id) {
        setDetail(updated);
        if (payload.privateNotes !== undefined) setNotesDraft(updated.privateNotes);
      }
      if (successMessage) setNotice(successMessage);
      await loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update inquiry.');
    }
  }

  async function handleSelectInquiry(item: FounderInquiryRecord) {
    setSelectedId(item.id);
    setNotice(null);
    setError(null);
    if (!item.isRead) {
      // Automatically mark as read on open
      try {
        await authFetch(`/api/admin/founder-inquiries/${item.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ isRead: true }),
        });
        setInquiries((prev) =>
          prev.map((row) => (row.id === item.id ? { ...row, isRead: true } : row)),
        );
        setStats((prev) => {
          const nextUnread = Math.max(0, prev.unread - 1);
          onUnreadChange?.(nextUnread);
          return { ...prev, unread: nextUnread };
        });
      } catch {
        // Non-blocking read mark
      }
    }
  }

  async function handleSaveNotes() {
    if (!detail) return;
    setSavingNotes(true);
    try {
      await patchInquiry(detail.id, { privateNotes: notesDraft }, 'Private notes saved.');
    } finally {
      setSavingNotes(false);
    }
  }

  async function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    if (replySubject.trim().length < 2 || replyMessage.trim().length < 5) {
      setError('Please enter both a subject and a reply message (at least 5 characters).');
      return;
    }
    setSendingReply(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch(`/api/admin/founder-inquiries/${detail.id}/reply`, {
        method: 'POST',
        body: JSON.stringify({
          subject: replySubject.trim(),
          message: replyMessage.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not send reply.');
      setDetail(data.inquiry as FounderInquiryRecord);
      setReplyMessage('');
      if (data.delivery?.status === 'sent') {
        setNotice('Reply emailed to sender and logged in inquiry history.');
      } else if (data.delivery?.status === 'failed') {
        setNotice('Reply saved in inbox, but email delivery failed. You can retry or use your email app.');
      } else {
        setNotice(
          'Reply saved and marked as Replied. To send emails automatically, configure Resend or SMTP in Platform Settings.',
        );
      }
      await loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send reply.');
    } finally {
      setSendingReply(false);
    }
  }

  async function handleDelete(id: number) {
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch(`/api/admin/founder-inquiries/${id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not delete inquiry.');
      setNotice('Inquiry permanently deleted.');
      setConfirmDeleteId(null);
      if (selectedId === id) {
        setSelectedId(null);
        setDetail(null);
      }
      await loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete inquiry.');
    }
  }

  function resetFilters() {
    setSearch('');
    setTypeFilter('all');
    setCountryFilter('all');
    setStatusFilter('active');
    setReadFilter('all');
    setImportantOnly(false);
  }

  const mailtoHref = detail
    ? `mailto:${encodeURIComponent(detail.email)}?subject=${encodeURIComponent(
        replySubject || `Re: ${detail.subject} [${detail.referenceCode}]`,
      )}&body=${encodeURIComponent(replyMessage || `Hello ${detail.fullName},\n\n`)}`
    : '#';

  const emailProviderActive = emailIntegration && emailIntegration.activeProvider !== 'none';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#0B0F19] dark:text-white">
            Founder Inbox
          </h2>
          <p className="text-xs text-[#647082] dark:text-slate-400 mt-0.5">
            Direct inquiries submitted to Rudransh Dashora from customers, partners, investors, and international teams.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="h-9 px-3 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-[#374151] dark:text-slate-200 hover:bg-[#F4F6FA] dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Email settings
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadList()}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-[#0B0F19] dark:text-white hover:bg-[#F4F6FA] dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <RefreshCw className={cn('w-3.5 h-3.5', loadingList && 'animate-spin')} />
            Refresh
          </button>
        </div>
      </div>

      {/* Honest Email Provider Status Banner */}
      {emailIntegration && (!emailProviderActive || !founderEmailConfigured) && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <p className="leading-relaxed">
            {!emailProviderActive
              ? 'Inquiries are saved securely in this inbox. To enable automatic email alerts and replies, add RESEND_API_KEY or SMTP_* secrets on the server.'
              : 'Email provider is active, but no founder notification email address is configured yet.'}
          </p>
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="font-semibold underline underline-offset-2 whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              Configure
            </button>
          )}
        </div>
      )}

      {/* Quick KPI Strip (single-elevation row, clickable filters) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Total', value: stats.total, active: statusFilter === 'all' && !importantOnly && readFilter === 'all', onClick: () => { setStatusFilter('all'); setImportantOnly(false); setReadFilter('all'); } },
          { label: 'Unread', value: stats.unread, active: readFilter === 'unread', onClick: () => { setStatusFilter('active'); setImportantOnly(false); setReadFilter('unread'); } },
          { label: 'Important', value: stats.important, active: importantOnly, onClick: () => { setStatusFilter('all'); setImportantOnly(true); setReadFilter('all'); } },
          { label: 'New', value: stats.newCount, active: statusFilter === 'new', onClick: () => { setStatusFilter('new'); setImportantOnly(false); setReadFilter('all'); } },
          { label: 'In Progress', value: stats.inProgressCount, active: statusFilter === 'in_progress', onClick: () => { setStatusFilter('in_progress'); setImportantOnly(false); setReadFilter('all'); } },
          { label: 'Replied', value: stats.repliedCount, active: statusFilter === 'replied', onClick: () => { setStatusFilter('replied'); setImportantOnly(false); setReadFilter('all'); } },
        ].map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={card.onClick}
            className={cn(
              'text-left rounded-xl border px-4 py-3 transition-colors',
              card.active
                ? 'border-[#2563EB] bg-blue-50/50 dark:bg-blue-950/30'
                : 'border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] hover:border-[#CBD5E1] dark:hover:border-slate-700',
            )}
          >
            <p className="text-[11px] font-medium text-[#647082] dark:text-slate-400">{card.label}</p>
            <p className="mt-1 font-mono text-xl font-semibold text-[#0B0F19] dark:text-white tabular-nums">
              {card.value}
            </p>
          </button>
        ))}
      </div>

      {/* Filters Toolbar */}
      <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 text-xs">
        <div className="lg:col-span-4 relative">
          <Search className="w-3.5 h-3.5 text-[#8A94A3] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, company, subject, ref…"
            className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-[#FAFBFD] dark:bg-slate-900 text-[#0B0F19] dark:text-white placeholder:text-[#8A94A3] focus-visible:outline-none focus-visible:border-[#2563EB]"
          />
        </div>

        <select
          aria-label="Filter by inquiry type"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="lg:col-span-2 h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-[#0B0F19] dark:text-white"
        >
          <option value="all">All types</option>
          {FOUNDER_INQUIRY_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by country"
          value={countryFilter}
          onChange={(e) => setCountryFilter(e.target.value)}
          className="lg:col-span-2 h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-[#0B0F19] dark:text-white"
        >
          <option value="all">All countries</option>
          {countries.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="lg:col-span-2 h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-[#0B0F19] dark:text-white"
        >
          <option value="active">Active (non-archived)</option>
          <option value="all">All statuses</option>
          {FOUNDER_INQUIRY_STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>

        <div className="lg:col-span-2 flex items-center gap-2">
          <select
            aria-label="Filter by read status"
            value={readFilter}
            onChange={(e) => setReadFilter(e.target.value)}
            className="flex-1 h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-[#0B0F19] dark:text-white"
          >
            <option value="all">All mail</option>
            <option value="unread">Unread</option>
            <option value="read">Read</option>
          </select>
          <button
            type="button"
            onClick={resetFilters}
            className="h-9 px-2.5 rounded-lg border border-[#DCE1EA] dark:border-slate-700 text-[#525D6D] dark:text-slate-300 hover:bg-[#F4F6FA] dark:hover:bg-slate-800 whitespace-nowrap"
          >
            Reset
          </button>
        </div>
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

      {/* Split Inbox Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Inquiry List */}
        <div className="lg:col-span-5 rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#ECEFF4] dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="font-semibold text-[#0B0F19] dark:text-white">
              Messages
            </span>
            <span className="font-mono text-[11px] text-[#647082] dark:text-slate-400 tabular-nums">
              {inquiries.length} shown
            </span>
          </div>

          <div className="divide-y divide-[#ECEFF4] dark:divide-slate-800 max-h-[680px] overflow-y-auto">
            {loadingList && inquiries.length === 0 ? (
              <p className="p-8 text-center text-xs text-[#647082] dark:text-slate-400">
                Loading founder inquiries…
              </p>
            ) : inquiries.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Inbox className="w-7 h-7 text-[#94A3B8] mx-auto" />
                <p className="text-xs font-medium text-[#0B0F19] dark:text-white">
                  No inquiries match these filters
                </p>
                <p className="text-[11px] text-[#647082] dark:text-slate-400 leading-relaxed">
                  Submissions from the “Connect Directly with the Founder” form will appear here automatically.
                </p>
              </div>
            ) : (
              inquiries.map((item) => {
                const selected = item.id === selectedId;
                return (
                  <div
                    key={item.id}
                    onClick={() => void handleSelectInquiry(item)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        void handleSelectInquiry(item);
                      }
                    }}
                    className={cn(
                      'p-4 transition-colors cursor-pointer space-y-1.5',
                      selected
                        ? 'bg-blue-50/70 dark:bg-blue-950/30'
                        : !item.isRead
                          ? 'bg-[#FAFBFD] dark:bg-slate-900/60 hover:bg-[#F3F6FB] dark:hover:bg-slate-800/70'
                          : 'hover:bg-[#FAFBFD] dark:hover:bg-slate-800/40',
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p
                          className={cn(
                            'text-xs truncate',
                            !item.isRead
                              ? 'font-bold text-[#0B0F19] dark:text-white'
                              : 'font-medium text-[#374151] dark:text-slate-200',
                          )}
                        >
                          {item.fullName}
                          {item.companyName ? (
                            <span className="font-normal text-[#647082] dark:text-slate-400">
                              {' '}
                              · {item.companyName}
                            </span>
                          ) : null}
                        </p>
                        <p className="text-[11px] text-[#647082] dark:text-slate-400 truncate">
                          {item.country} · {getInquiryTypeLabel(item.inquiryType)}
                        </p>
                      </div>

                      <button
                        type="button"
                        aria-label={item.isImportant ? 'Remove important mark' : 'Mark as important'}
                        onClick={(e) => {
                          e.stopPropagation();
                          void patchInquiry(item.id, { isImportant: !item.isImportant });
                        }}
                        className="p-1 rounded hover:bg-[#ECEFF4] dark:hover:bg-slate-700 shrink-0"
                      >
                        <Star
                          className={cn(
                            'w-3.5 h-3.5',
                            item.isImportant
                              ? 'fill-amber-400 text-amber-500'
                              : 'text-[#94A3B8] dark:text-slate-600',
                          )}
                        />
                      </button>
                    </div>

                    <p
                      className={cn(
                        'text-xs truncate',
                        !item.isRead
                          ? 'font-semibold text-[#0B0F19] dark:text-white'
                          : 'text-[#374151] dark:text-slate-300',
                      )}
                    >
                      {item.subject}
                    </p>

                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className={cn('font-medium', STATUS_STYLE[item.status])}>
                        {!item.isRead ? 'Unread · ' : ''}
                        {getInquiryStatusLabel(item.status)}
                      </span>
                      <span className="font-mono text-[10px] text-[#8A94A3] dark:text-slate-500 tabular-nums">
                        {formatDateTime(item.createdAt)}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Detail & Reply Panel */}
        <div className="lg:col-span-7 rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] min-h-[520px]">
          {loadingDetail ? (
            <div className="p-12 text-center text-xs text-[#647082] dark:text-slate-400">
              Loading conversation…
            </div>
          ) : !detail ? (
            <div className="p-12 text-center space-y-2">
              <Mail className="w-7 h-7 text-[#94A3B8] mx-auto" />
              <p className="text-sm font-medium text-[#0B0F19] dark:text-white">
                Select an inquiry to read and reply
              </p>
              <p className="text-xs text-[#647082] dark:text-slate-400">
                Inspect sender details, save private notes, update status, or send a direct response.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#ECEFF4] dark:divide-slate-800">
              {/* Toolbar */}
              <div className="p-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <select
                    aria-label="Inquiry status"
                    value={detail.status}
                    onChange={(e) =>
                      void patchInquiry(
                        detail.id,
                        { status: e.target.value as FounderInquiryStatus },
                        `Status updated to ${getInquiryStatusLabel(e.target.value)}.`,
                      )
                    }
                    className="h-8 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-medium text-[#0B0F19] dark:text-white"
                  >
                    {FOUNDER_INQUIRY_STATUSES.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() =>
                      void patchInquiry(
                        detail.id,
                        { isRead: !detail.isRead },
                        detail.isRead ? 'Marked as unread.' : 'Marked as read.',
                      )
                    }
                    className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#374151] dark:text-slate-200 hover:bg-[#F4F6FA] dark:hover:bg-slate-800"
                  >
                    {detail.isRead ? <Mail className="w-3.5 h-3.5" /> : <MailOpen className="w-3.5 h-3.5" />}
                    {detail.isRead ? 'Mark unread' : 'Mark read'}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      void patchInquiry(
                        detail.id,
                        { isImportant: !detail.isImportant },
                        detail.isImportant ? 'Removed important star.' : 'Marked as important.',
                      )
                    }
                    className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#374151] dark:text-slate-200 hover:bg-[#F4F6FA] dark:hover:bg-slate-800"
                  >
                    <Star
                      className={cn(
                        'w-3.5 h-3.5',
                        detail.isImportant ? 'fill-amber-400 text-amber-500' : 'text-[#647082]',
                      )}
                    />
                    {detail.isImportant ? 'Important' : 'Star'}
                  </button>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  {detail.status !== 'archived' && (
                    <button
                      type="button"
                      onClick={() =>
                        void patchInquiry(detail.id, { status: 'archived' }, 'Inquiry archived.')
                      }
                      className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg border border-[#DCE1EA] dark:border-slate-700 text-[#525D6D] dark:text-slate-300 hover:bg-[#F4F6FA] dark:hover:bg-slate-800"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      Archive
                    </button>
                  )}

                  {confirmDeleteId === detail.id ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleDelete(detail.id)}
                        className="h-8 px-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-medium"
                      >
                        Confirm delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="h-8 px-2 rounded-lg border border-[#DCE1EA] dark:border-slate-700 text-[#525D6D] dark:text-slate-300"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(detail.id)}
                      className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  )}
                </div>
              </div>

              {/* Sender Metadata & Message */}
              <div className="p-5 space-y-5">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#647082] dark:text-slate-400">
                    <span className="font-mono tabular-nums">{detail.referenceCode}</span>
                    <span aria-hidden="true">·</span>
                    <span>{getInquiryTypeLabel(detail.inquiryType)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatDateTime(detail.createdAt)}</span>
                  </div>
                  <h3 className="font-display text-lg font-bold text-[#0B0F19] dark:text-white">
                    {detail.subject}
                  </h3>
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-xs pt-3 border-t border-[#ECEFF4] dark:border-slate-800">
                  <div>
                    <dt className="text-[11px] text-[#647082] dark:text-slate-400">Sender</dt>
                    <dd className="font-medium text-[#0B0F19] dark:text-white mt-0.5">{detail.fullName}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#647082] dark:text-slate-400">Email</dt>
                    <dd className="mt-0.5">
                      <a
                        href={`mailto:${encodeURIComponent(detail.email)}`}
                        className="font-medium text-[#2563EB] dark:text-blue-400 hover:underline break-all"
                      >
                        {detail.email}
                      </a>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#647082] dark:text-slate-400">Company</dt>
                    <dd className="text-[#0B0F19] dark:text-slate-200 mt-0.5">
                      {detail.companyName || 'Not provided'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#647082] dark:text-slate-400">Country</dt>
                    <dd className="text-[#0B0F19] dark:text-slate-200 mt-0.5">{detail.country}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#647082] dark:text-slate-400">Founder alert email</dt>
                    <dd className="text-[#525D6D] dark:text-slate-300 mt-0.5 capitalize">
                      {detail.founderEmailStatus.replace('_', ' ')}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#647082] dark:text-slate-400">Sender confirmation</dt>
                    <dd className="text-[#525D6D] dark:text-slate-300 mt-0.5 capitalize">
                      {detail.confirmationEmailStatus.replace('_', ' ')}
                    </dd>
                  </div>
                </dl>

                <div className="pt-4 border-t border-[#ECEFF4] dark:border-slate-800 space-y-2">
                  <p className="text-[11px] font-medium text-[#647082] dark:text-slate-400">Message</p>
                  <div className="rounded-lg bg-[#FAFBFD] dark:bg-slate-900/70 border border-[#ECEFF4] dark:border-slate-800 p-4 text-sm text-[#0B0F19] dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
                    {detail.message}
                  </div>
                </div>
              </div>

              {/* Private Internal Notes */}
              <div className="p-5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="founder-private-notes"
                    className="text-xs font-semibold text-[#0B0F19] dark:text-white"
                  >
                    Private Notes (Admin Only)
                  </label>
                  <button
                    type="button"
                    disabled={savingNotes}
                    onClick={() => void handleSaveNotes()}
                    className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-[#0B0F19] dark:text-white hover:bg-[#F4F6FA] dark:hover:bg-slate-800 disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingNotes ? 'Saving…' : 'Save note'}
                  </button>
                </div>
                <textarea
                  id="founder-private-notes"
                  rows={2}
                  maxLength={4000}
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  placeholder="Add private follow-up reminders, deal context, or team notes…"
                  className="w-full rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-[#FAFBFD] dark:bg-slate-900 px-3 py-2 text-xs text-[#0B0F19] dark:text-white placeholder:text-[#8A94A3] focus-visible:outline-none focus-visible:border-[#2563EB]"
                />
              </div>

              {/* Reply History */}
              {Array.isArray(detail.replies) && detail.replies.length > 0 && (
                <div className="p-5 space-y-3">
                  <p className="text-xs font-semibold text-[#0B0F19] dark:text-white">
                    Reply History ({detail.replies.length})
                  </p>
                  <div className="space-y-3">
                    {detail.replies.map((rep) => (
                      <div
                        key={rep.id}
                        className="rounded-lg border border-[#ECEFF4] dark:border-slate-800 bg-[#FAFBFD] dark:bg-slate-900/60 p-3.5 text-xs space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#647082] dark:text-slate-400">
                          <span>
                            {rep.adminEmail} · Email: <span className="capitalize">{rep.deliveryStatus.replace('_', ' ')}</span>
                          </span>
                          <span className="font-mono text-[10px] tabular-nums">
                            {formatDateTime(rep.createdAt)}
                          </span>
                        </div>
                        <p className="font-medium text-[#0B0F19] dark:text-white">{rep.subject}</p>
                        <p className="text-[#374151] dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                          {rep.message}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Reply Composer */}
              <form onSubmit={handleSendReply} className="p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#0B0F19] dark:text-white">
                    Reply to {detail.fullName}
                  </p>
                  <span className="text-[11px] text-[#647082] dark:text-slate-400">
                    {emailProviderActive
                      ? `Will email via ${emailIntegration?.activeProvider.toUpperCase()}`
                      : 'Email provider not set — logs reply in DB'}
                  </span>
                </div>

                <input
                  type="text"
                  maxLength={180}
                  value={replySubject}
                  onChange={(e) => setReplySubject(e.target.value)}
                  placeholder="Reply subject"
                  className="w-full h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs text-[#0B0F19] dark:text-white"
                />

                <textarea
                  rows={4}
                  maxLength={5000}
                  value={replyMessage}
                  onChange={(e) => setReplyMessage(e.target.value)}
                  placeholder={`Write your reply to ${detail.fullName}…`}
                  className="w-full rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-xs text-[#0B0F19] dark:text-white placeholder:text-[#8A94A3] focus-visible:outline-none focus-visible:border-[#2563EB]"
                />

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <a
                    href={mailtoHref}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#525D6D] dark:text-slate-300 hover:text-[#2563EB] dark:hover:text-blue-400"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open in email app
                  </a>

                  <div className="flex items-center gap-2">
                    {detail.status !== 'resolved' && (
                      <button
                        type="button"
                        onClick={() =>
                          void patchInquiry(detail.id, { status: 'resolved' }, 'Marked as resolved.')
                        }
                        className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-[#374151] dark:text-slate-200 hover:bg-[#F4F6FA] dark:hover:bg-slate-800"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Resolve
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={sendingReply}
                      className="h-9 px-4 inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {sendingReply ? 'Sending…' : emailProviderActive ? 'Send Reply' : 'Save Reply'}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
