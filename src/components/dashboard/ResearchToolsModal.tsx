import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calculator,
  Globe,
  Loader2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { cn } from '../../lib/utils';
import { FormattedMessage } from '../ui/FormattedMessage';
import { CitationsList } from '../ui/CitationsList';
import type {
  Business,
  FinancialCalcResult,
  KnowledgeDocumentRecord,
  KnowledgeDomain,
  ResearchCitation,
  ResearchMeta,
} from '../../types';

export type ResearchToolTab = 'research' | 'calculator' | 'knowledge';

const JURISDICTIONS = [
  'Auto',
  'India',
  'United States',
  'United Kingdom',
  'United Arab Emirates',
  'Canada',
  'Australia',
  'Global',
];

const CALC_TYPES = [
  { id: 'financial_ratios', label: 'Financial Ratios' },
  { id: 'dcf_valuation', label: 'DCF / WACC Valuation' },
  { id: 'capital_budgeting', label: 'NPV / IRR / Payback' },
  { id: 'break_even', label: 'Break-Even Analysis' },
  { id: 'bond_valuation', label: 'Bond Price & Duration' },
  { id: 'credit_risk_zscore', label: 'Altman Z-Score' },
] as const;

type CalcType = (typeof CALC_TYPES)[number]['id'];

const DEFAULT_CALC_INPUTS: Record<CalcType, Record<string, string>> = {
  financial_ratios: {
    revenue: '1000000',
    cogs: '550000',
    operatingIncome: '180000',
    netIncome: '130000',
    interestExpense: '20000',
    depreciationAmortization: '35000',
    totalAssets: '900000',
    currentAssets: '320000',
    cashAndEquivalents: '90000',
    inventory: '80000',
    accountsReceivable: '110000',
    accountsPayable: '70000',
    currentLiabilities: '160000',
    totalDebt: '220000',
    totalLiabilities: '380000',
    shareholdersEquity: '520000',
    operatingCashFlow: '165000',
  },
  dcf_valuation: {
    baseFreeCashFlow: '250000',
    projectionYears: '5',
    annualGrowthRatePct: '12',
    terminalGrowthRatePct: '3',
    riskFreeRatePct: '4.5',
    beta: '1.1',
    equityRiskPremiumPct: '5.5',
    costOfDebtPct: '7',
    taxRatePct: '25',
    debtWeightPct: '25',
    totalDebt: '400000',
    cashAndEquivalents: '150000',
    sharesOutstanding: '100000',
  },
  capital_budgeting: {
    initialInvestment: '250000',
    cashFlowsText: '80000, 95000, 110000, 120000, 90000',
    discountRatePct: '10',
  },
  break_even: {
    fixedCosts: '120000',
    pricePerUnit: '150',
    variableCostPerUnit: '70',
    expectedUnitsSold: '2200',
  },
  bond_valuation: {
    faceValue: '1000',
    couponRatePct: '6.5',
    ytmPct: '7.2',
    yearsToMaturity: '5',
    frequency: '2',
  },
  credit_risk_zscore: {
    mode: 'non_manufacturing',
    workingCapital: '160000',
    retainedEarnings: '210000',
    ebit: '180000',
    bookValueEquity: '520000',
    totalLiabilities: '380000',
    totalAssets: '900000',
    sales: '1000000',
  },
};

function prettyKey(k: string): string {
  return k
    .replace(/([A-Z])/g, ' $1')
    .replace(/Pct/g, ' (%)')
    .replace(/^./, (c) => c.toUpperCase())
    .trim();
}

