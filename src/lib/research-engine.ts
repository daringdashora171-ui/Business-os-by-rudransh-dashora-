import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import { and, asc, desc, eq, gt, inArray, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  adminNotifications,
  knowledgeChunks,
  knowledgeDocuments,
  knowledgeSources,
  knowledgeUpdateLogs,
  researchCache,
  researchConfig,
  researchSessions,
} from '../db/schema.ts';

// ---------------------------------------------------------------------------
// Types & Defaults
// ---------------------------------------------------------------------------

export type KnowledgeDomain =
  | 'accounting'
  | 'finance'
  | 'corporate_law'
  | 'taxation'
  | 'auditing'
  | 'economics'
  | 'general';

export interface ResearchCitation {
  title: string;
  url: string;
  domain: string;
  sourceType: 'live_web' | 'knowledge_base';
  authorityTier: string;
  jurisdictionMatch: boolean;
  publicationDate?: string;
  effectiveDate?: string;
  sectionLabel?: string;
  retrievedAt: string;
  snippet?: string;
}

export interface ResearchMeta {
  domain: KnowledgeDomain;
  jurisdiction: string;
  usedLiveSearch: boolean;
  usedKnowledgeBase: boolean;
  cacheHit: boolean;
  researchDate: string;
  confidenceLevel: 'high' | 'moderate' | 'limited';
  modelUsed: string;
  freshnessRequired: boolean;
  latencyMs: number;
  professionalReviewRecommended: boolean;
}

export interface ResearchConfigMap {
  enabled: boolean;
  liveSearchEnabled: boolean;
  geminiGroundingEnabled: boolean;
  knowledgeBaseEnabled: boolean;
  preferredModel: 'gemini-helium' | 'gemini-3.5-flash-lite';
  fastModel: 'gemini-3.5-flash-lite' | 'gemini-helium';
  defaultThinkingLevel: 'minimal' | 'low' | 'medium' | 'high';
  autoFreshnessDetection: boolean;
  cacheTtlMinutes: number;
  maxDailyResearchPerUser: number;
  maxCitationsPerAnswer: number;
  updateScheduleHours: number;
  domainInstructions: Record<KnowledgeDomain, string>;
}

export const DEFAULT_RESEARCH_CONFIG: ResearchConfigMap = {
  enabled: true,
  liveSearchEnabled: true,
  geminiGroundingEnabled: true,
  knowledgeBaseEnabled: true,
  preferredModel: 'gemini-helium',
  fastModel: 'gemini-3.5-flash-lite',
  defaultThinkingLevel: 'low',
  autoFreshnessDetection: true,
  cacheTtlMinutes: 60,
  maxDailyResearchPerUser: 40,
  maxCitationsPerAnswer: 8,
  updateScheduleHours: 24,
  domainInstructions: {
    accounting:
      'Cite exact IFRS / Ind AS / US GAAP standard numbers and paragraphs when verified. Distinguish recognition, measurement, presentation, and disclosure requirements.',
    finance:
      'Show explicit formulas, assumptions, discount rates, and units. Never guarantee returns or issue personalized stock tips.',
    corporate_law:
      'Verify the exact jurisdiction (e.g., India Companies Act 2013 / SEBI vs UK Companies Act 2006 / Delaware DGCL) and effective dates before citing compliance obligations.',
    taxation:
      'Never mix tax rules across jurisdictions. State the applicable country, assessment/financial year, statutory section, and note when a licensed CA/CPA/tax counsel review is required.',
    auditing:
      'Reference applicable Standards on Auditing (SA/ISA/PCAOB), materiality, evidence sufficiency, and internal control risk.',
    economics:
      'Distinguish historical reported figures from forecasts and central bank guidance, noting reporting dates clearly.',
    general:
      'Answer clearly, concisely, and accurately with verified citations whenever current facts are retrieved.',
  },
};

