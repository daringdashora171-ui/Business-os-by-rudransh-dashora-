import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Database,
  ExternalLink,
  FilePlus2,
  Globe,
  History,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { cn } from '../../lib/utils';
import type {
  AdminResearchOverviewPayload,
  KnowledgeDocumentRecord,
  KnowledgeDomain,
  KnowledgeSourceRecord,
  KnowledgeUpdateLogRecord,
  ResearchConfigMap,
  ResearchSessionRecord,
} from '../../types';

type TabId = 'overview' | 'config' | 'sources' | 'documents' | 'updates' | 'history';

const TABS: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview & Health', icon: Activity },
  { id: 'config', label: 'Configuration', icon: SlidersHorizontal },
  { id: 'sources', label: 'Approved Sources', icon: Globe },
  { id: 'documents', label: 'Knowledge Base', icon: BookOpen },
  { id: 'updates', label: 'Update Pipeline', icon: RefreshCw },
  { id: 'history', label: 'Research History', icon: History },
];

const DOMAINS: KnowledgeDomain[] = [
  'accounting',
  'finance',
  'corporate_law',
  'taxation',
  'auditing',
  'economics',
  'general',
];

function safeHref(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

export function AdminResearchView() {
  const [tab, setTab] = useState<TabId>('overview');
  const [overview, setOverview] = useState<AdminResearchOverviewPayload | null>(null);
  const [draftConfig, setDraftConfig] = useState<ResearchConfigMap | null>(null);
  const [sources, setSources] = useState<KnowledgeSourceRecord[]>([]);
  const [documents, setDocuments] = useState<KnowledgeDocumentRecord[]>([]);
  const [updateLogs, setUpdateLogs] = useState<KnowledgeUpdateLogRecord[]>([]);
  const [history, setHistory] = useState<ResearchSessionRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);
  const [runningSweep, setRunningSweep] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // New source form
  const [newSource, setNewSource] = useState({
    name: '',
    baseUrl: '',
    jurisdiction: 'India',
    category: 'tax',
    authorityTier: '1_official_regulator',
    description: '',
  });
  const [addingSource, setAddingSource] = useState(false);

  // New document upload form
  const [docForm, setDocForm] = useState({
    title: '',
    domain: 'accounting' as KnowledgeDomain,
    jurisdiction: 'India',
    sourceName: '',
    sourceUrl: '',
    publicationDate: '',
    effectiveDate: '',
    licenseNote: '',
    mimeType: 'text/plain' as 'text/plain' | 'text/markdown' | 'text/csv' | 'text/html' | 'application/pdf',
    textContent: '',
    base64Content: '',
    parentDocumentId: '' as string,
  });
  const [uploadingDoc, setUploadingDoc] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ovRes, srcRes, docRes, updRes, histRes] = await Promise.all([
        authFetch('/api/admin/research/overview'),
        authFetch('/api/admin/research/sources'),
        authFetch('/api/admin/research/documents'),
        authFetch('/api/admin/research/updates'),
        authFetch('/api/admin/research/history'),
      ]);
      if (ovRes.ok) {
        const data = (await ovRes.json()) as AdminResearchOverviewPayload;
        setOverview(data);
        setDraftConfig(data.config);
      }
      if (srcRes.ok) {
        const data = (await srcRes.json()) as { sources: KnowledgeSourceRecord[] };
        setSources(data.sources ?? []);
      }
      if (docRes.ok) {
        const data = (await docRes.json()) as { documents: KnowledgeDocumentRecord[] };
        setDocuments(data.documents ?? []);
      }
      if (updRes.ok) {
        const data = (await updRes.json()) as { logs: KnowledgeUpdateLogRecord[] };
        setUpdateLogs(data.logs ?? []);
      }
      if (histRes.ok) {
        const data = (await histRes.json()) as { sessions: ResearchSessionRecord[] };
        setHistory(data.sessions ?? []);
      }
    } catch {
      setMessage({ kind: 'err', text: 'Failed to load Research Engine data.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  function flash(kind: 'ok' | 'err', text: string) {
    setMessage({ kind, text });
    window.setTimeout(() => setMessage((m) => (m?.text === text ? null : m)), 4500);
  }

  async function handleSaveConfig() {
    if (!draftConfig) return;
    setSavingConfig(true);
    try {
      const res = await authFetch('/api/admin/research/config', {
        method: 'PUT',
        body: JSON.stringify(draftConfig),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save config.');
      setDraftConfig(data.config);
      flash('ok', 'Research Engine configuration saved and audit-logged.');
      void loadAll();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSavingConfig(false);
    }
  }

  async function handleClearCache() {
    setClearingCache(true);
    try {
      const res = await authFetch('/api/admin/research/cache/clear', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to clear cache.');
      flash('ok', `Cleared ${data.clearedEntries ?? 0} cached research entries.`);
      void loadAll();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Cache clear failed.');
    } finally {
      setClearingCache(false);
    }
  }

  async function handleToggleSource(src: KnowledgeSourceRecord) {
    try {
      const res = await authFetch(`/api/admin/research/sources/${src.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !src.enabled }),
      });
      if (!res.ok) throw new Error('Update failed.');
      setSources((prev) => prev.map((s) => (s.id === src.id ? { ...s, enabled: !s.enabled } : s)));
      flash('ok', `${src.name} ${src.enabled ? 'disabled' : 'enabled'}.`);
    } catch {
      flash('err', 'Could not update source.');
    }
  }

  async function handleDeleteSource(src: KnowledgeSourceRecord) {
    try {
      const res = await authFetch(`/api/admin/research/sources/${src.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed.');
      setSources((prev) => prev.filter((s) => s.id !== src.id));
      flash('ok', `Removed ${src.name} from approved sources.`);
    } catch {
      flash('err', 'Could not remove source.');
    }
  }

  async function handleAddSource(e: React.FormEvent) {
    e.preventDefault();
    setAddingSource(true);
    try {
      const res = await authFetch('/api/admin/research/sources', {
        method: 'POST',
        body: JSON.stringify(newSource),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not add source.');
      setSources((prev) => [data.source, ...prev]);
      setNewSource({
        name: '',
        baseUrl: '',
        jurisdiction: 'India',
        category: 'tax',
        authorityTier: '1_official_regulator',
        description: '',
      });
      flash('ok', `Added ${data.source.name} to approved registry.`);
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to add source.');
    } finally {
      setAddingSource(false);
    }
  }

  async function handleRunSweep(sourceIds?: number[]) {
    setRunningSweep(true);
    try {
      const res = await authFetch('/api/admin/research/updates/run', {
        method: 'POST',
        body: JSON.stringify(sourceIds ? { sourceIds, maxSources: sourceIds.length } : { maxSources: 4 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Update check failed.');
      const detected = Array.isArray(data.results)
        ? data.results.filter((r: { status: string }) => r.status === 'update_detected').length
        : 0;
      flash('ok', `Checked ${data.results?.length ?? 0} official sources · ${detected} update(s) detected.`);
      void loadAll();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Update check failed.');
    } finally {
      setRunningSweep(false);
    }
  }

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2.5 * 1024 * 1024) {
      flash('err', 'Please upload a file smaller than 2.5 MB.');
      return;
    }
    const lower = file.name.toLowerCase();
    let mime: typeof docForm.mimeType = 'text/plain';
    if (lower.endsWith('.pdf') || file.type === 'application/pdf') mime = 'application/pdf';
    else if (lower.endsWith('.md')) mime = 'text/markdown';
    else if (lower.endsWith('.csv')) mime = 'text/csv';
    else if (lower.endsWith('.html') || lower.endsWith('.htm')) mime = 'text/html';

    const titleFallback = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
    if (mime === 'application/pdf') {
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const b64 = result.includes(',') ? result.split(',')[1] : result;
        setDocForm((prev) => ({
          ...prev,
          title: prev.title || titleFallback,
          mimeType: mime,
          base64Content: b64,
          textContent: '',
        }));
      };
      reader.readAsDataURL(file);
    } else {
      const reader = new FileReader();
      reader.onload = () => {
        const txt = typeof reader.result === 'string' ? reader.result : '';
        setDocForm((prev) => ({
          ...prev,
          title: prev.title || titleFallback,
          mimeType: mime,
          textContent: txt,
          base64Content: '',
        }));
      };
      reader.readAsText(file);
    }
  }

  async function handleUploadDoc(e: React.FormEvent) {
    e.preventDefault();
    setUploadingDoc(true);
    try {
      const res = await authFetch('/api/admin/research/documents', {
        method: 'POST',
        body: JSON.stringify({
          title: docForm.title,
          domain: docForm.domain,
          jurisdiction: docForm.jurisdiction,
          sourceName: docForm.sourceName || 'Official Global Reference',
          sourceUrl: docForm.sourceUrl,
          publicationDate: docForm.publicationDate,
          effectiveDate: docForm.effectiveDate,
          licenseNote: docForm.licenseNote,
          mimeType: docForm.mimeType,
          textContent: docForm.textContent || undefined,
          base64Content: docForm.base64Content || undefined,
          parentDocumentId: docForm.parentDocumentId ? Number(docForm.parentDocumentId) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Document indexing failed.');
      flash('ok', `Indexed "${data.document.title}" (v${data.document.versionNumber}, ${data.document.chunkCount} chunks).`);
      setDocForm({
        title: '',
        domain: 'accounting',
        jurisdiction: 'India',
        sourceName: '',
        sourceUrl: '',
        publicationDate: '',
        effectiveDate: '',
        licenseNote: '',
        mimeType: 'text/plain',
        textContent: '',
        base64Content: '',
        parentDocumentId: '',
      });
      void loadAll();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadingDoc(false);
    }
  }

  async function handleDeleteDoc(doc: KnowledgeDocumentRecord) {
    try {
      const res = await authFetch(`/api/admin/research/documents/${doc.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed.');
      setDocuments((prev) => prev.filter((d) => d.id !== doc.id));
      flash('ok', `Deleted "${doc.title}".`);
    } catch {
      flash('err', 'Could not delete document.');
    }
  }

  if (loading && !overview) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-xs text-[#647082] dark:text-slate-400">
        <Loader2 className="w-4 h-4 animate-spin" />
        Loading Global Expert Research Engine…
      </div>
    );
  }

  const m = overview?.metrics;
  const p = overview?.providers;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-[#0B0F19] dark:text-white">
            OSCAR Research Engine
          </h2>
          <p className="text-xs text-[#647082] dark:text-slate-400 mt-1">
            Control live internet grounding, approved regulatory sources, hybrid knowledge base indexing, update sweeps, and cost guardrails.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleRunSweep()}
            disabled={runningSweep}
            className="h-9 px-3.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            {runningSweep ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            Check Updates Now
          </button>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="h-9 px-3 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-[#374151] dark:text-slate-200 hover:bg-[#F7F8FA] dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {message && (
        <div
          className={cn(
            'rounded-xl border px-4 py-2.5 text-xs flex items-center gap-2',
            message.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-200'
              : 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-200',
          )}
        >
          {message.kind === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{message.text}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-[#E6E9EF] dark:border-slate-800 overflow-x-auto pb-px">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                'px-3.5 py-2.5 text-xs font-medium whitespace-nowrap inline-flex items-center gap-2 border-b-2 transition-colors',
                active
                  ? 'border-[#2563EB] text-[#2563EB] dark:text-blue-400'
                  : 'border-transparent text-[#647082] dark:text-slate-400 hover:text-[#0B0F19] dark:hover:text-white',
              )}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Overview & Health */}
      {tab === 'overview' && m && p && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: 'Total Research Queries', value: m.totalQueries, sub: `${m.failedQueries} failed` },
              { label: 'Citation Coverage', value: `${m.citationCoveragePct}%`, sub: 'Verified source rate' },
              { label: 'Cache Hit Rate', value: `${m.cacheHitRatePct}%`, sub: `${m.activeCacheEntries} active cached` },
              { label: 'Avg Latency', value: `${m.avgLatencyMs} ms`, sub: `Est. cost $${m.estimatedCostUsd.toFixed(4)}` },
              { label: 'Approved Sources', value: `${m.enabledSourcesCount}/${m.approvedSourcesCount}`, sub: 'Official regulators' },
              { label: 'Indexed Documents', value: m.documentsCount, sub: `${m.globalDocumentsCount} global · ${m.businessDocumentsCount} workspace` },
              { label: 'RAG Chunks', value: m.chunksCount, sub: 'Hybrid semantic + keyword' },
              { label: 'Updates Detected', value: m.updatesDetectedCount, sub: m.lastUpdateCheckAt ? `Last ${new Date(m.lastUpdateCheckAt).toLocaleDateString()}` : 'Not swept yet' },
            ].map((card) => (
              <div
                key={card.label}
                className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4"
              >
                <p className="text-[11px] text-[#647082] dark:text-slate-400">{card.label}</p>
                <p className="font-display text-2xl font-semibold text-[#0B0F19] dark:text-white mt-1 tabular-nums">
                  {card.value}
                </p>
                <p className="text-[11px] text-[#647082] dark:text-slate-500 mt-1">{card.sub}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-[#0B0F19] dark:text-white inline-flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#2563EB]" />
                  Server Provider Status
                </h3>
                <span className="text-[10px] font-mono text-[#647082] dark:text-slate-500">
                  Configured via server env
                </span>
              </div>
              <div className="divide-y divide-[#ECEFF4] dark:divide-slate-800 text-xs">
                {[
                  { label: 'Gemini AI Reasoning Engine', ok: p.geminiConfigured },
                  { label: 'Live Google Search Grounding', ok: p.googleSearchGrounding },
                  { label: 'Semantic Embeddings (gemini-embedding-2)', ok: p.embeddingsConfigured },
                  { label: 'Optional Tavily Search Key', ok: p.tavilyConfigured },
                  { label: 'Optional Brave Search Key', ok: p.braveSearchConfigured },
                ].map((row) => (
                  <div key={row.label} className="py-2.5 flex items-center justify-between">
                    <span className="text-[#374151] dark:text-slate-200">{row.label}</span>
                    <span
                      className={cn(
                        'font-mono text-[11px] font-medium',
                        row.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-[#647082] dark:text-slate-500',
                      )}
                    >
                      {row.ok ? 'Connected' : 'Not configured'}
                    </span>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => void handleClearCache()}
                disabled={clearingCache}
                className="mt-2 h-8 px-3 rounded-lg border border-[#DCE1EA] dark:border-slate-700 text-xs font-medium text-[#374151] dark:text-slate-200 hover:bg-[#F7F8FA] dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
              >
                <Database className="w-3.5 h-3.5" />
                {clearingCache ? 'Clearing…' : 'Clear Research Cache'}
              </button>
            </div>

            <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 space-y-3">
              <h3 className="font-display text-sm font-semibold text-[#0B0F19] dark:text-white">
                Query Distribution by Domain
              </h3>
              {overview.domainBreakdown.length === 0 ? (
                <p className="text-xs text-[#647082] dark:text-slate-400 py-6">
                  No research queries recorded yet. Ask OSCAR a CA, CFA, tax, corporate law, or current-events question to populate telemetry.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {overview.domainBreakdown.map((d) => {
                    const pct = m.totalQueries > 0 ? Math.round((d.count / m.totalQueries) * 100) : 0;
                    return (
                      <div key={d.domain} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="capitalize text-[#374151] dark:text-slate-200">
                            {d.domain.replace(/_/g, ' ')}
                          </span>
                          <span className="font-mono text-[#647082] dark:text-slate-400 tabular-nums">
                            {d.count} ({pct}%)
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#ECEFF4] dark:bg-slate-800 overflow-hidden">
                          <div className="h-full rounded-full bg-[#2563EB]" style={{ width: `${Math.max(pct, 3)}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {overview.recentErrors.length > 0 && (
                <div className="pt-3 border-t border-[#ECEFF4] dark:border-slate-800 space-y-1.5">
                  <p className="text-[11px] font-medium text-red-600 dark:text-red-400">Recent Research Errors</p>
                  {overview.recentErrors.slice(0, 3).map((e) => (
                    <div key={e.id} className="text-[11px] text-[#525D6D] dark:text-slate-400 truncate">
                      <span className="font-mono text-red-500">!</span> {e.query} — {e.errorMessage}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Configuration */}
      {tab === 'config' && draftConfig && (
        <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              { key: 'enabled', label: 'Enable Expert Research Engine' },
              { key: 'liveSearchEnabled', label: 'Live Internet Search' },
              { key: 'geminiGroundingEnabled', label: 'Gemini Google Search Grounding' },
              { key: 'knowledgeBaseEnabled', label: 'Hybrid Knowledge Base RAG' },
              { key: 'autoFreshnessDetection', label: 'Auto Freshness Detection' },
            ].map((item) => {
              const k = item.key as keyof Pick<
                ResearchConfigMap,
                'enabled' | 'liveSearchEnabled' | 'geminiGroundingEnabled' | 'knowledgeBaseEnabled' | 'autoFreshnessDetection'
              >;
              return (
                <label
                  key={item.key}
                  className="flex items-center justify-between gap-3 rounded-lg border border-[#E6E9EF] dark:border-slate-800 p-3 text-xs cursor-pointer"
                >
                  <span className="text-[#374151] dark:text-slate-200 font-medium">{item.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(draftConfig[k])}
                    onChange={(e) => setDraftConfig({ ...draftConfig, [k]: e.target.checked })}
                    className="h-4 w-4 accent-[#2563EB]"
                  />
                </label>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <label className="space-y-1.5 text-xs">
              <span className="text-[#525D6D] dark:text-slate-400 font-medium">Primary Research Model</span>
              <select
                value={draftConfig.preferredModel}
                onChange={(e) =>
                  setDraftConfig({
                    ...draftConfig,
                    preferredModel: e.target.value as 'gemini-helium' | 'gemini-3.5-flash-lite',
                  })
                }
                className="w-full h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs"
              >
                <option value="gemini-helium">gemini-helium (Expert reasoning)</option>
                <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Fast & low cost)</option>
              </select>
            </label>

            <label className="space-y-1.5 text-xs">
              <span className="text-[#525D6D] dark:text-slate-400 font-medium">Default Thinking Level</span>
              <select
                value={draftConfig.defaultThinkingLevel}
                onChange={(e) =>
                  setDraftConfig({
                    ...draftConfig,
                    defaultThinkingLevel: e.target.value as ResearchConfigMap['defaultThinkingLevel'],
                  })
                }
                className="w-full h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs"
              >
                <option value="minimal">Minimal (Fastest)</option>
                <option value="low">Low (Balanced)</option>
                <option value="medium">Medium (Deep analysis)</option>
                <option value="high">High (Complex multi-step)</option>
              </select>
            </label>

            <label className="space-y-1.5 text-xs">
              <span className="text-[#525D6D] dark:text-slate-400 font-medium">Cache TTL (minutes)</span>
              <input
                type="number"
                min={0}
                max={1440}
                value={draftConfig.cacheTtlMinutes}
                onChange={(e) => setDraftConfig({ ...draftConfig, cacheTtlMinutes: Number(e.target.value) || 0 })}
                className="w-full h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs"
              />
            </label>

            <label className="space-y-1.5 text-xs">
              <span className="text-[#525D6D] dark:text-slate-400 font-medium">Daily Research Quota / User</span>
              <input
                type="number"
                min={1}
                max={500}
                value={draftConfig.maxDailyResearchPerUser}
                onChange={(e) =>
                  setDraftConfig({ ...draftConfig, maxDailyResearchPerUser: Number(e.target.value) || 1 })
                }
                className="w-full h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs"
              />
            </label>

            <label className="space-y-1.5 text-xs">
              <span className="text-[#525D6D] dark:text-slate-400 font-medium">Max Citations / Answer</span>
              <input
                type="number"
                min={1}
                max={15}
                value={draftConfig.maxCitationsPerAnswer}
                onChange={(e) =>
                  setDraftConfig({ ...draftConfig, maxCitationsPerAnswer: Number(e.target.value) || 1 })
                }
                className="w-full h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs"
              />
            </label>

            <label className="space-y-1.5 text-xs">
              <span className="text-[#525D6D] dark:text-slate-400 font-medium">Update Check Interval (hrs)</span>
              <input
                type="number"
                min={1}
                max={168}
                value={draftConfig.updateScheduleHours}
                onChange={(e) =>
                  setDraftConfig({ ...draftConfig, updateScheduleHours: Number(e.target.value) || 24 })
                }
                className="w-full h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs"
              />
            </label>
          </div>

          <div className="space-y-3 pt-2 border-t border-[#ECEFF4] dark:border-slate-800">
            <h4 className="font-display text-sm font-semibold text-[#0B0F19] dark:text-white">
              Domain-Specific System Instructions
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {DOMAINS.map((domain) => (
                <label key={domain} className="space-y-1 text-xs">
                  <span className="capitalize font-medium text-[#525D6D] dark:text-slate-400">
                    {domain.replace(/_/g, ' ')}
                  </span>
                  <textarea
                    rows={2}
                    value={draftConfig.domainInstructions?.[domain] ?? ''}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        domainInstructions: {
                          ...draftConfig.domainInstructions,
                          [domain]: e.target.value,
                        },
                      })
                    }
                    className="w-full rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 text-xs"
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void handleSaveConfig()}
              disabled={savingConfig}
              className="h-9 px-4 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {savingConfig ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              Save Configuration
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: Approved Sources Registry */}
      {tab === 'sources' && (
        <div className="space-y-6">
          <form
            onSubmit={handleAddSource}
            className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 space-y-4"
          >
            <h3 className="font-display text-sm font-semibold text-[#0B0F19] dark:text-white inline-flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#2563EB]" />
              Add Approved Official Source
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                required
                placeholder="Source name (e.g. Monetary Authority of Singapore)"
                value={newSource.name}
                onChange={(e) => setNewSource({ ...newSource, name: e.target.value })}
                className="h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs"
              />
              <input
                required
                type="url"
                placeholder="https://www.mas.gov.sg"
                value={newSource.baseUrl}
                onChange={(e) => setNewSource({ ...newSource, baseUrl: e.target.value })}
                className="h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs"
              />
              <input
                required
                placeholder="Jurisdiction"
                value={newSource.jurisdiction}
                onChange={(e) => setNewSource({ ...newSource, jurisdiction: e.target.value })}
                className="h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs"
              />
              <select
                value={newSource.authorityTier}
                onChange={(e) => setNewSource({ ...newSource, authorityTier: e.target.value })}
                className="h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs"
              >
                <option value="1_official_regulator">Official Regulator</option>
                <option value="2_standard_setter">Standard Setter</option>
                <option value="3_multilateral">Multilateral Body</option>
                <option value="4_verified_reference">Approved Reference</option>
              </select>
            </div>
            <div className="flex flex-wrap gap-3 items-center justify-between">
              <input
                placeholder="Brief scope description…"
                value={newSource.description}
                onChange={(e) => setNewSource({ ...newSource, description: e.target.value })}
                className="flex-1 min-w-[220px] h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs"
              />
              <button
                type="submit"
                disabled={addingSource}
                className="h-9 px-4 rounded-lg bg-[#0B0F19] dark:bg-blue-600 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {addingSource ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                Add Source
              </button>
            </div>
          </form>

          <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#ECEFF4] dark:border-slate-800 text-[11px] uppercase tracking-wider text-[#647082] dark:text-slate-400">
                <tr>
                  <th className="py-3 px-4">Source</th>
                  <th className="py-3 px-4">Jurisdiction</th>
                  <th className="py-3 px-4">Authority</th>
                  <th className="py-3 px-4">Last Checked</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEFF4] dark:divide-slate-800">
                {sources.map((src) => {
                  const link = safeHref(src.baseUrl);
                  return (
                    <tr key={src.id} className="hover:bg-[#FAFBFD] dark:hover:bg-slate-900/60">
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#0B0F19] dark:text-white flex items-center gap-1.5">
                          <span>{src.name}</span>
                          {link && (
                            <a href={link} target="_blank" rel="noopener noreferrer" className="text-[#2563EB]">
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                        <p className="text-[11px] text-[#647082] dark:text-slate-400 font-mono">{src.domain}</p>
                      </td>
                      <td className="py-3 px-4 text-[#374151] dark:text-slate-300">{src.jurisdiction}</td>
                      <td className="py-3 px-4 font-mono text-[11px] text-[#647082] dark:text-slate-400">
                        {src.authorityTier.replace(/^\d+_/, '').replace(/_/g, ' ')}
                      </td>
                      <td className="py-3 px-4 text-[11px] text-[#647082] dark:text-slate-400">
                        {src.lastCheckedAt ? new Date(src.lastCheckedAt).toLocaleDateString() : 'Pending'}
                        {src.lastUpdateStatus === 'update_detected' && (
                          <span className="ml-2 text-blue-600 dark:text-blue-400 font-medium">Update found</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => void handleRunSweep([src.id])}
                          disabled={runningSweep}
                          className="text-[11px] font-medium text-[#2563EB] hover:underline"
                        >
                          Check
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleSource(src)}
                          className="text-[11px] font-medium text-[#525D6D] dark:text-slate-300 hover:underline"
                        >
                          {src.enabled ? 'Disable' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSource(src)}
                          aria-label={`Remove ${src.name}`}
                          className="text-[#647082] hover:text-red-600 align-middle"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: Knowledge Base Documents */}
      {tab === 'documents' && (
        <div className="space-y-6">
          <form
            onSubmit={handleUploadDoc}
            className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-[#0B0F19] dark:text-white inline-flex items-center gap-2">
                <FilePlus2 className="w-4 h-4 text-[#2563EB]" />
                Index Global Professional Document
              </h3>
              <label className="h-8 px-3 rounded-lg border border-[#DCE1EA] dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#F7F8FA] dark:hover:bg-slate-800">
                <Upload className="w-3.5 h-3.5" />
                Attach PDF / TXT / MD / CSV / HTML
                <input
                  type="file"
                  accept=".pdf,.txt,.md,.csv,.html,.htm"
                  className="hidden"
                  onChange={handleFileSelect}
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                required
                placeholder="Document title (e.g. Ind AS 115 Revenue)"
                value={docForm.title}
                onChange={(e) => setDocForm({ ...docForm, title: e.target.value })}
                className="h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs"
              />
              <select
                value={docForm.domain}
                onChange={(e) => setDocForm({ ...docForm, domain: e.target.value as KnowledgeDomain })}
                className="h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs"
              >
                {DOMAINS.map((d) => (
                  <option key={d} value={d}>
                    {d.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
              <input
                placeholder="Jurisdiction (e.g. India, Global)"
                value={docForm.jurisdiction}
                onChange={(e) => setDocForm({ ...docForm, jurisdiction: e.target.value })}
                className="h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs"
              />
              <input
                placeholder="Source / Publisher (e.g. ICAI, IFRS)"
                value={docForm.sourceName}
                onChange={(e) => setDocForm({ ...docForm, sourceName: e.target.value })}
                className="h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs"
              />
              <input
                placeholder="Official source URL (optional)"
                value={docForm.sourceUrl}
                onChange={(e) => setDocForm({ ...docForm, sourceUrl: e.target.value })}
                className="h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs"
              />
              <input
                type="date"
                placeholder="Publication date"
                value={docForm.publicationDate}
                onChange={(e) => setDocForm({ ...docForm, publicationDate: e.target.value })}
                className="h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs"
              />
              <input
                placeholder="License / Copyright note (optional)"
                value={docForm.licenseNote}
                onChange={(e) => setDocForm({ ...docForm, licenseNote: e.target.value })}
                className="h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs"
              />
              <select
                value={docForm.parentDocumentId}
                onChange={(e) => setDocForm({ ...docForm, parentDocumentId: e.target.value })}
                className="h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs"
              >
                <option value="">New standalone document</option>
                {documents
                  .filter((d) => d.scope === 'global' && d.isLatest)
                  .map((d) => (
                    <option key={d.id} value={String(d.id)}>
                      New version of: {d.title} (v{d.versionNumber})
                    </option>
                  ))}
              </select>
            </div>

            {docForm.base64Content ? (
              <div className="rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 px-3 py-2 text-xs text-blue-800 dark:text-blue-200">
                PDF attached and ready for Gemini extraction ({Math.round((docForm.base64Content.length * 0.75) / 1024)} KB).
              </div>
            ) : (
              <textarea
                rows={4}
                placeholder="Paste authoritative text, guidance notes, circulars, accounting standard excerpts, or upload a file above…"
                value={docForm.textContent}
                onChange={(e) => setDocForm({ ...docForm, textContent: e.target.value })}
                className="w-full rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 p-3 text-xs"
              />
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={uploadingDoc || (!docForm.textContent.trim() && !docForm.base64Content)}
                className="h-9 px-4 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {uploadingDoc ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                {uploadingDoc ? 'Extracting & Embedding…' : 'Index Document'}
              </button>
            </div>
          </form>

          <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#ECEFF4] dark:border-slate-800 text-[11px] uppercase tracking-wider text-[#647082] dark:text-slate-400">
                <tr>
                  <th className="py-3 px-4">Document</th>
                  <th className="py-3 px-4">Scope</th>
                  <th className="py-3 px-4">Domain · Jurisdiction</th>
                  <th className="py-3 px-4">Version</th>
                  <th className="py-3 px-4">Chunks</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEFF4] dark:divide-slate-800">
                {documents.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[#647082] dark:text-slate-400">
                      No documents indexed yet. Upload an official PDF or paste reference text above.
                    </td>
                  </tr>
                ) : (
                  documents.map((doc) => (
                    <tr key={doc.id} className="hover:bg-[#FAFBFD] dark:hover:bg-slate-900/60">
                      <td className="py-3 px-4">
                        <p className="font-medium text-[#0B0F19] dark:text-white">{doc.title}</p>
                        <p className="text-[11px] text-[#647082] dark:text-slate-400">
                          {doc.sourceName}
                          {doc.publicationDate ? ` · ${doc.publicationDate}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] capitalize">{doc.scope}</td>
                      <td className="py-3 px-4 text-[#374151] dark:text-slate-300">
                        {doc.domain.replace(/_/g, ' ')} · {doc.jurisdiction}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px]">
                        v{doc.versionNumber} {doc.isLatest ? '(latest)' : '(archived)'}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] tabular-nums">{doc.chunkCount}</td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => void handleDeleteDoc(doc)}
                          className="text-[#647082] hover:text-red-600"
                          aria-label={`Delete ${doc.title}`}
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: Update Pipeline Logs */}
      {tab === 'updates' && (
        <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#ECEFF4] dark:border-slate-800 text-[11px] uppercase tracking-wider text-[#647082] dark:text-slate-400">
              <tr>
                <th className="py-3 px-4">Source</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Summary / Detected Update</th>
                <th className="py-3 px-4">Checked</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEFF4] dark:divide-slate-800">
              {updateLogs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-[#647082] dark:text-slate-400">
                    No update sweeps executed yet. Click &ldquo;Check Updates Now&rdquo; to scan approved official regulators.
                  </td>
                </tr>
              ) : (
                updateLogs.map((log) => {
                  const link = log.detectedUrl ? safeHref(log.detectedUrl) : null;
                  return (
                    <tr key={log.id}>
                      <td className="py-3 px-4">
                        <p className="font-medium text-[#0B0F19] dark:text-white">{log.sourceName}</p>
                        <p className="text-[11px] text-[#647082] dark:text-slate-400">{log.jurisdiction}</p>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px]">
                        <span
                          className={cn(
                            log.status === 'update_detected'
                              ? 'text-blue-600 dark:text-blue-400 font-semibold'
                              : log.status === 'failed'
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-emerald-600 dark:text-emerald-400',
                          )}
                        >
                          {log.status.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="py-3 px-4 max-w-md">
                        {log.detectedTitle && (
                          <p className="font-medium text-[#0B0F19] dark:text-white flex items-center gap-1">
                            {log.detectedTitle}
                            {link && (
                              <a href={link} target="_blank" rel="noopener noreferrer" className="text-[#2563EB]">
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </p>
                        )}
                        <p className="text-[11px] text-[#525D6D] dark:text-slate-400">{log.summary}</p>
                      </td>
                      <td className="py-3 px-4 text-[11px] text-[#647082] dark:text-slate-400 whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 6: Research History */}
      {tab === 'history' && (
        <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#ECEFF4] dark:border-slate-800 text-[11px] uppercase tracking-wider text-[#647082] dark:text-slate-400">
              <tr>
                <th className="py-3 px-4">Query</th>
                <th className="py-3 px-4">Domain · Jurisdiction</th>
                <th className="py-3 px-4">Citations</th>
                <th className="py-3 px-4">Confidence</th>
                <th className="py-3 px-4">Latency</th>
                <th className="py-3 px-4">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEFF4] dark:divide-slate-800">
              {history.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#647082] dark:text-slate-400">
                    No research sessions logged yet.
                  </td>
                </tr>
              ) : (
                history.map((s) => (
                  <tr key={s.id}>
                    <td className="py-3 px-4 max-w-sm">
                      <p className="font-medium text-[#0B0F19] dark:text-white truncate">{s.query}</p>
                      <p className="text-[10px] font-mono text-[#647082] dark:text-slate-400">
                        {s.scope} · {s.modelUsed} {s.cacheHit ? '· cache' : ''}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-[#374151] dark:text-slate-300">
                      {s.domain.replace(/_/g, ' ')} · {s.jurisdiction}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums">{s.citationsCount}</td>
                    <td className="py-3 px-4 font-mono capitalize">{s.confidenceLevel}</td>
                    <td className="py-3 px-4 font-mono tabular-nums">{s.latencyMs}ms</td>
                    <td className="py-3 px-4 text-[11px] text-[#647082] dark:text-slate-400 whitespace-nowrap">
                      {new Date(s.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