export function ResearchToolsModal({
  business,
  initialTab,
  onClose,
}: {
  business: Business;
  initialTab: ResearchToolTab;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<ResearchToolTab>(initialTab);

  // Research state
  const [query, setQuery] = useState('');
  const [jurisdiction, setJurisdiction] = useState<string>(business.country || 'Auto');
  const [forceLive, setForceLive] = useState(true);
  const [extraUrl, setExtraUrl] = useState('');
  const [researchLoading, setResearchLoading] = useState(false);
  const [researchError, setResearchError] = useState<string | null>(null);
  const [researchResult, setResearchResult] = useState<{
    answer: string;
    citations: ResearchCitation[];
    meta: ResearchMeta;
  } | null>(null);

  // Calculator state
  const [calcType, setCalcType] = useState<CalcType>('financial_ratios');
  const [calcInputs, setCalcInputs] = useState<Record<string, string>>(DEFAULT_CALC_INPUTS.financial_ratios);
  const [calcLoading, setCalcLoading] = useState(false);
  const [calcError, setCalcError] = useState<string | null>(null);
  const [calcResult, setCalcResult] = useState<FinancialCalcResult | null>(null);

  // Knowledge base state
  const [docs, setDocs] = useState<KnowledgeDocumentRecord[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [docForm, setDocForm] = useState({
    title: '',
    domain: 'accounting' as KnowledgeDomain,
    jurisdiction: business.country || 'Global',
    sourceName: '',
    mimeType: 'text/plain' as 'text/plain' | 'text/markdown' | 'text/csv' | 'text/html' | 'application/pdf',
    textContent: '',
    base64Content: '',
  });

  const loadDocs = useCallback(async () => {
    setDocsLoading(true);
    setDocError(null);
    try {
      const res = await authFetch(`/api/businesses/${business.id}/research/documents`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load documents.');
      setDocs(data.documents ?? []);
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Unable to load knowledge base.');
    } finally {
      setDocsLoading(false);
    }
  }, [business.id]);

  useEffect(() => {
    if (tab === 'knowledge') void loadDocs();
  }, [tab, loadDocs]);

  async function runResearch(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    setResearchLoading(true);
    setResearchError(null);
    try {
      const includeUrls = extraUrl.trim() ? [extraUrl.trim()] : undefined;
      const res = await authFetch(`/api/businesses/${business.id}/research/query`, {
        method: 'POST',
        body: JSON.stringify({
          query: query.trim(),
          jurisdiction,
          forceLiveSearch: forceLive,
          includeUrls,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Research query failed.');
      setResearchResult({ answer: data.answer, citations: data.citations ?? [], meta: data.meta });
    } catch (err) {
      setResearchError(err instanceof Error ? err.message : 'Research request failed.');
    } finally {
      setResearchLoading(false);
    }
  }

  async function runCalc(e: React.FormEvent) {
    e.preventDefault();
    setCalcLoading(true);
    setCalcError(null);
    try {
      const payload: Record<string, unknown> = { currency: business.currency };
      for (const [k, v] of Object.entries(calcInputs)) {
        if (k === 'cashFlowsText') {
          payload.cashFlows = v
            .split(',')
            .map((s) => Number(s.trim()))
            .filter((n) => Number.isFinite(n));
        } else if (k === 'mode') {
          payload.mode = v;
        } else if (k === 'frequency') {
          payload.frequency = Number(v) === 1 || Number(v) === 4 ? Number(v) : 2;
        } else if (v.trim() !== '') {
          payload[k] = Number(v);
        }
      }
      const res = await authFetch(`/api/businesses/${business.id}/research/calculate`, {
        method: 'POST',
        body: JSON.stringify({ analysisType: calcType, inputs: payload }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Calculation failed.');
      setCalcResult(data.calculation);
    } catch (err) {
      setCalcError(err instanceof Error ? err.message : 'Could not run calculation.');
    } finally {
      setCalcLoading(false);
    }
  }

  function handleDocFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2.5 * 1024 * 1024) {
      setDocError('Please select a file smaller than 2.5 MB.');
      return;
    }
    const lower = file.name.toLowerCase();
    let mime: typeof docForm.mimeType = 'text/plain';
    if (lower.endsWith('.pdf') || file.type === 'application/pdf') mime = 'application/pdf';
    else if (lower.endsWith('.md')) mime = 'text/markdown';
    else if (lower.endsWith('.csv')) mime = 'text/csv';
    else if (lower.endsWith('.html') || lower.endsWith('.htm')) mime = 'text/html';

    const titleFallback = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
    const reader = new FileReader();
    reader.onload = () => {
      if (mime === 'application/pdf') {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const b64 = result.includes(',') ? result.split(',')[1] : result;
        setDocForm((prev) => ({
          ...prev,
          title: prev.title || titleFallback,
          mimeType: mime,
          base64Content: b64,
          textContent: '',
        }));
      } else {
        setDocForm((prev) => ({
          ...prev,
          title: prev.title || titleFallback,
          mimeType: mime,
          textContent: typeof reader.result === 'string' ? reader.result : '',
          base64Content: '',
        }));
      }
    };
    if (mime === 'application/pdf') reader.readAsDataURL(file);
    else reader.readAsText(file);
  }

  async function uploadDoc(e: React.FormEvent) {
    e.preventDefault();
    setUploading(true);
    setDocError(null);
    try {
      const res = await authFetch(`/api/businesses/${business.id}/research/documents`, {
        method: 'POST',
        body: JSON.stringify({
          title: docForm.title,
          domain: docForm.domain,
          jurisdiction: docForm.jurisdiction,
          sourceName: docForm.sourceName || `${business.name} Reference`,
          mimeType: docForm.mimeType,
          textContent: docForm.textContent || undefined,
          base64Content: docForm.base64Content || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed.');
      setDocForm({
        title: '',
        domain: 'accounting',
        jurisdiction: business.country || 'Global',
        sourceName: '',
        mimeType: 'text/plain',
        textContent: '',
        base64Content: '',
      });
      void loadDocs();
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Unable to upload document.');
    } finally {
      setUploading(false);
    }
  }

  async function deleteDoc(docId: number) {
    try {
      const res = await authFetch(`/api/businesses/${business.id}/research/documents/${docId}`, {
        method: 'DELETE',
      });
      if (res.ok) setDocs((prev) => prev.filter((d) => d.id !== docId));
    } catch {
      setDocError('Could not delete document.');
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="OSCAR Expert Research & Financial Tools"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-xl border border-[#343C4E] bg-[#0D0F12] text-[#EDEFF5] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#222733] flex items-center justify-between gap-4 bg-[#14171E]">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {[
              { id: 'research' as const, label: 'Expert Research', icon: Globe },
              { id: 'calculator' as const, label: 'Financial Calculator', icon: Calculator },
              { id: 'knowledge' as const, label: 'Knowledge Base', icon: BookOpen },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={cn(
                    'h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap',
                    active ? 'bg-[#2563EB] text-white' : 'text-[#7E8696] hover:text-[#EDEFF5] hover:bg-[#1B202B]',
                  )}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close research tools"
            className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-[#7E8696] hover:text-white hover:bg-[#1B202B]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* TAB 1: Expert Research */}
          {tab === 'research' && (
            <div className="space-y-5">
              <form onSubmit={runResearch} className="space-y-3">
                <textarea
                  rows={3}
                  required
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Ask a cited CA, CFA, CS, tax, corporate law, auditing, or live economic question (e.g., Latest Ind AS 115 / GST compliance updates or compare US vs India corporate tax rates)…"
                  className="w-full rounded-lg border border-[#222733] bg-[#14171E] p-3 text-sm text-[#EDEFF5] placeholder:text-[#7E8696] focus:outline-none focus:border-[#2563EB]"
                />
                <div className="flex flex-wrap items-center gap-3">
                  <select
                    value={jurisdiction}
                    onChange={(e) => setJurisdiction(e.target.value)}
                    aria-label="Jurisdiction"
                    className="h-9 rounded-lg border border-[#222733] bg-[#14171E] px-3 text-xs text-[#EDEFF5]"
                  >
                    {JURISDICTIONS.map((j) => (
                      <option key={j} value={j}>
                        {j === 'Auto' ? 'Auto-detect jurisdiction' : j}
                      </option>
                    ))}
                  </select>
                  <input
                    type="url"
                    value={extraUrl}
                    onChange={(e) => setExtraUrl(e.target.value)}
                    placeholder="Optional official URL to inspect"
                    className="flex-1 min-w-[200px] h-9 rounded-lg border border-[#222733] bg-[#14171E] px-3 text-xs text-[#EDEFF5] placeholder:text-[#7E8696]"
                  />
                  <label className="inline-flex items-center gap-2 text-xs text-[#7E8696] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={forceLive}
                      onChange={(e) => setForceLive(e.target.checked)}
                      className="accent-[#2563EB]"
                    />
                    Live web search
                  </label>
                  <button
                    type="submit"
                    disabled={researchLoading || !query.trim()}
                    className="h-9 px-4 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {researchLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
                    {researchLoading ? 'Researching…' : 'Run Cited Research'}
                  </button>
                </div>
              </form>

              {researchError && (
                <div className="rounded-lg border border-red-900/70 bg-red-950/50 px-3.5 py-2.5 text-xs text-red-200 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  {researchError}
                </div>
              )}

              {researchResult && (
                <div className="rounded-xl border border-[#222733] bg-[#14171E] p-5 space-y-3">
                  <FormattedMessage content={researchResult.answer} />
                  <CitationsList
                    citations={researchResult.citations}
                    researchMeta={researchResult.meta}
                    variant="dark"
                  />
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Deterministic Financial Calculator */}
          {tab === 'calculator' && (
            <div className="space-y-5">
              <div className="flex flex-wrap gap-1.5">
                {CALC_TYPES.map((ct) => (
                  <button
                    key={ct.id}
                    type="button"
                    onClick={() => {
                      setCalcType(ct.id);
                      setCalcInputs(DEFAULT_CALC_INPUTS[ct.id]);
                      setCalcResult(null);
                      setCalcError(null);
                    }}
                    className={cn(
                      'h-8 px-3 rounded-lg border text-xs font-medium transition-colors',
                      calcType === ct.id
                        ? 'border-[#2563EB] bg-[#2563EB]/15 text-blue-300'
                        : 'border-[#222733] bg-[#14171E] text-[#7E8696] hover:text-[#EDEFF5]',
                    )}
                  >
                    {ct.label}
                  </button>
                ))}
              </div>

              <form onSubmit={runCalc} className="rounded-xl border border-[#222733] bg-[#14171E] p-4 space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {Object.entries(calcInputs).map(([k, v]) => (
                    <label key={k} className="space-y-1 text-[11px]">
                      <span className="text-[#7E8696] block truncate">{prettyKey(k)}</span>
                      {k === 'mode' ? (
                        <select
                          value={v}
                          onChange={(e) => setCalcInputs({ ...calcInputs, [k]: e.target.value })}
                          className="w-full h-8 rounded-md border border-[#222733] bg-[#0D0F12] px-2 text-xs text-[#EDEFF5]"
                        >
                          <option value="non_manufacturing">Non-manufacturing</option>
                          <option value="manufacturing">Manufacturing</option>
                        </select>
                      ) : (
                        <input
                          type={k === 'cashFlowsText' ? 'text' : 'number'}
                          step="any"
                          value={v}
                          onChange={(e) => setCalcInputs({ ...calcInputs, [k]: e.target.value })}
                          className="w-full h-8 rounded-md border border-[#222733] bg-[#0D0F12] px-2.5 text-xs font-mono text-[#EDEFF5]"
                        />
                      )}
                    </label>
                  ))}
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="font-mono text-[11px] text-[#7E8696]">
                    Currency: {business.currency} · Computed deterministically in TypeScript
                  </span>
                  <button
                    type="submit"
                    disabled={calcLoading}
                    className="h-9 px-4 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    {calcLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Calculator className="w-3.5 h-3.5" />}
                    Calculate
                  </button>
                </div>
              </form>

              {calcError && (
                <div className="rounded-lg border border-red-900/70 bg-red-950/50 px-3 py-2 text-xs text-red-200">
                  {calcError}
                </div>
              )}

              {calcResult && (
                <div className="rounded-xl border border-[#222733] bg-[#14171E] p-5 space-y-4">
                  {(() => {
                    const topEntries = Object.entries(calcResult.results).filter(
                      ([, val]) => typeof val === 'number' || typeof val === 'string' || val === null,
                    );
                    const groupedEntries = Object.entries(calcResult.results).filter(
                      ([, val]) => val !== null && typeof val === 'object' && !Array.isArray(val),
                    ) as Array<[string, Record<string, unknown>]>;

                    return (
                      <div className="space-y-4">
                        {topEntries.length > 0 && (
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                            {topEntries.map(([k, val]) => (
                              <div key={k} className="rounded-lg border border-[#222733] bg-[#0D0F12] p-3">
                                <p className="text-[10px] font-mono text-[#7E8696] truncate">{prettyKey(k)}</p>
                                <p className="text-base font-mono font-semibold text-[#EDEFF5] mt-1 tabular-nums">
                                  {val === null ? 'N/A' : String(val)}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                        {groupedEntries.map(([groupKey, groupObj]) => {
                          const metrics = Object.entries(groupObj).filter(
                            ([, val]) => typeof val === 'number' || typeof val === 'string' || val === null,
                          );
                          if (metrics.length === 0) return null;
                          return (
                            <div key={groupKey} className="space-y-2">
                              <p className="text-[11px] font-mono uppercase tracking-wider text-[#7E8696]">
                                {prettyKey(groupKey)}
                              </p>
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                                {metrics.map(([k, val]) => (
                                  <div key={`${groupKey}.${k}`} className="rounded-lg border border-[#222733] bg-[#0D0F12] p-3">
                                    <p className="text-[10px] font-mono text-[#7E8696] truncate">{prettyKey(k)}</p>
                                    <p className="text-base font-mono font-semibold text-[#EDEFF5] mt-1 tabular-nums">
                                      {val === null ? 'N/A' : String(val)}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}

                  {Array.isArray((calcResult.results as { sensitivityMatrix?: unknown[] }).sensitivityMatrix) && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-mono uppercase tracking-wider text-[#7E8696]">
                        Sensitivity Matrix (WACC vs Terminal Growth)
                      </p>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs font-mono border border-[#222733]">
                          <tbody>
                            {((calcResult.results as { sensitivityMatrix: Array<Record<string, unknown>> }).sensitivityMatrix).map((row, idx) => (
                              <tr key={idx} className="border-b border-[#222733]">
                                <td className="px-3 py-1.5 text-[#7E8696]">WACC {String(row.waccPct)}%</td>
                                {Object.entries(row)
                                  .filter(([k]) => k !== 'waccPct')
                                  .map(([k, val]) => (
                                    <td key={k} className="px-3 py-1.5 text-right tabular-nums">
                                      {k}: {String(val)}
                                    </td>
                                  ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {calcResult.formulas.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-[11px] font-mono uppercase tracking-wider text-[#7E8696]">Formulas Used</p>
                      <ul className="text-xs text-[#CBD5E1] space-y-1 font-mono">
                        {calcResult.formulas.map((f, i) => (
                          <li key={i}>
                            <span className="text-blue-400">{f.metric}:</span> {f.formula}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {calcResult.steps.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-[11px] font-mono uppercase tracking-wider text-[#7E8696]">Calculation Steps</p>
                      <ol className="text-xs text-[#CBD5E1] space-y-1 list-decimal list-inside">
                        {calcResult.steps.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ol>
                    </div>
                  )}

                  {calcResult.warnings.length > 0 && (
                    <div className="rounded-lg border border-amber-800/70 bg-amber-950/40 p-3 text-xs text-amber-200 space-y-1">
                      {calcResult.warnings.map((w, i) => (
                        <p key={i}>• {w}</p>
                      ))}
                    </div>
                  )}

                  <p className="text-[11px] text-[#7E8696] italic border-t border-[#222733] pt-2.5">
                    {calcResult.disclaimer}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: Workspace Knowledge Base */}
          {tab === 'knowledge' && (
            <div className="space-y-5">
              <form onSubmit={uploadDoc} className="rounded-xl border border-[#222733] bg-[#14171E] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-medium text-[#EDEFF5]">Add private reference document to {business.name}</p>
                  <label className="h-8 px-3 rounded-lg border border-[#343C4E] bg-[#0D0F12] text-xs cursor-pointer inline-flex items-center gap-1.5 hover:border-[#2563EB]">
                    <Upload className="w-3.5 h-3.5" />
                    Choose PDF / TXT / MD / CSV
                    <input type="file" accept=".pdf,.txt,.md,.csv,.html,.htm" className="hidden" onChange={handleDocFile} />
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    required
                    placeholder="Document title"
                    value={docForm.title}
                    onChange={(e) => setDocForm({ ...docForm, title: e.target.value })}
                    className="h-9 rounded-lg border border-[#222733] bg-[#0D0F12] px-3 text-xs text-[#EDEFF5]"
                  />
                  <select
                    value={docForm.domain}
                    onChange={(e) => setDocForm({ ...docForm, domain: e.target.value as KnowledgeDomain })}
                    className="h-9 rounded-lg border border-[#222733] bg-[#0D0F12] px-3 text-xs text-[#EDEFF5]"
                  >
                    <option value="accounting">Accounting</option>
                    <option value="taxation">Taxation</option>
                    <option value="corporate_law">Corporate Law</option>
                    <option value="finance">Finance</option>
                    <option value="auditing">Auditing</option>
                    <option value="economics">Economics</option>
                    <option value="general">General</option>
                  </select>
                  <input
                    placeholder="Source name (optional)"
                    value={docForm.sourceName}
                    onChange={(e) => setDocForm({ ...docForm, sourceName: e.target.value })}
                    className="h-9 rounded-lg border border-[#222733] bg-[#0D0F12] px-3 text-xs text-[#EDEFF5]"
                  />
                </div>
                {docForm.base64Content ? (
                  <p className="text-xs text-blue-300">
                    PDF attached ({Math.round((docForm.base64Content.length * 0.75) / 1024)} KB) — ready to extract and index.
                  </p>
                ) : (
                  <textarea
                    rows={3}
                    placeholder="Paste policy, tax circular, contract clause, or financial notes…"
                    value={docForm.textContent}
                    onChange={(e) => setDocForm({ ...docForm, textContent: e.target.value })}
                    className="w-full rounded-lg border border-[#222733] bg-[#0D0F12] p-2.5 text-xs text-[#EDEFF5]"
                  />
                )}
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={uploading || (!docForm.textContent.trim() && !docForm.base64Content)}
                    className="h-9 px-4 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    {uploading ? 'Indexing…' : 'Index for OSCAR'}
                  </button>
                </div>
              </form>

              {docError && (
                <div className="rounded-lg border border-red-900/70 bg-red-950/50 px-3 py-2 text-xs text-red-200">
                  {docError}
                </div>
              )}

              <div className="space-y-2">
                {docsLoading ? (
                  <p className="text-xs text-[#7E8696] py-6 text-center">Loading documents…</p>
                ) : docs.length === 0 ? (
                  <p className="text-xs text-[#7E8696] py-6 text-center">
                    No reference documents indexed yet. Upload documents so OSCAR can cite them accurately.
                  </p>
                ) : (
                  docs.map((d) => (
                    <div
                      key={d.id}
                      className="rounded-lg border border-[#222733] bg-[#14171E] px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[#EDEFF5] truncate">{d.title}</p>
                        <p className="text-[11px] font-mono text-[#7E8696]">
                          {d.scope === 'global' ? 'Global Library' : 'Workspace Private'} · {d.domain.replace(/_/g, ' ')} · v{d.versionNumber} · {d.chunkCount} chunks
                        </p>
                      </div>
                      {d.scope === 'business' && (
                        <button
                          type="button"
                          onClick={() => void deleteDoc(d.id)}
                          className="text-[#7E8696] hover:text-red-400"
                          aria-label={`Delete ${d.title}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