export const OFFICIAL_APPROVED_SOURCES = [
  // Official Indian Regulators & Standard Setters
  {
    name: 'Ministry of Corporate Affairs (MCA India)',
    domain: 'mca.gov.in',
    baseUrl: 'https://www.mca.gov.in',
    jurisdiction: 'India',
    category: 'corporate_law',
    authorityTier: '1_official_regulator',
    description: 'Companies Act 2013 rules, circulars, notifications, LLP filings, and Ind AS notifications.',
  },
  {
    name: 'Income Tax Department of India',
    domain: 'incometaxindia.gov.in',
    baseUrl: 'https://www.incometaxindia.gov.in',
    jurisdiction: 'India',
    category: 'tax',
    authorityTier: '1_official_regulator',
    description: 'Income Tax Act, Finance Act amendments, CBDT circulars, DTAA treaties, and notifications.',
  },
  {
    name: 'GST Council & CBIC India',
    domain: 'cbic-gst.gov.in',
    baseUrl: 'https://cbic-gst.gov.in',
    jurisdiction: 'India',
    category: 'tax',
    authorityTier: '1_official_regulator',
    description: 'GST rates, CGST/IGST circulars, GST Council meeting recommendations, and compliance updates.',
  },
  {
    name: 'Securities and Exchange Board of India (SEBI)',
    domain: 'sebi.gov.in',
    baseUrl: 'https://www.sebi.gov.in',
    jurisdiction: 'India',
    category: 'securities',
    authorityTier: '1_official_regulator',
    description: 'LODR regulations, ICDR rules, mutual fund circulars, takeover code, and market enforcement.',
  },
  {
    name: 'Reserve Bank of India (RBI)',
    domain: 'rbi.org.in',
    baseUrl: 'https://www.rbi.org.in',
    jurisdiction: 'India',
    category: 'central_bank',
    authorityTier: '1_official_regulator',
    description: 'Monetary policy, repo rate, FEMA regulations, NBFC/banking master directions, and FX data.',
  },
  {
    name: 'Institute of Chartered Accountants of India (ICAI)',
    domain: 'icai.org',
    baseUrl: 'https://www.icai.org',
    jurisdiction: 'India',
    category: 'accounting',
    authorityTier: '2_standard_setter',
    description: 'Ind AS, AS, Standards on Auditing (SA), guidance notes, and technical pronouncements.',
  },
  {
    name: 'Institute of Company Secretaries of India (ICSI)',
    domain: 'icsi.edu',
    baseUrl: 'https://www.icsi.edu',
    jurisdiction: 'India',
    category: 'corporate_law',
    authorityTier: '2_standard_setter',
    description: 'Secretarial Standards (SS-1, SS-2), corporate governance publications, and CS updates.',
  },
  // Global & International Official Sources
  {
    name: 'IFRS Foundation & IASB',
    domain: 'ifrs.org',
    baseUrl: 'https://www.ifrs.org',
    jurisdiction: 'Global',
    category: 'accounting',
    authorityTier: '2_standard_setter',
    description: 'IFRS Accounting Standards, IFRIC interpretations, ISSB sustainability standards, and exposure drafts.',
  },
  {
    name: 'FASB (US GAAP)',
    domain: 'fasb.org',
    baseUrl: 'https://www.fasb.org',
    jurisdiction: 'United States',
    category: 'accounting',
    authorityTier: '2_standard_setter',
    description: 'Accounting Standards Codification (ASC) and Accounting Standards Updates (ASU).',
  },
  {
    name: 'US SEC EDGAR Filings',
    domain: 'sec.gov',
    baseUrl: 'https://www.sec.gov/edgar',
    jurisdiction: 'United States',
    category: 'filings',
    authorityTier: '1_official_regulator',
    description: 'Official 10-K, 10-Q, 8-K, proxy statements, and securities regulatory rules.',
  },
  {
    name: 'Internal Revenue Service (IRS)',
    domain: 'irs.gov',
    baseUrl: 'https://www.irs.gov',
    jurisdiction: 'United States',
    category: 'tax',
    authorityTier: '1_official_regulator',
    description: 'US federal tax rules, Internal Revenue Code guidance, notices, and tax publications.',
  },
  {
    name: 'HM Revenue & Customs (HMRC)',
    domain: 'gov.uk',
    baseUrl: 'https://www.gov.uk/government/organisations/hm-revenue-customs',
    jurisdiction: 'United Kingdom',
    category: 'tax',
    authorityTier: '1_official_regulator',
    description: 'UK corporation tax, income tax, VAT manuals, and Companies House legislation.',
  },
  {
    name: 'Financial Conduct Authority (FCA UK)',
    domain: 'fca.org.uk',
    baseUrl: 'https://www.fca.org.uk',
    jurisdiction: 'United Kingdom',
    category: 'securities',
    authorityTier: '1_official_regulator',
    description: 'UK financial markets regulation, listing rules, and handbook updates.',
  },
  {
    name: 'Federal Tax Authority (FTA UAE)',
    domain: 'tax.gov.ae',
    baseUrl: 'https://tax.gov.ae',
    jurisdiction: 'United Arab Emirates',
    category: 'tax',
    authorityTier: '1_official_regulator',
    description: 'UAE Corporate Tax Law, VAT guides, public clarifications, and transfer pricing rules.',
  },
  {
    name: 'Canada Revenue Agency (CRA)',
    domain: 'canada.ca',
    baseUrl: 'https://www.canada.ca/en/revenue-agency.html',
    jurisdiction: 'Canada',
    category: 'tax',
    authorityTier: '1_official_regulator',
    description: 'Canadian federal income tax, GST/HST technical information, and interpretations.',
  },
  {
    name: 'Australian Taxation Office (ATO)',
    domain: 'ato.gov.au',
    baseUrl: 'https://www.ato.gov.au',
    jurisdiction: 'Australia',
    category: 'tax',
    authorityTier: '1_official_regulator',
    description: 'Australian income tax rulings, GST guidance, superannuation, and corporate tax updates.',
  },
  {
    name: 'OECD Tax & Economic Policy',
    domain: 'oecd.org',
    baseUrl: 'https://www.oecd.org',
    jurisdiction: 'Global',
    category: 'economics',
    authorityTier: '3_multilateral',
    description: 'BEPS Pillar One/Two, Transfer Pricing Guidelines, Model Tax Convention, and Economic Outlook.',
  },
  {
    name: 'International Monetary Fund (IMF)',
    domain: 'imf.org',
    baseUrl: 'https://www.imf.org',
    jurisdiction: 'Global',
    category: 'economics',
    authorityTier: '3_multilateral',
    description: 'World Economic Outlook, Global Financial Stability Report, and country macro data.',
  },
  {
    name: 'World Bank Open Data',
    domain: 'worldbank.org',
    baseUrl: 'https://data.worldbank.org',
    jurisdiction: 'Global',
    category: 'economics',
    authorityTier: '3_multilateral',
    description: 'Global macroeconomic indicators, GDP growth, inflation, and development reports.',
  },
] as const;

// ---------------------------------------------------------------------------
// Security: URL Validation / SSRF Protection & Gemini Client
// ---------------------------------------------------------------------------

