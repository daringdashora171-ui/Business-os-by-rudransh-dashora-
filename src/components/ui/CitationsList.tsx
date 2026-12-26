import React from 'react';
import { BookOpen, ExternalLink, Globe, ShieldAlert, ShieldCheck } from 'lucide-react';
import { cn } from '../../lib/utils';
import type { ResearchCitation, ResearchMeta } from '../../types';

function safeExternalUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw.trim());
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
    return null;
  } catch {
    return null;
  }
}

function formatAuthorityLabel(tier: string): string {
  switch (tier) {
    case '1_official_regulator':
      return 'Official Regulator';
    case '2_standard_setter':
      return 'Standard Setter';
    case '3_multilateral':
      return 'Multilateral';
    case 'internal_knowledge_base':
      return 'Knowledge Base';
    case '4_verified_reference':
      return 'Approved Ref';
    default:
      return 'Web Source';
  }
}

function formatDomainLabel(domain: string): string {
  return domain.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function CitationsList({
  citations,
  researchMeta,
  variant = 'auto',
}: {
  citations?: ResearchCitation[];
  researchMeta?: ResearchMeta | null;
  variant?: 'dark' | 'auto';
}) {
  const hasCitations = Array.isArray(citations) && citations.length > 0;
  if (!hasCitations && !researchMeta) return null;

  const isDark = variant === 'dark';

  return (
    <div
      className={cn(
        'mt-3 pt-2.5 border-t space-y-2',
        isDark ? 'border-[#222733]' : 'border-[#E6E9EF] dark:border-slate-700/70',
      )}
    >
      {researchMeta && (
        <div
          className={cn(
            'flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono',
            isDark ? 'text-[#7E8696]' : 'text-[#647082] dark:text-slate-400',
          )}
        >
          <span
            className={cn(
              'inline-flex items-center gap-1 font-medium',
              researchMeta.confidenceLevel === 'high'
                ? isDark
                  ? 'text-emerald-400'
                  : 'text-emerald-600 dark:text-emerald-400'
                : researchMeta.confidenceLevel === 'moderate'
                  ? isDark
                    ? 'text-blue-400'
                    : 'text-blue-600 dark:text-blue-400'
                  : isDark
                    ? 'text-amber-400'
                    : 'text-amber-600 dark:text-amber-400',
            )}
          >
            {researchMeta.confidenceLevel === 'high' ? (
              <ShieldCheck className="w-3 h-3" />
            ) : (
              <ShieldAlert className="w-3 h-3" />
            )}
            {researchMeta.confidenceLevel.toUpperCase()} CONFIDENCE
          </span>
          <span>· {formatDomainLabel(researchMeta.domain)}</span>
          <span>· {researchMeta.jurisdiction}</span>
          <span>· Researched {researchMeta.researchDate}</span>
          {researchMeta.usedLiveSearch && <span>· Live Web</span>}
          {researchMeta.cacheHit && <span>· Cached</span>}
        </div>
      )}

      {hasCitations && (
        <div className="space-y-1.5">
          <p
            className={cn(
              'text-[10px] font-mono uppercase tracking-wider',
              isDark ? 'text-[#7E8696]' : 'text-[#647082] dark:text-slate-400',
            )}
          >
            Verified Sources ({citations!.length})
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {citations!.map((cite, idx) => {
              const href = safeExternalUrl(cite.url);
              const isKb = cite.sourceType === 'knowledge_base';
              const body = (
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {isKb ? (
                        <BookOpen className="w-3 h-3 shrink-0 text-blue-400" />
                      ) : (
                        <Globe className="w-3 h-3 shrink-0 text-emerald-400" />
                      )}
                      <span className="truncate font-medium">{cite.title}</span>
                    </div>
                    <p
                      className={cn(
                        'mt-0.5 text-[10px] truncate',
                        isDark ? 'text-[#7E8696]' : 'text-[#647082] dark:text-slate-400',
                      )}
                    >
                      {formatAuthorityLabel(cite.authorityTier)}
                      {cite.domain ? ` · ${cite.domain}` : ''}
                      {cite.sectionLabel ? ` · ${cite.sectionLabel}` : ''}
                      {cite.effectiveDate ? ` · Eff. ${cite.effectiveDate}` : cite.publicationDate ? ` · ${cite.publicationDate}` : ''}
                    </p>
                  </div>
                  {href && <ExternalLink className="w-3 h-3 shrink-0 opacity-60 mt-0.5" />}
                </div>
              );

              if (href) {
                return (
                  <a
                    key={`${href}-${idx}`}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(
                      'block rounded-lg border px-2.5 py-2 text-[11px] transition-colors',
                      isDark
                        ? 'border-[#222733] bg-[#0D0F12] text-[#EDEFF5] hover:border-[#2563EB]/60 hover:bg-[#1B202B]'
                        : 'border-[#E6E9EF] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#1F2937] dark:text-slate-200 hover:border-[#2563EB]/50',
                    )}
                  >
                    {body}
                  </a>
                );
              }
              return (
                <div
                  key={`${cite.title}-${idx}`}
                  className={cn(
                    'rounded-lg border px-2.5 py-2 text-[11px]',
                    isDark
                      ? 'border-[#222733] bg-[#0D0F12] text-[#EDEFF5]'
                      : 'border-[#E6E9EF] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#1F2937] dark:text-slate-200',
                  )}
                >
                  {body}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {researchMeta?.professionalReviewRecommended && (
        <p
          className={cn(
            'text-[10px] italic leading-relaxed',
            isDark ? 'text-amber-300/80' : 'text-amber-700 dark:text-amber-300/90',
          )}
        >
          Note: Educational research summary only. Verify filing deadlines, statutory provisions, and binding compliance positions with a licensed CA, CPA, CS, or legal counsel.
        </p>
      )}
    </div>
  );
}
