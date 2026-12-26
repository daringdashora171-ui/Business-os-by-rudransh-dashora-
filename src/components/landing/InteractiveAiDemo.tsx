import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Loader2, RotateCcw } from 'lucide-react';
import { Button, Textarea } from '../ui/primitives';
import type { DemoAnalysisOutput } from '../../types';

const SAMPLE_PROMPTS = [
  'My restaurant is getting fewer customers this month. What should I do?',
  'Our agency has leads asking for quotes, but very few sign proposals.',
  'How can our retail shop lower monthly expenses without hurting service?',
];

const SAMPLE_WALKTHROUGH: DemoAnalysisOutput = {
  problemAnalysis:
    'A single-month dip in restaurant covers usually stems from a mix of local foot-traffic variance, reduced repeat visits, or weakened mid-week discovery. Isolate whether weekday lunches, weekend dinners, or delivery orders dropped most before changing prices.',
  possibleCauses: [
    'Seasonal weather shifts or nearby construction lowering walk-in traffic',
    'Fewer repeat visits due to inconsistent follow-up or loyalty incentives',
    'Local search visibility slipping behind newer nearby competitors',
    'Menu fatigue or slower table turnover during peak dinner hours',
  ],
  recommendedActions: [
    'Compare last 30 days of POS covers by daypart (lunch, dinner, takeout) to pinpoint the gap',
    'Audit Google Business Profile hours, photos, and recent customer review replies this week',
    'Introduce a focused Tuesday–Thursday fixed-price bundle rather than discounting the full menu',
    'Follow up with past catering, reservation, or loyalty contacts using a short seasonal note',
  ],
  marketingIdeas: [
    'Run a neighborhood office lunch card offering a complimentary drink after four visits',
    'Publish two short behind-the-scenes kitchen clips featuring the highest-margin dish',
    'Partner with one nearby boutique, gym, or theater for cross-promoted evening vouchers',
  ],
  metricsToMonitor: [
    'Covers per service daypart (weekday vs. weekend)',
    'Repeat guest percentage over a 30-day rolling window',
    'Average check size and gross margin on promoted bundles',
    'Google Maps direction requests and reservation conversion rate',
  ],
};