export function isSafePublicHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
      return false;
    }
    // Block literal private/loopback/link-local IPv4
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
      const parts = host.split('.').map(Number);
      if (
        parts[0] === 127 ||
        parts[0] === 10 ||
        parts[0] === 0 ||
        (parts[0] === 169 && parts[1] === 254) ||
        (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
        (parts[0] === 192 && parts[1] === 168)
      ) {
        return false;
      }
    }
    // Block IPv6 loopback/private
    if (host === '::1' || host === '[::1]' || host.startsWith('[fc') || host.startsWith('[fd') || host.startsWith('[fe80')) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function extractDomainFromUrl(rawUrl: string): string {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function getGeminiClient(): GoogleGenAI {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_NOT_CONFIGURED');
  }
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export function getResearchProviderStatus() {
  return {
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    googleSearchGrounding: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    embeddingsConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    tavilyConfigured: Boolean(process.env.TAVILY_API_KEY?.trim()),
    braveSearchConfigured: Boolean(process.env.BRAVE_SEARCH_API_KEY?.trim()),
  };
}

// ---------------------------------------------------------------------------
// Seeding & Configuration
// ---------------------------------------------------------------------------

export async function ensureResearchSeeded() {
  const existing = await db.select({ domain: knowledgeSources.domain }).from(knowledgeSources);
  const existingSet = new Set(existing.map((r) => r.domain));
  for (const src of OFFICIAL_APPROVED_SOURCES) {
    if (!existingSet.has(src.domain)) {
      await db
        .insert(knowledgeSources)
        .values({
          name: src.name,
          domain: src.domain,
          baseUrl: src.baseUrl,
          jurisdiction: src.jurisdiction,
          category: src.category,
          authorityTier: src.authorityTier,
          description: src.description,
          enabled: true,
          checkFrequencyHours: 24,
        })
        .onConflictDoNothing({ target: knowledgeSources.domain });
    }
  }
}

export async function getResearchConfig(): Promise<ResearchConfigMap> {
  const [row] = await db
    .select()
    .from(researchConfig)
    .where(eq(researchConfig.configKey, 'global'))
    .limit(1);
  if (!row) return { ...DEFAULT_RESEARCH_CONFIG, domainInstructions: { ...DEFAULT_RESEARCH_CONFIG.domainInstructions } };
  try {
    const parsed = JSON.parse(row.valueJson) as Partial<ResearchConfigMap>;
    return {
      ...DEFAULT_RESEARCH_CONFIG,
      ...parsed,
      domainInstructions: {
        ...DEFAULT_RESEARCH_CONFIG.domainInstructions,
        ...(parsed.domainInstructions ?? {}),
      },
    };
  } catch {
    return { ...DEFAULT_RESEARCH_CONFIG, domainInstructions: { ...DEFAULT_RESEARCH_CONFIG.domainInstructions } };
  }
}

export async function saveResearchConfig(
  next: Partial<ResearchConfigMap>,
  actorEmail: string,
): Promise<ResearchConfigMap> {
  const current = await getResearchConfig();
  const merged: ResearchConfigMap = {
    ...current,
    ...next,
    domainInstructions: {
      ...current.domainInstructions,
      ...(next.domainInstructions ?? {}),
    },
  };
  await db
    .insert(researchConfig)
    .values({
      configKey: 'global',
      valueJson: JSON.stringify(merged),
      updatedBy: actorEmail,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: researchConfig.configKey,
      set: {
        valueJson: JSON.stringify(merged),
        updatedBy: actorEmail,
        updatedAt: new Date(),
      },
    });
  return merged;
}

// ---------------------------------------------------------------------------
// Domain, Jurisdiction & Freshness Classification
// ---------------------------------------------------------------------------

export function classifyResearchQuery(
  query: string,
  defaultCountry?: string,
): {
  domain: KnowledgeDomain;
  jurisdiction: string;
  needsLiveSearch: boolean;
  isHighStakes: boolean;
} {
  const q = query.toLowerCase();

  let domain: KnowledgeDomain = 'general';
  if (/(gst|income tax|tds|tcs|vat|corporate tax|transfer pricing|dtaa|tax treat|tax credit|tax deduction|section \d+|itr|irs|hmrc|ato|cra|beps|pillar two)/.test(q)) {
    domain = 'taxation';
  } else if (/(ifrs|ind as|us gaap|asc \d+|gaap|accounting|consolidation|deferred tax|impairment|lease|revenue recognition|balance sheet|journal entry|financial statement|bookkeeping)/.test(q)) {
    domain = 'accounting';
  } else if (/(audit|internal control|forensic|sox|caro|isa \d+|sa \d+|materiality|audit risk|audit plan)/.test(q)) {
    domain = 'auditing';
  } else if (/(companies act|sebi|mca|icsi|corporate law|governance|board meeting|shareholder|merger|acquisition|m&a|insolvency|ibc|nclt|lodr|icdr|contract|compliance calendar|director|incorporation|secretarial)/.test(q)) {
    domain = 'corporate_law';
  } else if (/(dcf|wacc|valuation|bond|duration|convexity|derivative|option|future|portfolio|sharpe|beta|capm|npv|irr|credit risk|altman|ratio|equity|stock|dividend|capital budgeting|financial model|fixed income|cfa)/.test(q)) {
    domain = 'finance';
  } else if (/(gdp|inflation|cpi|repo rate|fed rate|interest rate|monetary policy|fiscal|economy|macroeconomic|imf|world bank|oecd|rbi policy|central bank)/.test(q)) {
    domain = 'economics';
  }

  let jurisdiction = 'Global';
  if (/(india|indian|ind as|gst|sebi|mca|rbi|icai|icsi|cbic|cbdt|inr|₹|rupee|lakh|crore|income tax act|companies act 2013|nifty|bse|nse)/.test(q)) {
    jurisdiction = 'India';
  } else if (/(united kingdom|\buk\b|hmrc|fca|companies house|gbp|£|pound|vat uk|frs 102)/.test(q)) {
    jurisdiction = 'United Kingdom';
  } else if (/(united states|\busa\b|\bus\b|irs|sec\b|edgar|fasb|us gaap|asc \d+|delaware|10-k|10-q|usd|\$)/.test(q)) {
    jurisdiction = 'United States';
  } else if (/(uae|dubai|abu dhabi|fta uae|aed|dirham)/.test(q)) {
    jurisdiction = 'United Arab Emirates';
  } else if (/(canada|canadian|cra|hst|cad)/.test(q)) {
    jurisdiction = 'Canada';
  } else if (/(australia|australian|ato|aud|asic)/.test(q)) {
    jurisdiction = 'Australia';
  } else if (defaultCountry && defaultCountry.trim()) {
    jurisdiction = defaultCountry.trim();
  }

  const needsLiveSearch =
    /(latest|current|today|now|recent|update|amendment|new rule|2025|2026|2027|budget|circular|notification|news|filing|annual report|10-k|stock price|market|rate|repo|cpi|gdp|gdp growth|guidance|regulation|law change|compare.*tax|verify|search|look up|live|internet|web|ताज़ा|नया|लेटेस्ट|वर्तमान|आज|बजट|संशोधन|नियम)/.test(
      q,
    ) ||
    domain === 'taxation' ||
    domain === 'corporate_law' ||
    domain === 'economics';

  const isHighStakes =
    domain === 'taxation' ||
    domain === 'corporate_law' ||
    domain === 'auditing' ||
    /(legal advice|audit opinion|file tax|tax notice|litigation|invest.*money|valuation opinion|m&a)/.test(q);

  return { domain, jurisdiction, needsLiveSearch, isHighStakes };
}

// ---------------------------------------------------------------------------
// Document Text Extraction, Chunking & Hybrid RAG Retrieval
// ---------------------------------------------------------------------------

export function stripHtmlSafely(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

export function chunkDocumentText(
  text: string,
  maxChars = 1400,
  overlapChars = 180,
): Array<{ chunkIndex: number; sectionLabel: string; content: string; tokenEstimate: number }> {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const paragraphs = normalized.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const chunks: Array<{ chunkIndex: number; sectionLabel: string; content: string; tokenEstimate: number }> = [];
  let current = '';
  let sectionLabel = 'Section 1';
  let chunkIndex = 0;

  const flush = () => {
    const clean = current.trim();
    if (!clean) return;
    chunks.push({
      chunkIndex,
      sectionLabel,
      content: clean,
      tokenEstimate: Math.max(1, Math.round(clean.length / 4)),
    });
    chunkIndex += 1;
    current = clean.length > overlapChars ? clean.slice(-overlapChars) : '';
  };

  for (const para of paragraphs) {
    // Detect headings for cleaner section citations
    if (para.length < 90 && (/^#{1,4}\s/.test(para) || /^section\s+\d+/i.test(para) || /^[A-Z0-9][A-Z0-9\s:.-]{3,60}$/.test(para))) {
      sectionLabel = para.replace(/^#+\s*/, '').slice(0, 80);
    }
    if ((current + '\n\n' + para).length > maxChars && current.trim().length > 0) {
      flush();
    }
    if (para.length > maxChars) {
      for (let i = 0; i < para.length; i += maxChars - overlapChars) {
        current = para.slice(i, i + maxChars);
        flush();
        if (chunks.length >= 120) break;
      }
    } else {
      current = current ? `${current}\n\n${para}` : para;
    }
    if (chunks.length >= 120) break;
  }
  if (current.trim().length > 20 && chunks.length < 120) flush();
  return chunks;
}

async function computeEmbeddingSafe(text: string): Promise<number[] | null> {
  try {
    const ai = getGeminiClient();
    const res = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: [text.slice(0, 2000)],
    });
    const vec = res.embeddings?.[0]?.values;
    if (Array.isArray(vec) && vec.length > 0) return vec;
    return null;
  } catch {
    return null;
  }
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function keywordOverlapScore(query: string, text: string): number {
  const stop = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'what', 'how', 'why', 'when', 'where', 'are', 'is', 'of', 'in', 'to', 'a', 'an', 'on', 'by', 'or', 'as']);
  const tokens = Array.from(
    new Set(
      query
        .toLowerCase()
        .replace(/[^a-z0-9\u0900-\u097f\s-]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 2 && !stop.has(t)),
    ),
  );
  if (!tokens.length) return 0;
  const hay = text.toLowerCase();
  let hits = 0;
  for (const t of tokens) {
    if (hay.includes(t)) hits += 1;
  }
  return hits / tokens.length;
}

export async function extractTextFromUploadedDocument(params: {
  mimeType: string;
  textContent?: string;
  base64Content?: string;
  title: string;
}): Promise<{ text: string; summary: string }> {
  let extracted = '';
  if (params.textContent && params.textContent.trim().length > 0) {
    extracted = params.mimeType.includes('html')
      ? stripHtmlSafely(params.textContent)
      : params.textContent.trim();
  } else if (params.base64Content && params.mimeType === 'application/pdf') {
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: [
        {
          type: 'document',
          mime_type: 'application/pdf',
          data: params.base64Content,
        },
        {
          type: 'text',
          text: 'Extract all meaningful text, headings, tables, section numbers, publication dates, and key citations accurately from this document. Preserve section headings as Markdown (##). Do not summarize away clauses or figures.',
        },
      ],
      generation_config: { thinking_level: 'low' },
      store: false,
    });
    extracted = interaction.output_text?.trim() ?? '';
  } else if (params.base64Content) {
    const decoded = Buffer.from(params.base64Content, 'base64').toString('utf8');
    extracted = params.mimeType.includes('html') ? stripHtmlSafely(decoded) : decoded.trim();
  }

  if (!extracted || extracted.length < 10) {
    throw new Error('Could not extract readable text from this document.');
  }

  // Cap stored extracted text at 350k chars to keep DB fast
  const cleanText = extracted.slice(0, 350_000);
  const summary = cleanText.slice(0, 420).replace(/\s+/g, ' ').trim();
  return { text: cleanText, summary: summary.length >= 415 ? `${summary}…` : summary };
}

