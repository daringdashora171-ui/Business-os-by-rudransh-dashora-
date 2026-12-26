import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Check, Download, Loader2, Mic, MicOff, Plus, Trash2, Volume2 } from 'lucide-react';
import { Button, Dialog, Input, Label, Select } from '../ui/primitives';
import { VoiceLanguageToggle, VoiceOrbButton, type VoiceModeState } from '../ui/VoiceEffect';
import { authFetch } from '../../lib/firebase';
import {
  getSavedVoiceLang,
  saveVoiceLang,
  speakText,
  startVoiceCapture,
  stopSpeaking,
  type VoiceCaptureController,
  type VoiceLang,
} from '../../lib/voice';
import { downloadCSV, formatCurrency, formatDate, todayISO } from '../../lib/utils';
import type { Business, TransactionRecord } from '../../types';

const CATEGORIES = ['Retainers', 'Projects', 'Sales', 'Payroll', 'Software', 'Marketing', 'Operations', 'Inventory', 'Other'];

const VOICE_EXAMPLES: Record<VoiceLang, string[]> = {
  'en-US': [
    'Paid 4500 for office rent today',
    'Received 18000 from Sharma Ji for website project',
    'Spent 1200 on marketing ads yesterday',
  ],
  'hi-IN': [
    'आज ऑफिस किराए पर 4500 रुपये खर्च किए',
    'शर्मा जी से वेबसाइट प्रोजेक्ट के 18000 रुपये मिले',
    'कल मार्केटिंग विज्ञापन पर 1200 रुपये दिए',
  ],
};