export function InteractiveAiDemo({ aiConfigured }: { aiConfigured: boolean | null }) {
  const [problem, setProblem] = useState(SAMPLE_PROMPTS[0]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<'live' | 'sample' | null>(null);
  const [result, setResult] = useState<DemoAnalysisOutput | null>(null);

  async function handleAnalyze(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const trimmed = problem.trim();
    if (trimmed.length < 10) {
      setError('Please describe your business challenge in at least 10 characters.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/demo/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ problem: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to analyze right now. You can preview the sample format below.');
        return;
      }
      setResult(data.analysis);
      setMode('live');
    } catch {
      setError('Could not reach the analysis service. Please try again or preview the sample format.');
    } finally {
      setLoading(false);
    }
  }

  function loadSampleFormat() {
    setError(null);
    setProblem(SAMPLE_PROMPTS[0]);
    setResult(SAMPLE_WALKTHROUGH);
    setMode('sample');
  }

  return (
    <section id="ai-demo" className="py-24 md:py-28 border-t border-[#ECEFF4] bg-[#F7F8FA]">
      <div className="max-w-6xl mx-auto px-6">
        <div className="max-w-2xl mb-12">
          <p className="text-xs font-medium text-[#2563EB] mb-3">Interactive AI Assistant Demo</p>
          <h2 className="text-3xl md:text-4xl font-bold tracking-tight text-[#0B0F19]">
            See What Your AI Business Assistant Can Do.
          </h2>
          <p className="mt-4 text-base text-[#525D6D] leading-relaxed">
            Describe a real challenge from your operations, sales, or marketing.
            {aiConfigured === false
              ? ' Live AI is currently awaiting an API key, so you can explore the clearly labeled sample walkthrough below.'
              : ' Responses are generated live using Google Gemini on the server.'}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Prompt Input Column */}
          <form
            onSubmit={handleAnalyze}
            className="lg:col-span-5 rounded-2xl border border-[#E2E6EE] bg-white p-6 elevation-card space-y-5"
          >
            <div>
              <label htmlFor="demo-problem" className="block text-sm font-semibold text-[#0B0F19] mb-2">
                Your business challenge
              </label>
              <Textarea
                id="demo-problem"
                rows={5}
                value={problem}
                onChange={(e) => setProblem(e.target.value)}
                placeholder="Example: My restaurant is getting fewer customers this month. What should I do?"
                className="resize-none text-sm leading-relaxed"
              />
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-[#647082]">Try an example prompt</p>
              <div className="flex flex-col gap-1.5">
                {SAMPLE_PROMPTS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setProblem(item)}
                    className="text-left text-xs text-[#374151] hover:text-[#2563EB] py-1.5 px-2.5 rounded-lg hover:bg-[#F4F6FA] transition-colors"
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>

            {error ? (
              <div className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 text-xs text-[#991B1B] leading-relaxed">
                {error}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button type="submit" disabled={loading} className="flex-1 min-w-[160px]">
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Analyzing…
                  </>
                ) : (
                  <>
                    Analyze with AI
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </Button>
              <Button type="button" variant="secondary" onClick={loadSampleFormat} disabled={loading}>
                Load Sample Output
              </Button>
            </div>
            <p className="text-[11px] text-[#647082]">
              Outputs are practical suggestions and estimates, not legal or guaranteed financial advice.
            </p>
          </form>

          {/* Structured Result Column */}
          <div className="lg:col-span-7 rounded-2xl border border-[#E2E6EE] bg-white p-6 md:p-7 elevation-card min-h-[420px]">
            {!result && !loading && (
              <div className="h-full min-h-[360px] flex flex-col justify-center">
                <p className="text-sm font-semibold text-[#0B0F19]">Structured brief appears here</p>
                <p className="text-sm text-[#525D6D] mt-2 max-w-md leading-relaxed">
                  Submit a scenario to receive a clear diagnosis, possible causes, ranked action items, low-cost marketing ideas, and metrics to track.
                </p>
                <div className="mt-8 grid grid-cols-2 gap-x-6 gap-y-3 text-xs text-[#647082] border-t border-[#ECEFF4] pt-6">
                  <span>01. Problem analysis</span>
                  <span>02. Possible causes</span>
                  <span>03. Recommended actions</span>
                  <span>04. Marketing ideas & KPIs</span>
                </div>
              </div>
            )}

            {loading && (
              <div className="space-y-5 animate-pulse py-2" aria-busy="true">
                <div className="h-4 w-36 bg-[#ECEFF4] rounded" />
                <div className="h-16 w-full bg-[#F3F5F8] rounded-lg" />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div className="h-28 bg-[#F3F5F8] rounded-lg" />
                  <div className="h-28 bg-[#F3F5F8] rounded-lg" />
                </div>
                <div className="h-24 w-full bg-[#F3F5F8] rounded-lg" />
              </div>
            )}

            {result && !loading && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25 }}
                className="space-y-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#ECEFF4]">
                  <div>
                    <p className="text-xs font-medium text-[#2563EB]">
                      {mode === 'live' ? 'Live Gemini AI response' : 'Sample walkthrough (not live AI)'}
                    </p>
                    <h3 className="text-lg font-semibold text-[#0B0F19] mt-0.5">Operational Action Brief</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setResult(null);
                      setMode(null);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs text-[#525D6D] hover:text-[#0B0F19] transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset
                  </button>
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-[#0B0F19] mb-1.5">01. Problem Analysis</h4>
                  <p className="text-sm text-[#374151] leading-relaxed">{result.problemAnalysis}</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2 border-t border-[#F0F2F6]">
                  <div>
                    <h4 className="text-xs font-semibold text-[#0B0F19] mb-2">02. Possible Causes</h4>
                    <ul className="space-y-1.5 text-sm text-[#525D6D]">
                      {result.possibleCauses.map((item) => (
                        <li key={item} className="leading-snug flex gap-2">
                          <span className="text-[#94A3B8] select-none">—</span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-[#0B0F19] mb-2">03. Recommended Actions</h4>
                    <ul className="space-y-1.5 text-sm text-[#525D6D]">
                      {result.recommendedActions.map((item) => (
                        <li key={item} className="leading-snug flex gap-2">
                          <span className="text-[#2563EB] select-none">—</span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2 border-t border-[#F0F2F6]">
                  <div>
                    <h4 className="text-xs font-semibold text-[#0B0F19] mb-2">04. Marketing Ideas</h4>
                    <ul className="space-y-1.5 text-sm text-[#525D6D]">
                      {result.marketingIdeas.map((item) => (
                        <li key={item} className="leading-snug flex gap-2">
                          <span className="text-[#94A3B8] select-none">—</span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-[#0B0F19] mb-2">05. Metrics to Monitor</h4>
                    <ul className="space-y-1.5 text-sm text-[#525D6D]">
                      {result.metricsToMonitor.map((item) => (
                        <li key={item} className="leading-snug flex gap-2">
                          <span className="text-[#94A3B8] select-none">—</span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </motion.div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