export async function ingestKnowledgeDocument(params: {
  scope: 'global' | 'business';
  businessId?: number | null;
  uploadedByUserId?: number | null;
  title: string;
  domain: KnowledgeDomain;
  jurisdiction: string;
  sourceName: string;
  sourceUrl?: string;
  publicationDate?: string;
  effectiveDate?: string;
  licenseNote?: string;
  mimeType: string;
  textContent?: string;
  base64Content?: string;
  parentDocumentId?: number | null;
}) {
  const safeUrl = params.sourceUrl && isSafePublicHttpUrl(params.sourceUrl) ? params.sourceUrl.trim() : '';

  const [pendingDoc] = await db
    .insert(knowledgeDocuments)
    .values({
      scope: params.scope,
      businessId: params.scope === 'business' ? params.businessId ?? null : null,
      uploadedByUserId: params.uploadedByUserId ?? null,
      title: params.title.trim().slice(0, 200),
      domain: params.domain,
      jurisdiction: params.jurisdiction.trim().slice(0, 80) || 'Global',
      sourceName: params.sourceName.trim().slice(0, 140) || 'Uploaded Reference',
      sourceUrl: safeUrl,
      publicationDate: params.publicationDate?.trim().slice(0, 32) ?? '',
      effectiveDate: params.effectiveDate?.trim().slice(0, 32) ?? '',
      licenseNote: params.licenseNote?.trim().slice(0, 240) ?? '',
      mimeType: params.mimeType.slice(0, 80),
      rawSizeBytes: params.base64Content
        ? Math.floor((params.base64Content.length * 3) / 4)
        : Buffer.byteLength(params.textContent ?? '', 'utf8'),
      status: 'processing',
      versionNumber: 1,
      parentDocumentId: params.parentDocumentId ?? null,
      isLatest: true,
    })
    .returning();

  try {
    // Handle versioning safely without overwriting old versions
    let versionNumber = 1;
    let rootParentId = params.parentDocumentId ?? null;
    if (params.parentDocumentId) {
      const [prev] = await db
        .select()
        .from(knowledgeDocuments)
        .where(eq(knowledgeDocuments.id, params.parentDocumentId))
        .limit(1);
      if (prev) {
        rootParentId = prev.parentDocumentId ?? prev.id;
        versionNumber = prev.versionNumber + 1;
        await db
          .update(knowledgeDocuments)
          .set({ isLatest: false, updatedAt: new Date() })
          .where(
            or(
              eq(knowledgeDocuments.id, rootParentId),
              eq(knowledgeDocuments.parentDocumentId, rootParentId),
            ),
          );
      }
    }

    const { text, summary } = await extractTextFromUploadedDocument({
      mimeType: params.mimeType,
      textContent: params.textContent,
      base64Content: params.base64Content,
      title: params.title,
    });

    const contentHash = crypto.createHash('sha256').update(text).digest('hex');
    const chunks = chunkDocumentText(text);

    // Embed up to the first 16 chunks to keep ingestion snappy & cost-controlled; lexical always indexes all chunks
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      let embeddingJson = '';
      if (i < 16) {
        const vec = await computeEmbeddingSafe(`${params.title} | ${c.sectionLabel}\n${c.content}`);
        if (vec) embeddingJson = JSON.stringify(vec);
      }
      await db.insert(knowledgeChunks).values({
        documentId: pendingDoc.id,
        chunkIndex: c.chunkIndex,
        sectionLabel: c.sectionLabel,
        content: c.content,
        tokenEstimate: c.tokenEstimate,
        embeddingJson,
      });
    }

    const [indexed] = await db
      .update(knowledgeDocuments)
      .set({
        versionNumber,
        parentDocumentId: rootParentId,
        isLatest: true,
        status: 'indexed',
        contentHash,
        extractedText: text,
        summary,
        chunkCount: chunks.length,
        updatedAt: new Date(),
      })
      .where(eq(knowledgeDocuments.id, pendingDoc.id))
      .returning();

    return indexed;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Document indexing failed.';
    const [failed] = await db
      .update(knowledgeDocuments)
      .set({ status: 'failed', errorMessage: message.slice(0, 400), updatedAt: new Date() })
      .where(eq(knowledgeDocuments.id, pendingDoc.id))
      .returning();
    throw new Error(failed?.errorMessage || message);
  }
}

