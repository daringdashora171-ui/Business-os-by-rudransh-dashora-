import React, { useCallback, useEffect, useState } from 'react';
import { Eye, History, RotateCcw, Save, Send, X } from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { cn } from '../../lib/utils';
import type { CmsSectionRecord, CmsVersionRecord } from '../../types';

function safeUrlLabel(val: unknown): string {
  const s = typeof val === 'string' ? val.trim() : '';
  if (/^(javascript|data|vbscript):/i.test(s)) return '#blocked';
  return s;
}

export function AdminCmsView({ onPublished }: { onPublished?: () => void }) {
  const [sections, setSections] = useState<CmsSectionRecord[]>([]);
  const [selectedKey, setSelectedKey] = useState<string>('hero');
  const [draftObj, setDraftObj] = useState<Record<string, unknown>>({});
  const [jsonMode, setJsonMode] = useState(false);
  const [jsonText, setJsonText] = useState('{}');
  const [publishNote, setPublishNote] = useState('');

  const [versions, setVersions] = useState<CmsVersionRecord[]>([]);
  const [showVersions, setShowVersions] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadSections = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/admin/cms');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load CMS sections.');
      const list = (data.sections ?? []) as CmsSectionRecord[];
      setSections(list);
      const current = list.find((s) => s.sectionKey === selectedKey) ?? list[0];
      if (current) {
        setSelectedKey(current.sectionKey);
        setDraftObj(current.draft ?? {});
        setJsonText(JSON.stringify(current.draft ?? {}, null, 2));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load CMS sections.');
    } finally {
      setLoading(false);
    }
  }, [selectedKey]);

  useEffect(() => {
    void loadSections();
  }, [loadSections]);

  const activeSection = sections.find((s) => s.sectionKey === selectedKey) ?? null;

  function selectSection(s: CmsSectionRecord) {
    setSelectedKey(s.sectionKey);
    setDraftObj(s.draft ?? {});
    setJsonText(JSON.stringify(s.draft ?? {}, null, 2));
    setJsonMode(false);
    setShowVersions(false);
    setError(null);
    setNotice(null);
  }

  function updateField(key: string, value: unknown) {
    const next = { ...draftObj, [key]: value };
    setDraftObj(next);
    setJsonText(JSON.stringify(next, null, 2));
  }

  async function saveDraft(): Promise<boolean> {
    setSaving(true);
    setError(null);
    setNotice(null);
    let payload = draftObj;
    if (jsonMode) {
      try {
        const parsed = JSON.parse(jsonText);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('JSON must be an object.');
        }
        payload = parsed as Record<string, unknown>;
        setDraftObj(payload);
      } catch {
        setError('Invalid JSON format. Fix syntax errors before saving.');
        setSaving(false);
        return false;
      }
    }
    try {
      const res = await authFetch(`/api/admin/cms/${selectedKey}`, {
        method: 'PUT',
        body: JSON.stringify({ draft: payload }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save draft.');
      setSections(data.sections ?? []);
      setNotice('Draft saved safely. Review with Preview before publishing live.');
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save draft.');
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handlePublish() {
    const saved = await saveDraft();
    if (!saved) return;
    setSaving(true);
    setError(null);
    try {
      const res = await authFetch(`/api/admin/cms/${selectedKey}/publish`, {
        method: 'POST',
        body: JSON.stringify({ note: publishNote.trim() || 'Published from Admin CMS' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Publish failed.');
      setSections(data.sections ?? []);
      setPublishNote('');
      setNotice(`Published live as version v${data.versionNumber}.`);
      onPublished?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Publish failed.');
    } finally {
      setSaving(false);
    }
  }

  async function openHistory() {
    setShowVersions(true);
    try {
      const res = await authFetch(`/api/admin/cms/${selectedKey}/versions`);
      const data = await res.json();
      if (res.ok) setVersions(data.versions ?? []);
    } catch {
      setError('Could not load version history.');
    }
  }

  async function handleRollback(versionId: number) {
    setSaving(true);
    setError(null);
    try {
      const res = await authFetch(`/api/admin/cms/${selectedKey}/rollback/${versionId}`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Rollback failed.');
      const nextSections = (data.sections ?? []) as CmsSectionRecord[];
      setSections(nextSections);
      const updated = nextSections.find((s) => s.sectionKey === selectedKey);
      if (updated) {
        setDraftObj(updated.draft ?? {});
        setJsonText(JSON.stringify(updated.draft ?? {}, null, 2));
      }
      setNotice(`Rolled back and republished snapshot (v${data.versionNumber}).`);
      setShowVersions(false);
      onPublished?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rollback failed.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight text-[#0B0F19] dark:text-white">
          Website Content Manager (CMS)
        </h2>
        <p className="text-xs text-[#647082] dark:text-slate-400 mt-0.5">
          Edit copy, announcement bars, FAQs, legal pages, and SEO metadata with Draft → Preview → Publish and version rollback. CMS edits never modify code or security settings.
        </p>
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Section List */}
        <div className="lg:col-span-4 rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#ECEFF4] dark:border-slate-800 text-xs font-semibold text-[#0B0F19] dark:text-white">
            Site Sections ({sections.length})
          </div>
          <div className="max-h-[560px] overflow-y-auto divide-y divide-[#ECEFF4] dark:divide-slate-800">
            {loading && sections.length === 0 ? (
              <p className="p-4 text-xs text-[#647082] dark:text-slate-400">Loading sections…</p>
            ) : (
              sections.map((s) => (
                <button
                  key={s.sectionKey}
                  type="button"
                  onClick={() => selectSection(s)}
                  className={cn(
                    'w-full text-left px-4 py-3 transition-colors flex items-center justify-between gap-2',
                    selectedKey === s.sectionKey
                      ? 'bg-[#EEF2FF] dark:bg-blue-950/50 text-[#1D4ED8] dark:text-blue-300'
                      : 'hover:bg-[#F7F8FA] dark:hover:bg-slate-800/60 text-[#374151] dark:text-slate-200',
                  )}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium truncate">{s.title}</p>
                    <p className="text-[11px] font-mono text-[#647082] dark:text-slate-400 truncate">
                      {s.sectionKey}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'text-[10px] font-medium shrink-0',
                      s.hasUnpublishedChanges
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400',
                    )}
                  >
                    {s.hasUnpublishedChanges ? 'Draft' : 'Live'}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Editor */}
        <div className="lg:col-span-8 rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 space-y-5">
          {activeSection && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#ECEFF4] dark:border-slate-800">
                <div>
                  <h3 className="text-base font-semibold text-[#0B0F19] dark:text-white">
                    {activeSection.title}
                  </h3>
                  <p className="text-[11px] text-[#647082] dark:text-slate-400 mt-0.5">
                    Updated by {activeSection.updatedBy || 'system'} ·{' '}
                    {activeSection.hasUnpublishedChanges ? 'Unpublished draft changes' : 'Synced with live site'}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!jsonMode) setJsonText(JSON.stringify(draftObj, null, 2));
                      setJsonMode((v) => !v);
                    }}
                    className="h-8 px-2.5 rounded-lg border border-[#DCE1EA] dark:border-slate-700 text-[11px] font-medium text-[#525D6D] dark:text-slate-300"
                  >
                    {jsonMode ? 'Visual editor' : 'JSON view'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewOpen(true)}
                    className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg border border-[#DCE1EA] dark:border-slate-700 text-[11px] font-medium text-[#0B0F19] dark:text-slate-200"
                  >
                    <Eye className="w-3.5 h-3.5" /> Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => void openHistory()}
                    className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg border border-[#DCE1EA] dark:border-slate-700 text-[11px] font-medium text-[#0B0F19] dark:text-slate-200"
                  >
                    <History className="w-3.5 h-3.5" /> History
                  </button>
                </div>
              </div>

              {jsonMode ? (
                <textarea
                  value={jsonText}
                  onChange={(e) => setJsonText(e.target.value)}
                  rows={16}
                  className="w-full rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-[#FAFBFD] dark:bg-slate-950 p-3 text-xs font-mono text-[#0B0F19] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
                />
              ) : (
                <div className="space-y-4">
                  {Object.entries(draftObj).map(([key, value]) => {
                    const label = key.replace(/([A-Z])/g, ' $1').replace(/_/g, ' ');
                    if (typeof value === 'boolean') {
                      return (
                        <label
                          key={key}
                          className="flex items-center justify-between gap-4 py-2 px-3 rounded-lg border border-[#ECEFF4] dark:border-slate-800 text-xs cursor-pointer"
                        >
                          <span className="font-medium capitalize text-[#0B0F19] dark:text-white">
                            {label}
                          </span>
                          <input
                            type="checkbox"
                            checked={value}
                            onChange={(e) => updateField(key, e.target.checked)}
                            className="h-4 w-4 accent-[#2563EB]"
                          />
                        </label>
                      );
                    }
                    if (typeof value === 'string') {
                      const isLong = value.length > 90 || key.toLowerCase().includes('body') || key.toLowerCase().includes('description') || key.toLowerCase().includes('subheadline');
                      return (
                        <div key={key}>
                          <label className="block text-[11px] font-medium capitalize text-[#525D6D] dark:text-slate-400 mb-1">
                            {label}
                          </label>
                          {isLong ? (
                            <textarea
                              rows={4}
                              value={value}
                              onChange={(e) => updateField(key, e.target.value)}
                              className="w-full rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-[#0B0F19] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
                            />
                          ) : (
                            <input
                              value={value}
                              onChange={(e) => updateField(key, e.target.value)}
                              className="w-full h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs text-[#0B0F19] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
                            />
                          )}
                        </div>
                      );
                    }
                    return (
                      <div key={key}>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] font-medium capitalize text-[#525D6D] dark:text-slate-400">
                            {label} (structured list)
                          </label>
                          <button
                            type="button"
                            onClick={() => setJsonMode(true)}
                            className="text-[11px] text-[#2563EB] dark:text-blue-400 hover:underline"
                          >
                            Edit in JSON
                          </button>
                        </div>
                        <pre className="rounded-lg border border-[#ECEFF4] dark:border-slate-800 bg-[#FAFBFD] dark:bg-slate-950 p-3 text-[11px] font-mono text-[#374151] dark:text-slate-300 max-h-40 overflow-auto">
                          {JSON.stringify(value, null, 2)}
                        </pre>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Actions */}
              <div className="pt-4 border-t border-[#ECEFF4] dark:border-slate-800 flex flex-col sm:flex-row sm:items-center gap-3">
                <input
                  value={publishNote}
                  onChange={(e) => setPublishNote(e.target.value)}
                  placeholder="Optional publish note (e.g., Updated hero CTA copy)"
                  className="flex-1 h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs text-[#0B0F19] dark:text-white"
                />
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveDraft()}
                  className="h-9 px-4 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#DCE1EA] dark:border-slate-700 text-xs font-medium text-[#0B0F19] dark:text-white hover:bg-[#F7F8FA] dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" /> Save Draft
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handlePublish()}
                  className="h-9 px-4 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" /> Publish Live
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Preview Modal */}
      {previewOpen && activeSection && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B0F19]/50 backdrop-blur-[2px]"
          onClick={() => setPreviewOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#0F172A] border border-[#DCE1EA] dark:border-slate-700 p-6 space-y-4 max-h-[85vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-semibold text-base text-[#0B0F19] dark:text-white">
                Draft Preview · {activeSection.title}
              </h3>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-[#525D6D] dark:text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="rounded-xl border border-[#ECEFF4] dark:border-slate-800 bg-[#FAFBFD] dark:bg-slate-900 p-5 space-y-3 text-sm text-[#0B0F19] dark:text-slate-100">
              {Object.entries(draftObj).map(([k, v]) => (
                <div key={k} className="space-y-1">
                  <p className="text-[10px] font-mono uppercase tracking-wider text-[#647082] dark:text-slate-400">
                    {k}
                  </p>
                  <p className="whitespace-pre-wrap text-xs leading-relaxed">
                    {k.toLowerCase().includes('href') || k.toLowerCase().includes('url')
                      ? safeUrlLabel(v)
                      : typeof v === 'object'
                        ? JSON.stringify(v, null, 2)
                        : String(v)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Version History Modal */}
      {showVersions && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B0F19]/50 backdrop-blur-[2px]"
          onClick={() => setShowVersions(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0F172A] border border-[#DCE1EA] dark:border-slate-700 p-6 space-y-4 max-h-[80vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-semibold text-base text-[#0B0F19] dark:text-white">
                Version History
              </h3>
              <button
                type="button"
                onClick={() => setShowVersions(false)}
                className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-[#525D6D] dark:text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {versions.length === 0 ? (
              <p className="text-xs text-[#647082] dark:text-slate-400">
                No published versions recorded yet for this section.
              </p>
            ) : (
              <div className="divide-y divide-[#ECEFF4] dark:divide-slate-800">
                {versions.map((v) => (
                  <div key={v.id} className="py-3 flex items-center justify-between gap-4 text-xs">
                    <div>
                      <p className="font-semibold text-[#0B0F19] dark:text-white">
                        v{v.versionNumber} · {v.note || 'Published'}
                      </p>
                      <p className="text-[11px] text-[#647082] dark:text-slate-400">
                        {v.createdBy} · {new Date(v.createdAt).toLocaleString()}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleRollback(v.id)}
                      className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg border border-[#DCE1EA] dark:border-slate-700 text-[11px] font-medium hover:bg-[#F7F8FA] dark:hover:bg-slate-800"
                    >
                      <RotateCcw className="w-3 h-3" /> Rollback
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