export function FinanceView({
  business,
  onDataChanged,
  onQuotaChange,
}: {
  business: Business;
  onDataChanged: () => void;
  onQuotaChange: (used: number, limit: number) => void;
}) {
  const [rows, setRows] = useState<TransactionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<'all' | 'revenue' | 'expense'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [insight, setInsight] = useState<string | null>(null);
  const [insightLoading, setInsightLoading] = useState(false);

  // Voice transaction state
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [voiceLang, setVoiceLang] = useState<VoiceLang>(() => getSavedVoiceLang());
  const [voiceState, setVoiceState] = useState<VoiceModeState>('idle');
  const [transcript, setTranscript] = useState('');
  const [voiceSummary, setVoiceSummary] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [parsedReady, setParsedReady] = useState(false);
  const [inlineMicActive, setInlineMicActive] = useState(false);
  const captureRef = useRef<VoiceCaptureController | null>(null);

  const [form, setForm] = useState({
    type: 'revenue' as 'revenue' | 'expense',
    category: 'Retainers',
    description: '',
    amount: '',
    occurredAt: todayISO(),
  });

  useEffect(() => {
    return () => {
      captureRef.current?.cancel();
      stopSpeaking();
    };
  }, []);

  async function loadTransactions() {
    setLoading(true);
    try {
      const res = await authFetch(`/api/businesses/${business.id}/transactions`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to load transactions.');
      setRows(data.transactions ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load ledger.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTransactions();
  }, [business.id]);

  const totals = useMemo(() => {
    const rev = rows.filter((r) => r.type === 'revenue').reduce((s, r) => s + r.amountCents, 0);
    const exp = rows.filter((r) => r.type === 'expense').reduce((s, r) => s + r.amountCents, 0);
    return { revenue: rev, expenses: exp, net: rev - exp };
  }, [rows]);

  const expenseCategories = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rows.filter((x) => x.type === 'expense')) {
      map.set(r.category, (map.get(r.category) ?? 0) + r.amountCents / 100);
    }
    return Array.from(map.entries())
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount);
  }, [rows]);

  const filtered = rows.filter((r) => typeFilter === 'all' || r.type === typeFilter);

  function changeVoiceLang(next: VoiceLang) {
    setVoiceLang(next);
    saveVoiceLang(next);
    if (voiceState === 'listening') {
      captureRef.current?.cancel();
      captureRef.current = null;
      setVoiceState('idle');
    }
  }

  async function parseSpokenTranscript(spokenText: string) {
    const cleaned = spokenText.trim();
    if (!cleaned) return;
    setVoiceError(null);
    setVoiceState('processing');
    setParsedReady(false);
    setVoiceSummary(null);
    try {
      const res = await authFetch(`/api/businesses/${business.id}/ai/parse-voice-transaction`, {
        method: 'POST',
        body: JSON.stringify({ transcript: cleaned, language: voiceLang }),
      });
      const data = await res.json();
      if (!res.ok) {
        setVoiceError(data.error || (voiceLang === 'hi-IN' ? 'लेनदेन समझने में समस्या आई।' : 'Could not parse spoken transaction.'));
        setVoiceState('idle');
        return;
      }
      if (data.quota) onQuotaChange(data.quota.used, data.quota.limit);
      const tx = data.transaction as {
        type: 'revenue' | 'expense';
        category: string;
        description: string;
        amount: number;
        occurredAt: string;
        summary: string;
      };
      setForm({
        type: tx.type,
        category: tx.category,
        description: tx.description,
        amount: tx.amount > 0 ? String(tx.amount) : '',
        occurredAt: tx.occurredAt || todayISO(),
      });
      setVoiceSummary(tx.summary);
      setParsedReady(true);
      if (tx.summary) {
        const started = speakText(tx.summary, voiceLang, {
          onStart: () => setVoiceState('speaking'),
          onEnd: () => setVoiceState('idle'),
          onError: () => setVoiceState('idle'),
        });
        if (!started) setVoiceState('idle');
      } else {
        setVoiceState('idle');
      }
    } catch {
      setVoiceError(voiceLang === 'hi-IN' ? 'AI सेवा से संपर्क नहीं हो सका।' : 'Unable to reach the AI parser service.');
      setVoiceState('idle');
    }
  }

  function startOrStopVoiceCapture(mode: 'modal' | 'inline') {
    const isCurrentlyListening = mode === 'modal' ? voiceState === 'listening' : inlineMicActive;
    if (isCurrentlyListening) {
      captureRef.current?.stop();
      return;
    }

    stopSpeaking();
    setVoiceError(null);
    if (mode === 'modal') {
      setTranscript('');
      setVoiceState('listening');
      setParsedReady(false);
      setVoiceSummary(null);
    } else {
      setInlineMicActive(true);
    }

    captureRef.current = startVoiceCapture({
      lang: voiceLang,
      onInterim: (text) => {
        if (mode === 'modal') setTranscript(text);
      },
      onTranscribing: () => {
        if (mode === 'modal') setVoiceState('processing');
      },
      onFinal: (spoken) => {
        captureRef.current = null;
        if (mode === 'modal') {
          setTranscript(spoken);
          if (spoken) void parseSpokenTranscript(spoken);
          else setVoiceState('idle');
        } else {
          setInlineMicActive(false);
          if (spoken) setForm((prev) => ({ ...prev, description: spoken }));
        }
      },
      onError: (errMsg) => {
        captureRef.current = null;
        if (mode === 'modal') {
          setVoiceError(errMsg);
          setVoiceState('idle');
        } else {
          setError(errMsg);
          setInlineMicActive(false);
        }
      },
    });
  }

  function closeVoiceModal() {
    captureRef.current?.cancel();
    captureRef.current = null;
    stopSpeaking();
    setVoiceState('idle');
    setVoiceModalOpen(false);
  }

  async function saveTransactionPayload(closeVoice = false) {
    const amountCents = Math.round(Number(form.amount) * 100);
    if (!Number.isFinite(amountCents) || amountCents <= 0) {
      const msg =
        voiceLang === 'hi-IN'
          ? 'कृपया 0 से बड़ी सही राशि दर्ज करें।'
          : 'Enter a valid amount greater than 0.';
      if (closeVoice) setVoiceError(msg);
      else setError(msg);
      return;
    }
    if (!form.description.trim()) {
      const msg = voiceLang === 'hi-IN' ? 'कृपया विवरण दर्ज करें।' : 'Enter a short description.';
      if (closeVoice) setVoiceError(msg);
      else setError(msg);
      return;
    }
    setSaving(true);
    setError(null);
    setVoiceError(null);
    try {
      const res = await authFetch(`/api/businesses/${business.id}/transactions`, {
        method: 'POST',
        body: JSON.stringify({
          type: form.type,
          category: form.category,
          description: form.description.trim(),
          amountCents,
          occurredAt: form.occurredAt,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to log transaction.');

      if (closeVoice) {
        const confirmation =
          voiceLang === 'hi-IN'
            ? `${form.amount} ${business.currency} का ${form.type === 'revenue' ? 'राजस्व' : 'खर्च'} दर्ज कर दिया गया है।`
            : `Saved ${form.type} of ${form.amount} ${business.currency} for ${form.description.trim()}.`;
        speakText(confirmation, voiceLang);
        setParsedReady(false);
        setTranscript('');
        setVoiceSummary(null);
        setVoiceModalOpen(false);
      } else {
        setModalOpen(false);
      }

      setForm({ type: 'revenue', category: 'Retainers', description: '', amount: '', occurredAt: todayISO() });
      await loadTransactions();
      onDataChanged();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save entry.';
      if (closeVoice) setVoiceError(msg);
      else setError(msg);
    } finally {
      setSaving(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    await saveTransactionPayload(false);
  }

  async function handleDelete(id: number) {
    try {
      const res = await authFetch(`/api/businesses/${business.id}/transactions/${id}`, { method: 'DELETE' });
      if (!res.ok) return;
      setRows((prev) => prev.filter((r) => r.id !== id));
      onDataChanged();
    } catch {
      setError('Unable to delete transaction.');
    }
  }

  async function handleGenerateInsight() {
    setInsightLoading(true);
    setError(null);
    try {
      const res = await authFetch(`/api/businesses/${business.id}/ai/finance-insight`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to generate financial estimate.');
        return;
      }
      setInsight(data.insight);
      if (data.quota) onQuotaChange(data.quota.used, data.quota.limit);
    } catch {
      setError('Unable to reach the AI analysis service.');
    } finally {
      setInsightLoading(false);
    }
  }

  function handleExport() {
    downloadCSV(
      `${business.name.toLowerCase().replace(/\s+/g, '-')}-ledger.csv`,
      rows.map((r) => ({
        date: r.occurredAt,
        type: r.type,
        category: r.category,
        description: r.description,
        amount: (r.amountCents / 100).toFixed(2),
        currency: business.currency,
        sample: r.isSample,
      })),
    );
  }

  return (
    <div className="space-y-6">
      {/* P&L Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="rounded-xl border border-[#E6E9EF] bg-white p-5">
          <p className="text-xs text-[#647082]">Total Revenue</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-[#0B0F19] tabular-nums">
            {formatCurrency(totals.revenue, business.currency)}
          </p>
        </div>
        <div className="rounded-xl border border-[#E6E9EF] bg-white p-5">
          <p className="text-xs text-[#647082]">Total Expenses</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-[#0B0F19] tabular-nums">
            {formatCurrency(totals.expenses, business.currency)}
          </p>
        </div>
        <div className="rounded-xl border border-[#E6E9EF] bg-white p-5">
          <p className="text-xs text-[#647082]">Net Profit / Loss</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-[#0B0F19] tabular-nums">
            {formatCurrency(totals.net, business.currency)}
          </p>
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EFF1F6]">
          {(['all', 'revenue', 'expense'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors ${
                typeFilter === t ? 'bg-white text-[#0B0F19] shadow-[0_1px_2px_rgba(11,15,25,0.08)]' : 'text-[#525D6D]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="secondary" onClick={handleGenerateInsight} disabled={insightLoading || rows.length === 0}>
            {insightLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            Generate AI Estimate
          </Button>
          <Button variant="secondary" onClick={handleExport} disabled={rows.length === 0}>
            <Download className="w-4 h-4" />
            Export CSV
          </Button>
          <Button
            variant="accent"
            onClick={() => {
              setVoiceError(null);
              setParsedReady(false);
              setVoiceSummary(null);
              setTranscript('');
              setVoiceModalOpen(true);
            }}
          >
            <Mic className="w-4 h-4" />
            {voiceLang === 'hi-IN' ? 'आवाज़ से जोड़ें' : 'Add by Voice'}
          </Button>
          <Button onClick={() => setModalOpen(true)}>
            <Plus className="w-4 h-4" />
            Log Entry
          </Button>
        </div>
      </div>

      {error ? (
        <div className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-4 py-2.5 text-xs text-[#991B1B]">
          {error}
        </div>
      ) : null}

      {insight ? (
        <div className="rounded-xl border border-[#DCE1EA] bg-[#FAFBFD] p-5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-[#0B0F19]">AI Spending & Cash-Flow Estimate</h4>
            <span className="text-xs text-[#647082]">Estimate only — not guaranteed financial advice</span>
          </div>
          <p className="text-sm text-[#374151] whitespace-pre-wrap leading-relaxed">{insight}</p>
        </div>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Ledger Table */}
        <div className="lg:col-span-8 rounded-xl border border-[#E6E9EF] bg-white overflow-hidden">
          {loading ? (
            <div className="p-10 text-center text-sm text-[#647082]">Loading ledger…</div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#647082]">
              No ledger entries yet. Log revenue or expenses—or tap &ldquo;Add by Voice&rdquo; in English or Hindi.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#ECEFF4] bg-[#FAFBFD] text-xs font-medium text-[#647082]">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Description</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F2F6] text-sm">
                  {filtered.map((tx) => (
                    <tr key={tx.id} className="hover:bg-[#FAFBFD]">
                      <td className="py-3 px-4 font-mono text-xs text-[#525D6D] tabular-nums whitespace-nowrap">
                        {formatDate(tx.occurredAt)}
                      </td>
                      <td className="py-3 px-4 text-[#0B0F19]">
                        {tx.description}
                        {tx.isSample ? <span className="ml-1.5 text-[11px] text-[#8A94A3]">· Sample</span> : null}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#525D6D]">
                        {tx.category} · {tx.type}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono text-xs font-medium tabular-nums whitespace-nowrap ${
                          tx.type === 'revenue' ? 'text-[#15803D]' : 'text-[#0B0F19]'
                        }`}
                      >
                        {tx.type === 'revenue' ? '+' : '-'}
                        {formatCurrency(tx.amountCents, business.currency)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleDelete(tx.id)}
                          aria-label={`Delete ${tx.description}`}
                          className="h-7 w-7 inline-flex items-center justify-center rounded text-[#647082] hover:text-[#DC2626] hover:bg-[#FEF2F2]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Expense Breakdown Chart */}
        <div className="lg:col-span-4 rounded-xl border border-[#E6E9EF] bg-white p-5">
          <h4 className="text-sm font-semibold text-[#0B0F19]">Expense Breakdown</h4>
          <p className="text-xs text-[#647082] mb-4">By category ({business.currency})</p>
          {expenseCategories.length === 0 ? (
            <p className="text-xs text-[#647082] py-10 text-center">No expenses logged yet.</p>
          ) : (
            <div className="h-[240px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={expenseCategories} layout="vertical" margin={{ top: 0, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#EEF1F6" />
                  <XAxis type="number" tick={{ fontSize: 11, fill: '#647082' }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="category" width={76} tick={{ fontSize: 11, fill: '#374151' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#fff', border: '1px solid #E2E6EE', borderRadius: '10px', fontSize: '12px' }}
                    formatter={(val: unknown) => [Number(val).toLocaleString(), 'Spent']}
                  />
                  <Bar dataKey="amount" fill="#475569" radius={[0, 5, 5, 0]} maxBarSize={26} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Voice Transaction Modal (English & Hindi) */}
      <Dialog
        open={voiceModalOpen}
        onClose={closeVoiceModal}
        title={voiceLang === 'hi-IN' ? 'आवाज़ से लेनदेन जोड़ें' : 'Add Transaction by Voice'}
        description={
          voiceLang === 'hi-IN'
            ? 'हिंदी, इंग्लिश या हिंग्लिश में बोलें — AI अपने आप राशि, श्रेणी और प्रकार भर देगा।'
            : 'Speak naturally in English, Hindi, or Hinglish — AI extracts the type, amount, category, and date automatically.'
        }
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-[#647082]">
              {voiceLang === 'hi-IN' ? 'आवाज़ की भाषा चुनें' : 'Recognition & Reply Language'}
            </span>
            <VoiceLanguageToggle value={voiceLang} onChange={changeVoiceLang} />
          </div>

          <div className="rounded-2xl border border-[#ECEFF4] bg-[#FAFBFD] py-6 px-4 flex flex-col items-center">
            <VoiceOrbButton
              state={voiceState}
              lang={voiceLang}
              onClick={() => startOrStopVoiceCapture('modal')}
            />
          </div>

          {/* Live transcript input */}
          <div className="space-y-1.5">
            <Label htmlFor="voice-transcript">
              {voiceLang === 'hi-IN' ? 'सुना गया वाक्य (संपादित भी कर सकते हैं)' : 'Live transcript (editable)'}
            </Label>
            <div className="flex gap-2">
              <Input
                id="voice-transcript"
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                placeholder={
                  voiceLang === 'hi-IN'
                    ? 'जैसे: आज ऑफिस किराए पर 4500 रुपये खर्च किए'
                    : 'e.g., Paid 4500 for office rent today'
                }
              />
              <Button
                type="button"
                variant="secondary"
                disabled={!transcript.trim() || voiceState === 'processing'}
                onClick={() => void parseSpokenTranscript(transcript)}
              >
                {voiceState === 'processing' ? <Loader2 className="w-4 h-4 animate-spin" /> : voiceLang === 'hi-IN' ? 'समझें' : 'Parse'}
              </Button>
            </div>
          </div>

          {/* Quick clickable examples */}
          {!parsedReady && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-[#647082]">
                {voiceLang === 'hi-IN' ? 'उदाहरण के लिए टैप करें:' : 'Try an example:'}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {VOICE_EXAMPLES[voiceLang].map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    onClick={() => {
                      setTranscript(ex);
                      void parseSpokenTranscript(ex);
                    }}
                    className="text-left text-[11px] px-2.5 py-1.5 rounded-lg border border-[#E6E9EF] bg-white hover:border-[#2563EB]/40 text-[#374151] transition-colors"
                  >
                    &ldquo;{ex}&rdquo;
                  </button>
                ))}
              </div>
            </div>
          )}

          {voiceError ? (
            <div className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2 text-xs text-[#991B1B]">
              {voiceError}
            </div>
          ) : null}

          {/* Parsed confirmation card */}
          {parsedReady && (
            <div className="rounded-xl border border-[#DCE1EA] bg-white p-4 space-y-3">
              {voiceSummary && (
                <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[#ECEFF4]">
                  <p className="text-xs text-[#15803D] font-medium leading-relaxed">{voiceSummary}</p>
                  <button
                    type="button"
                    onClick={() => speakText(voiceSummary, voiceLang)}
                    aria-label="Replay voice confirmation"
                    className="text-[#525D6D] hover:text-[#2563EB] shrink-0"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="vtx-type">{voiceLang === 'hi-IN' ? 'प्रकार' : 'Type'}</Label>
                  <Select
                    id="vtx-type"
                    value={form.type}
                    onChange={(e) => setForm({ ...form, type: e.target.value as 'revenue' | 'expense' })}
                  >
                    <option value="revenue">{voiceLang === 'hi-IN' ? 'राजस्व (Revenue)' : 'Revenue'}</option>
                    <option value="expense">{voiceLang === 'hi-IN' ? 'खर्च (Expense)' : 'Expense'}</option>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="vtx-cat">{voiceLang === 'hi-IN' ? 'श्रेणी' : 'Category'}</Label>
                  <Select id="vtx-cat" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <div>
                <Label htmlFor="vtx-desc">{voiceLang === 'hi-IN' ? 'विवरण' : 'Description'}</Label>
                <Input
                  id="vtx-desc"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="vtx-amount">{voiceLang === 'hi-IN' ? `राशि (${business.currency})` : `Amount (${business.currency})`}</Label>
                  <Input
                    id="vtx-amount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="vtx-date">{voiceLang === 'hi-IN' ? 'तारीख' : 'Date'}</Label>
                  <Input
                    id="vtx-date"
                    type="date"
                    value={form.occurredAt}
                    onChange={(e) => setForm({ ...form, occurredAt: e.target.value })}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <Button type="button" variant="secondary" onClick={closeVoiceModal}>
                  {voiceLang === 'hi-IN' ? 'रद्द करें' : 'Cancel'}
                </Button>
                <Button type="button" disabled={saving} onClick={() => void saveTransactionPayload(true)}>
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  {voiceLang === 'hi-IN' ? 'लेनदेन सेव करें' : 'Save Transaction'}
                </Button>
              </div>
            </div>
          )}
        </div>
      </Dialog>

      {/* Manual Log Entry Dialog with quick inline voice dictation */}
      <Dialog open={modalOpen} onClose={() => setModalOpen(false)} title="Log Ledger Entry" description="Record revenue or an operating expense for this workspace.">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="tx-type">Type</Label>
              <Select
                id="tx-type"
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value as 'revenue' | 'expense' })}
              >
                <option value="revenue">Revenue</option>
                <option value="expense">Expense</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="tx-cat">Category</Label>
              <Select id="tx-cat" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="tx-desc">Description *</Label>
            <div className="flex gap-2">
              <Input
                id="tx-desc"
                required
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Monthly client retainer or SaaS renewal"
              />
              <button
                type="button"
                onClick={() => startOrStopVoiceCapture('inline')}
                aria-label="Dictate description"
                className={`h-10 w-10 shrink-0 rounded-lg border inline-flex items-center justify-center transition-colors ${
                  inlineMicActive
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                    : 'border-[#DCE1EA] bg-white text-[#525D6D] hover:text-[#0B0F19]'
                }`}
              >
                {inlineMicActive ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="tx-amount">Amount ({business.currency}) *</Label>
              <Input
                id="tx-amount"
                type="number"
                required
                min="0.01"
                step="0.01"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="tx-date">Date *</Label>
              <Input
                id="tx-date"
                type="date"
                required
                value={form.occurredAt}
                onChange={(e) => setForm({ ...form, occurredAt: e.target.value })}
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Save Entry'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