export interface RetrievedEvidence {
  documentId: number;
  title: string;
  sourceName: string;
  sourceUrl: string;
  domain: string;
  jurisdiction: string;
  publicationDate: string;
  effectiveDate: string;
  versionNumber: number;
  sectionLabel: string;
  content: string;
  score: number;
}

export async function searchKnowledgeBase(params: {
  query: string;
  businessId?: number | null;
  domain?: string;
  jurisdiction?: string;
  limit?: number;
}): Promise<RetrievedEvidence[]> {
  const limit = Math.min(12, Math.max(1, params.limit ?? 6));

  const scopeClause = params.businessId
    ? or(eq(knowledgeDocuments.scope, 'global'), eq(knowledgeDocuments.businessId, params.businessId))
    : eq(knowledgeDocuments.scope, 'global');

  const docs = await db
    .select({
      id: knowledgeDocuments.id,
      title: knowledgeDocuments.title,
      sourceName: knowledgeDocuments.sourceName,
      sourceUrl: knowledgeDocuments.sourceUrl,
      domain: knowledgeDocuments.domain,
      jurisdiction: knowledgeDocuments.jurisdiction,
      publicationDate: knowledgeDocuments.publicationDate,
      effectiveDate: knowledgeDocuments.effectiveDate,
      versionNumber: knowledgeDocuments.versionNumber,
      isLatest: knowledgeDocuments.isLatest,
    })
    .from(knowledgeDocuments)
    .where(and(scopeClause, eq(knowledgeDocuments.status, 'indexed'), eq(knowledgeDocuments.isLatest, true)))
    .orderBy(desc(knowledgeDocuments.updatedAt))
    .limit(80);

  if (!docs.length) return [];

  const docMap = new Map(docs.map((d) => [d.id, d]));
  const docIds = docs.map((d) => d.id);

  const chunks = await db
    .select({
      documentId: knowledgeChunks.documentId,
      sectionLabel: knowledgeChunks.sectionLabel,
      content: knowledgeChunks.content,
      embeddingJson: knowledgeChunks.embeddingJson,
    })
    .from(knowledgeChunks)
    .where(inArray(knowledgeChunks.documentId, docIds))
    .limit(400);

  if (!chunks.length) return [];

  const hasAnyEmbeddings = chunks.some((c) => c.embeddingJson.length > 5);
  const queryVec = hasAnyEmbeddings ? await computeEmbeddingSafe(params.query) : null;

  const scored: RetrievedEvidence[] = [];
  for (const ch of chunks) {
    const doc = docMap.get(ch.documentId);
    if (!doc) continue;

    const lexical = keywordOverlapScore(params.query, `${doc.title} ${ch.sectionLabel} ${ch.content}`);
    let semantic = 0;
    if (queryVec && ch.embeddingJson) {
      try {
        const vec = JSON.parse(ch.embeddingJson) as number[];
        semantic = Math.max(0, cosineSimilarity(queryVec, vec));
      } catch {
        semantic = 0;
      }
    }

    let boost = 0;
    if (params.domain && params.domain !== 'general' && doc.domain === params.domain) boost += 0.12;
    if (params.jurisdiction && params.jurisdiction !== 'Global' && doc.jurisdiction.toLowerCase() === params.jurisdiction.toLowerCase()) boost += 0.12;

    const score = queryVec && semantic > 0 ? semantic * 0.65 + lexical * 0.35 + boost : lexical + boost;
    if (score > 0.12) {
      scored.push({
        documentId: doc.id,
        title: doc.title,
        sourceName: doc.sourceName,
        sourceUrl: doc.sourceUrl,
        domain: doc.domain,
        jurisdiction: doc.jurisdiction,
        publicationDate: doc.publicationDate,
        effectiveDate: doc.effectiveDate,
        versionNumber: doc.versionNumber,
        sectionLabel: ch.sectionLabel,
        content: ch.content,
        score: Math.round(score * 1000) / 1000,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}

// ---------------------------------------------------------------------------
// Live Internet Research Engine (Google Search Grounding + Citations + Cache)
// ---------------------------------------------------------------------------

export interface ExpertResearchResult {
  answer: string;
  citations: ResearchCitation[];
  meta: ResearchMeta;
  knowledgeHits: RetrievedEvidence[];
}

export async function runExpertResearchQuery(params: {
  scope: 'business' | 'admin';
  businessId?: number | null;
  userId?: number | null;
  query: string;
  language?: 'en-US' | 'hi-IN';
  jurisdictionOverride?: string;
  forceLiveSearch?: boolean;
  includeUrls?: string[];
  workspaceContext?: string;
}): Promise<ExpertResearchResult> {
  const startMs = Date.now();
  const researchDate = new Date().toISOString().slice(0, 10);

  await ensureResearchSeeded();
  const config = await getResearchConfig();
  if (!config.enabled) {
    throw new Error('The OSCAR Global Expert Research Engine is currently disabled by the administrator.');
  }

  const classified = classifyResearchQuery(params.query, params.jurisdictionOverride);
  const effectiveJurisdiction =
    params.jurisdictionOverride && params.jurisdictionOverride !== 'Auto'
      ? params.jurisdictionOverride
      : classified.jurisdiction;
  const shouldSearchWeb =
    config.liveSearchEnabled &&
    config.geminiGroundingEnabled &&
    (params.forceLiveSearch === true ||
      (params.forceLiveSearch !== false && (config.autoFreshnessDetection ? classified.needsLiveSearch : true)));

  const queryHash = crypto
    .createHash('sha256')
    .update(`${classified.domain}::${effectiveJurisdiction}::${params.language ?? 'en-US'}::${params.query.trim().toLowerCase()}`)
    .digest('hex');

  const cacheKey = `${queryHash}::${shouldSearchWeb ? 'live' : 'base'}`;

  // 1. Check TTL cache (skip if user supplies custom URLs or private workspace context)
  if (!params.includeUrls?.length && !params.workspaceContext && config.cacheTtlMinutes > 0) {
    const [cached] = await db
      .select()
      .from(researchCache)
      .where(and(eq(researchCache.cacheKey, cacheKey), gt(researchCache.expiresAt, new Date())))
      .limit(1);

    if (cached) {
      try {
        const parsed = JSON.parse(cached.payloadJson) as ExpertResearchResult;
        await db
          .update(researchCache)
          .set({ hitCount: sql`${researchCache.hitCount} + 1` })
          .where(eq(researchCache.id, cached.id));

        const latencyMs = Date.now() - startMs;
        await db.insert(researchSessions).values({
          scope: params.scope,
          businessId: params.businessId ?? null,
          userId: params.userId ?? null,
          query: params.query.slice(0, 1000),
          queryHash,
          domain: classified.domain,
          jurisdiction: effectiveJurisdiction,
          modelUsed: parsed.meta.modelUsed,
          searchProvider: shouldSearchWeb ? 'gemini_google_search' : 'knowledge_base',
          usedLiveSearch: parsed.meta.usedLiveSearch,
          cacheHit: true,
          citationsCount: parsed.citations.length,
          sourcesJson: JSON.stringify(parsed.citations),
          confidenceLevel: parsed.meta.confidenceLevel,
          latencyMs,
          estimatedTokens: Math.round((params.query.length + parsed.answer.length) / 4),
          status: 'ok',
          researchDate: parsed.meta.researchDate,
        });

        return {
          ...parsed,
          meta: { ...parsed.meta, cacheHit: true, latencyMs },
        };
      } catch {
        // Ignore corrupted cache entry and proceed fresh
      }
    }
  }

  // 2. Load approved sources for authority tier matching
  const approvedSources = await db
    .select()
    .from(knowledgeSources)
    .where(eq(knowledgeSources.enabled, true));
  const approvedDomainMap = new Map(approvedSources.map((s) => [s.domain.toLowerCase(), s]));

  // 3. Hybrid Knowledge Base Retrieval (strictly scoped)
  const knowledgeHits = config.knowledgeBaseEnabled
    ? await searchKnowledgeBase({
        query: params.query,
        businessId: params.scope === 'business' ? params.businessId : null,
        domain: classified.domain,
        jurisdiction: effectiveJurisdiction,
        limit: 5,
      })
    : [];

  const kbContextBlock =
    knowledgeHits.length > 0
      ? knowledgeHits
          .map(
            (h, i) =>
              `[KB-${i + 1}] Title: ${h.title} (v${h.versionNumber}) | Source: ${h.sourceName} | Domain: ${h.domain} | Jurisdiction: ${h.jurisdiction} | Pub: ${h.publicationDate || 'N/A'} | Effective: ${h.effectiveDate || 'N/A'} | Section: ${h.sectionLabel}\n${h.content.slice(0, 900)}`,
          )
          .join('\n\n')
      : 'No matching documents found in the internal knowledge base.';

  const preferredDomainsHint = approvedSources
    .filter((s) => s.jurisdiction === effectiveJurisdiction || s.jurisdiction === 'Global')
    .slice(0, 10)
    .map((s) => `${s.name} (${s.domain})`)
    .join(', ');

  const safeUrls = (params.includeUrls ?? []).filter((u) => isSafePublicHttpUrl(u)).slice(0, 5);
  const langRule =
    params.language === 'hi-IN'
      ? 'Respond clearly and professionally in Hindi (Devanagari script), keeping statutory sections, standard numbers (Ind AS, IFRS, SA), formulas, and source titles accurate.'
      : 'Match the user language naturally (English, Hindi, or Hinglish) with executive professional clarity.';

  const domainInstruction =
    config.domainInstructions[classified.domain] || config.domainInstructions.general;

  const systemInstruction = `You are OSCAR — BusinessOS Global Expert Knowledge & Live Research Engine (created inside BusinessOS, founder: Rudransh Dashora).
Today's research date: ${researchDate}
Classified Domain: ${classified.domain.toUpperCase()}
Applicable Jurisdiction: ${effectiveJurisdiction}
High-Stakes Professional Topic: ${classified.isHighStakes ? 'Yes — include explicit verification & licensed professional review guidance.' : 'Standard'}

CORE EPISTEMIC RULES (STRICT):
1. NEVER invent citations, URLs, legal sections, tax rates, accounting standard paragraphs, financial statements, or market prices.
2. Clearly label and separate:
   - **Current Verified Information** (backed by live search results or authoritative KB excerpts, noting date)
   - **Historical Information** (prior periods/superseded guidance)
   - **Estimates / Calculations / AI Interpretation**
   - **Uncertainty or Source Disagreements** (explicitly explain conflicts when sources differ)
3. Respect jurisdiction boundaries strictly—NEVER apply one country's tax or corporate law rules to another country without stating the difference.
4. For complex questions, structure your response clearly: Direct Answer, Applicable Framework & Jurisdiction, Evidence & Analysis, Practical Next Steps, and Verification / Professional Review Note.
5. ${domainInstruction}
6. Never claim you are more competent than every certified professional or issue a certified audit opinion, legal opinion, or guaranteed investment recommendation.
7. Prefer official authoritative sources when researching: ${preferredDomainsHint || 'Official government regulators and standard setters'}.
8. ${langRule}

INTERNAL KNOWLEDGE BASE EVIDENCE (cite as [KB-#] if used):
${kbContextBlock}
${params.workspaceContext ? `\nWORKSPACE CONTEXT:\n${params.workspaceContext}` : ''}`;

  const tools: Array<{ type: 'google_search' } | { type: 'url_context' }> = [];
  if (shouldSearchWeb) tools.push({ type: 'google_search' });
  if (safeUrls.length > 0 && config.liveSearchEnabled) tools.push({ type: 'url_context' });

  const modelToUse = config.preferredModel || 'gemini-helium';
  const promptWithUrls =
    safeUrls.length > 0
      ? `${params.query}\n\nInspect these verified URLs where helpful:\n${safeUrls.join('\n')}`
      : params.query;

  try {
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: modelToUse,
      system_instruction: systemInstruction,
      input: promptWithUrls,
      ...(tools.length > 0 ? { tools } : {}),
      generation_config: {
        thinking_level: config.defaultThinkingLevel || 'low',
      },
      store: false,
    });

    const answer = interaction.output_text?.trim() || 'No research synthesis could be generated. Please rephrase your question.';

    // Extract REAL url_citation annotations returned by Gemini Search Grounding
    const citationsByUrl = new Map<string, ResearchCitation>();

    // First include actually matched KB evidence citations
    for (const h of knowledgeHits.slice(0, 4)) {
      const key = h.sourceUrl || `kb://${h.documentId}/${h.sectionLabel}`;
      citationsByUrl.set(key, {
        title: `${h.title} (v${h.versionNumber})`,
        url: h.sourceUrl && isSafePublicHttpUrl(h.sourceUrl) ? h.sourceUrl : '',
        domain: h.sourceUrl ? extractDomainFromUrl(h.sourceUrl) : 'knowledge-base',
        sourceType: 'knowledge_base',
        authorityTier: 'internal_knowledge_base',
        jurisdictionMatch:
          effectiveJurisdiction === 'Global' ||
          h.jurisdiction.toLowerCase() === effectiveJurisdiction.toLowerCase(),
        publicationDate: h.publicationDate || undefined,
        effectiveDate: h.effectiveDate || undefined,
        sectionLabel: h.sectionLabel || undefined,
        retrievedAt: researchDate,
        snippet: h.content.slice(0, 180),
      });
    }

    // Next extract REAL grounded web citations from interaction.steps
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url && isSafePublicHttpUrl(ann.url)) {
                const domain = extractDomainFromUrl(ann.url);
                if (!citationsByUrl.has(ann.url)) {
                  let matchedSource = approvedDomainMap.get(domain);
                  if (!matchedSource) {
                    for (const [approvedDomain, src] of approvedDomainMap.entries()) {
                      if (domain === approvedDomain || domain.endsWith(`.${approvedDomain}`)) {
                        matchedSource = src;
                        break;
                      }
                    }
                  }
                  citationsByUrl.set(ann.url, {
                    title: ann.title || matchedSource?.name || domain,
                    url: ann.url,
                    domain,
                    sourceType: 'live_web',
                    authorityTier: matchedSource?.authorityTier ?? 'web_source',
                    jurisdictionMatch: matchedSource
                      ? effectiveJurisdiction === 'Global' ||
                        matchedSource.jurisdiction === 'Global' ||
                        matchedSource.jurisdiction.toLowerCase() === effectiveJurisdiction.toLowerCase()
                      : false,
                    retrievedAt: researchDate,
                  });
                }
              }
            }
          }
        }
      }
    }

    const citations = Array.from(citationsByUrl.values()).slice(0, config.maxCitationsPerAnswer || 8);
    const officialHits = citations.filter(
      (c) => c.authorityTier === '1_official_regulator' || c.authorityTier === '2_standard_setter',
    ).length;

    const confidenceLevel: 'high' | 'moderate' | 'limited' =
      officialHits >= 1 || (citations.length >= 2 && knowledgeHits.length >= 1)
        ? 'high'
        : citations.length >= 1 || knowledgeHits.length >= 1
          ? 'moderate'
          : 'limited';

    const latencyMs = Date.now() - startMs;
    const meta: ResearchMeta = {
      domain: classified.domain,
      jurisdiction: effectiveJurisdiction,
      usedLiveSearch: shouldSearchWeb,
      usedKnowledgeBase: knowledgeHits.length > 0,
      cacheHit: false,
      researchDate,
      confidenceLevel,
      modelUsed: modelToUse,
      freshnessRequired: classified.needsLiveSearch,
      latencyMs,
      professionalReviewRecommended: classified.isHighStakes,
    };

    const result: ExpertResearchResult = { answer, citations, meta, knowledgeHits };

    // Log session in DB for admin monitoring & cost control
    await db.insert(researchSessions).values({
      scope: params.scope,
      businessId: params.businessId ?? null,
      userId: params.userId ?? null,
      query: params.query.slice(0, 1000),
      queryHash,
      domain: classified.domain,
      jurisdiction: effectiveJurisdiction,
      modelUsed: modelToUse,
      searchProvider: shouldSearchWeb ? 'gemini_google_search' : knowledgeHits.length > 0 ? 'knowledge_base' : 'model_only',
      usedLiveSearch: shouldSearchWeb,
      cacheHit: false,
      citationsCount: citations.length,
      sourcesJson: JSON.stringify(citations),
      confidenceLevel,
      latencyMs,
      estimatedTokens: Math.round((systemInstruction.length + params.query.length + answer.length) / 4),
      status: 'ok',
      researchDate,
    });

    // Save to TTL cache when query is reusable (not bound to private workspace data)
    if (!params.includeUrls?.length && !params.workspaceContext && config.cacheTtlMinutes > 0) {
      const expiresAt = new Date(Date.now() + config.cacheTtlMinutes * 60_000);
      await db
        .insert(researchCache)
        .values({
          cacheKey,
          domain: classified.domain,
          jurisdiction: effectiveJurisdiction,
          payloadJson: JSON.stringify(result),
          hitCount: 0,
          expiresAt,
        })
        .onConflictDoUpdate({
          target: researchCache.cacheKey,
          set: {
            payloadJson: JSON.stringify(result),
            expiresAt,
          },
        });
    }

    return result;
  } catch (err) {
    const latencyMs = Date.now() - startMs;
    const msg = err instanceof Error ? err.message : 'Research query failed.';
    await db.insert(researchSessions).values({
      scope: params.scope,
      businessId: params.businessId ?? null,
      userId: params.userId ?? null,
      query: params.query.slice(0, 1000),
      queryHash,
      domain: classified.domain,
      jurisdiction: effectiveJurisdiction,
      modelUsed: modelToUse,
      searchProvider: shouldSearchWeb ? 'gemini_google_search' : 'model_only',
      usedLiveSearch: shouldSearchWeb,
      cacheHit: false,
      citationsCount: 0,
      sourcesJson: '[]',
      confidenceLevel: 'limited',
      latencyMs,
      estimatedTokens: 0,
      status: 'failed',
      errorMessage: msg.slice(0, 400),
      researchDate,
    });
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Automated Knowledge Update Check Sweep (Preserves History, Never Overwrites)
// ---------------------------------------------------------------------------

export async function runKnowledgeUpdateSweep(options?: {
  sourceIds?: number[];
  maxSources?: number;
}) {
  await ensureResearchSeeded();
  const maxSources = Math.min(8, Math.max(1, options?.maxSources ?? 4));

  const targetSources = options?.sourceIds?.length
    ? await db
        .select()
        .from(knowledgeSources)
        .where(and(eq(knowledgeSources.enabled, true), inArray(knowledgeSources.id, options.sourceIds)))
        .limit(maxSources)
    : await db
        .select()
        .from(knowledgeSources)
        .where(eq(knowledgeSources.enabled, true))
        .orderBy(asc(knowledgeSources.lastCheckedAt))
        .limit(maxSources);

  const ai = getGeminiClient();
  const today = new Date().toISOString().slice(0, 10);
  const results: Array<{
    sourceId: number;
    sourceName: string;
    status: 'checked_no_change' | 'update_detected' | 'failed';
    summary: string;
    detectedTitle: string;
    detectedUrl: string;
    publicationDate: string;
  }> = [];

  for (const src of targetSources) {
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: `You monitor official regulatory and accounting standard setter announcements for BusinessOS. Today is ${today}. Use live search to check the latest recent circular, amendment, rule update, or press release published on site:${src.domain} (${src.name}, ${src.jurisdiction}). Never invent a title, date, or URL.`,
        input: `Check the latest official circular, notification, regulatory amendment, or standard update from ${src.name} (site:${src.domain}). Return a brief factual JSON report.`,
        tools: [{ type: 'google_search' }],
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              updateDetected: { type: 'boolean' },
              detectedTitle: { type: 'string' },
              detectedUrl: { type: 'string' },
              publicationDate: { type: 'string' },
              summary: { type: 'string' },
            },
            required: ['updateDetected', 'summary'],
          },
        },
        store: false,
      });

      const raw = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()) as {
        updateDetected?: boolean;
        detectedTitle?: string;
        detectedUrl?: string;
        publicationDate?: string;
        summary?: string;
      };

      const safeDetectedUrl =
        parsed.detectedUrl && isSafePublicHttpUrl(parsed.detectedUrl) ? parsed.detectedUrl : '';

      const status = parsed.updateDetected && (parsed.detectedTitle || safeDetectedUrl)
        ? 'update_detected'
        : 'checked_no_change';

      await db.insert(knowledgeUpdateLogs).values({
        sourceId: src.id,
        sourceName: src.name,
        jurisdiction: src.jurisdiction,
        status,
        summary: String(parsed.summary || 'Checked source for recent publications.').slice(0, 600),
        detectedTitle: String(parsed.detectedTitle || '').slice(0, 220),
        detectedUrl: safeDetectedUrl,
        publicationDate: String(parsed.publicationDate || '').slice(0, 40),
      });

      await db
        .update(knowledgeSources)
        .set({
          lastCheckedAt: new Date(),
          lastUpdateStatus: status === 'update_detected' ? 'update_detected' : 'ok',
          lastError: '',
          updatedAt: new Date(),
        })
        .where(eq(knowledgeSources.id, src.id));

      if (status === 'update_detected') {
        await db.insert(adminNotifications).values({
          severity: 'info',
          category: 'system',
          title: `Knowledge Update Detected · ${src.name}`,
          message: String(parsed.detectedTitle || parsed.summary || 'New official publication detected.').slice(0, 300),
          relatedEntityType: 'knowledge_source',
          relatedEntityId: String(src.id),
          isRead: false,
        });
      }

      results.push({
        sourceId: src.id,
        sourceName: src.name,
        status,
        summary: String(parsed.summary || 'Checked source.'),
        detectedTitle: String(parsed.detectedTitle || ''),
        detectedUrl: safeDetectedUrl,
        publicationDate: String(parsed.publicationDate || ''),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Update check failed.';
      await db.insert(knowledgeUpdateLogs).values({
        sourceId: src.id,
        sourceName: src.name,
        jurisdiction: src.jurisdiction,
        status: 'failed',
        summary: msg.slice(0, 400),
      });
      await db
        .update(knowledgeSources)
        .set({
          lastCheckedAt: new Date(),
          lastUpdateStatus: 'failed',
          lastError: msg.slice(0, 300),
          updatedAt: new Date(),
        })
        .where(eq(knowledgeSources.id, src.id));
      results.push({
        sourceId: src.id,
        sourceName: src.name,
        status: 'failed',
        summary: msg.slice(0, 200),
        detectedTitle: '',
        detectedUrl: '',
        publicationDate: '',
      });
    }
  }

  return results;
}
