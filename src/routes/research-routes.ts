import express, { type Response } from 'express';
import { and, asc, desc, eq, gt, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  knowledgeChunks,
  knowledgeDocuments,
  knowledgeSources,
  knowledgeUpdateLogs,
  researchCache,
  researchSessions,
} from '../db/schema.ts';
import { getOrCreateUser, getOwnedBusiness } from '../db/queries.ts';
import { logAuditEvent, recordPlatformError } from '../db/admin-queries.ts';
import { runFinancialAnalysis } from '../lib/financial-engine.ts';
import {
  ensureResearchSeeded,
  extractDomainFromUrl,
  getResearchConfig,
  getResearchProviderStatus,
  ingestKnowledgeDocument,
  isSafePublicHttpUrl,
  runExpertResearchQuery,
  runKnowledgeUpdateSweep,
  saveResearchConfig,
  type KnowledgeDomain,
  type ResearchCitation,
} from '../lib/research-engine.ts';
import { requireAdmin, requireAuth, type AuthRequest } from '../middleware/auth.ts';

export const businessResearchRouter = express.Router({ mergeParams: true });
export const adminResearchRouter = express.Router();

const DOMAIN_ENUM = z.enum([
  'accounting',
  'finance',
  'corporate_law',
  'taxation',
  'auditing',
  'economics',
  'general',
]);

function parsePositiveId(raw: unknown): number | null {
  const s = String(raw ?? '');
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function safeParseCitations(raw: string): ResearchCitation[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ResearchCitation[]) : [];
  } catch {
    return [];
  }
}

function isRateLimitError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('429') ||
    lower.includes('too_many_requests') ||
    lower.includes('rate limit') ||
    lower.includes('exceeded your current quota')
  );
}

function serializeDocument(row: typeof knowledgeDocuments.$inferSelect) {
  return {
    id: row.id,
    scope: row.scope as 'global' | 'business',
    businessId: row.businessId,
    uploadedByUserId: row.uploadedByUserId,
    title: row.title,
    domain: row.domain as KnowledgeDomain,
    jurisdiction: row.jurisdiction,
    sourceName: row.sourceName,
    sourceUrl: row.sourceUrl,
    publicationDate: row.publicationDate,
    effectiveDate: row.effectiveDate,
    versionNumber: row.versionNumber,
    parentDocumentId: row.parentDocumentId,
    isLatest: row.isLatest,
    status: row.status,
    mimeType: row.mimeType,
    rawSizeBytes: row.rawSizeBytes,
    summary: row.summary,
    chunkCount: row.chunkCount,
    errorMessage: row.errorMessage,
    licenseNote: row.licenseNote,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializeSource(row: typeof knowledgeSources.$inferSelect) {
  return {
    ...row,
    lastCheckedAt: row.lastCheckedAt ? row.lastCheckedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializeSession(row: typeof researchSessions.$inferSelect) {
  return {
    id: row.id,
    scope: row.scope as 'business' | 'admin',
    businessId: row.businessId,
    userId: row.userId,
    query: row.query,
    domain: row.domain,
    jurisdiction: row.jurisdiction,
    modelUsed: row.modelUsed,
    searchProvider: row.searchProvider,
    usedLiveSearch: row.usedLiveSearch,
    cacheHit: row.cacheHit,
    citationsCount: row.citationsCount,
    sources: safeParseCitations(row.sourcesJson),
    confidenceLevel: row.confidenceLevel,
    latencyMs: row.latencyMs,
    estimatedTokens: row.estimatedTokens,
    status: row.status,
    errorMessage: row.errorMessage,
    researchDate: row.researchDate,
    createdAt: row.createdAt.toISOString(),
  };
}

// Per-user short burst limiter for research queries
const researchBurstHits = new Map<string, number[]>();
function isBurstLimited(uid: string, maxPerMin = 12): boolean {
  const now = Date.now();
  const recent = (researchBurstHits.get(uid) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= maxPerMin) {
    researchBurstHits.set(uid, recent);
    return true;
  }
  recent.push(now);
  researchBurstHits.set(uid, recent);
  return false;
}

async function resolveWorkspaceContext(req: AuthRequest, res: Response) {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return null;
  }
  const businessId = parsePositiveId(req.params.businessId);
  if (!businessId) {
    res.status(400).json({ error: 'Invalid business workspace ID.' });
    return null;
  }
  const { user } = await getOrCreateUser(
    req.user.uid,
    req.user.email ?? '',
    Boolean(req.user.email_verified),
    req.user.name ?? '',
    req.user.picture ?? '',
  );
  if (user.accountStatus === 'suspended') {
    res.status(403).json({ error: 'Your account is currently suspended.' });
    return null;
  }
  const business = await getOwnedBusiness(businessId, user.id);
  if (!business) {
    res.status(404).json({ error: 'Workspace not found or access denied.' });
    return null;
  }
  return { user, business };
}

// ---------------------------------------------------------------------------
// Workspace-Scoped Research, Calculator & Knowledge Base Routes
// Mounted at: /api/businesses/:businessId/research
// ---------------------------------------------------------------------------

businessResearchRouter.use(requireAuth);

const researchQuerySchema = z.object({
  query: z.string().trim().min(3, 'Please enter a specific research question.').max(2000),
  language: z.enum(['en-US', 'hi-IN']).optional().default('en-US'),
  jurisdiction: z.string().trim().max(80).optional(),
  forceLiveSearch: z.boolean().optional(),
  includeUrls: z.array(z.string().trim().max(500)).max(5).optional(),
});

businessResearchRouter.post('/query', async (req: AuthRequest, res: Response) => {
  const parsed = researchQuerySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid research request.' });
    return;
  }
  try {
    const ctx = await resolveWorkspaceContext(req, res);
    if (!ctx) return;
    if (isBurstLimited(ctx.user.uid, 10)) {
      res.status(429).json({ error: 'Too many research requests sent quickly. Please pause briefly.' });
      return;
    }

    const config = await getResearchConfig();
    if (!config.enabled) {
      res.status(503).json({ error: 'The Global Expert Research Engine is temporarily disabled by the administrator.' });
      return;
    }

    // Enforce per-user daily research quota
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const [dailyRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(researchSessions)
      .where(
        and(
          eq(researchSessions.userId, ctx.user.id),
          gt(researchSessions.createdAt, startOfDay),
        ),
      );
    const dailyUsed = dailyRow?.count ?? 0;
    if (dailyUsed >= config.maxDailyResearchPerUser) {
      res.status(429).json({
        error: `Daily research limit reached (${dailyUsed}/${config.maxDailyResearchPerUser}). Please try again tomorrow.`,
      });
      return;
    }

    const result = await runExpertResearchQuery({
      scope: 'business',
      businessId: ctx.business.id,
      userId: ctx.user.id,
      query: parsed.data.query,
      language: parsed.data.language,
      jurisdictionOverride: parsed.data.jurisdiction || ctx.business.country,
      forceLiveSearch: parsed.data.forceLiveSearch,
      includeUrls: parsed.data.includeUrls,
    });

    res.json({
      answer: result.answer,
      citations: result.citations,
      meta: result.meta,
      dailyQuota: { used: dailyUsed + 1, limit: config.maxDailyResearchPerUser },
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Research query failed.';
    if (msg === 'GEMINI_NOT_CONFIGURED') {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }
    const rateLimited = isRateLimitError(msg);
    const statusCode = rateLimited ? 429 : 502;
    console.error('Workspace research query error:', error);
    await recordPlatformError({
      route: '/api/businesses/:businessId/research/query',
      method: 'POST',
      statusCode,
      message: msg,
    });
    res.status(statusCode).json({
      error: rateLimited
        ? 'The AI research service is temporarily rate-limited or out of quota. Please wait a moment and try again.'
        : 'Research query could not be completed right now. Please try again.',
    });
  }
});

const calculateSchema = z.object({
  analysisType: z.enum([
    'financial_ratios',
    'dcf_valuation',
    'capital_budgeting',
    'break_even',
    'bond_valuation',
    'credit_risk_zscore',
  ]),
  inputs: z.record(z.string(), z.unknown()),
});

businessResearchRouter.post('/calculate', async (req: AuthRequest, res: Response) => {
  const parsed = calculateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid financial calculation parameters.' });
    return;
  }
  try {
    const ctx = await resolveWorkspaceContext(req, res);
    if (!ctx) return;
    const payload = {
      currency: ctx.business.currency,
      ...parsed.data.inputs,
    };
    const calculation = runFinancialAnalysis(parsed.data.analysisType, payload);
    res.json({ calculation });
  } catch (error) {
    console.error('Financial calculation error:', error);
    res.status(400).json({ error: error instanceof Error ? error.message : 'Calculation failed.' });
  }
});

businessResearchRouter.get('/sources', async (req: AuthRequest, res: Response) => {
  try {
    const ctx = await resolveWorkspaceContext(req, res);
    if (!ctx) return;
    await ensureResearchSeeded();
    const rows = await db
      .select()
      .from(knowledgeSources)
      .where(eq(knowledgeSources.enabled, true))
      .orderBy(asc(knowledgeSources.authorityTier), asc(knowledgeSources.name));
    res.json({ sources: rows.map(serializeSource) });
  } catch {
    res.status(500).json({ error: 'Unable to load approved research sources.' });
  }
});

businessResearchRouter.get('/history', async (req: AuthRequest, res: Response) => {
  try {
    const ctx = await resolveWorkspaceContext(req, res);
    if (!ctx) return;
    const rows = await db
      .select()
      .from(researchSessions)
      .where(eq(researchSessions.businessId, ctx.business.id))
      .orderBy(desc(researchSessions.createdAt))
      .limit(30);
    res.json({ sessions: rows.map(serializeSession) });
  } catch {
    res.status(500).json({ error: 'Unable to load research history.' });
  }
});

businessResearchRouter.get('/documents', async (req: AuthRequest, res: Response) => {
  try {
    const ctx = await resolveWorkspaceContext(req, res);
    if (!ctx) return;
    const rows = await db
      .select()
      .from(knowledgeDocuments)
      .where(
        or(
          eq(knowledgeDocuments.scope, 'global'),
          eq(knowledgeDocuments.businessId, ctx.business.id),
        ),
      )
      .orderBy(desc(knowledgeDocuments.isLatest), desc(knowledgeDocuments.updatedAt))
      .limit(100);
    res.json({ documents: rows.map(serializeDocument) });
  } catch {
    res.status(500).json({ error: 'Unable to load knowledge base documents.' });
  }
});

const uploadDocumentSchema = z.object({
  title: z.string().trim().min(2, 'Document title is required.').max(200),
  domain: DOMAIN_ENUM.optional().default('general'),
  jurisdiction: z.string().trim().max(80).optional().default('Global'),
  sourceName: z.string().trim().max(140).optional().default('Workspace Reference'),
  sourceUrl: z.string().trim().max(500).optional().default(''),
  publicationDate: z.string().trim().max(32).optional().default(''),
  effectiveDate: z.string().trim().max(32).optional().default(''),
  licenseNote: z.string().trim().max(240).optional().default(''),
  mimeType: z
    .enum(['text/plain', 'text/markdown', 'text/csv', 'text/html', 'application/pdf'])
    .optional()
    .default('text/plain'),
  textContent: z.string().max(400_000).optional(),
  base64Content: z.string().max(4_000_000).optional(),
  parentDocumentId: z.number().int().positive().nullable().optional(),
});

businessResearchRouter.post('/documents', async (req: AuthRequest, res: Response) => {
  const parsed = uploadDocumentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid document upload.' });
    return;
  }
  if (!parsed.data.textContent?.trim() && !parsed.data.base64Content?.trim()) {
    res.status(400).json({ error: 'Please paste document text or select a file to upload.' });
    return;
  }
  if (parsed.data.sourceUrl && !isSafePublicHttpUrl(parsed.data.sourceUrl)) {
    res.status(400).json({ error: 'Source URL must be a valid public http(s) address.' });
    return;
  }
  try {
    const ctx = await resolveWorkspaceContext(req, res);
    if (!ctx) return;

    // Ensure parentDocumentId, if supplied, belongs to this business workspace
    let parentId: number | null = null;
    if (parsed.data.parentDocumentId) {
      const [parent] = await db
        .select({ id: knowledgeDocuments.id, scope: knowledgeDocuments.scope, businessId: knowledgeDocuments.businessId })
        .from(knowledgeDocuments)
        .where(eq(knowledgeDocuments.id, parsed.data.parentDocumentId))
        .limit(1);
      if (parent && parent.scope === 'business' && parent.businessId === ctx.business.id) {
        parentId = parent.id;
      }
    }

    const doc = await ingestKnowledgeDocument({
      scope: 'business',
      businessId: ctx.business.id,
      uploadedByUserId: ctx.user.id,
      title: parsed.data.title,
      domain: parsed.data.domain,
      jurisdiction: parsed.data.jurisdiction || ctx.business.country || 'Global',
      sourceName: parsed.data.sourceName,
      sourceUrl: parsed.data.sourceUrl || undefined,
      publicationDate: parsed.data.publicationDate || undefined,
      effectiveDate: parsed.data.effectiveDate || undefined,
      licenseNote: parsed.data.licenseNote || undefined,
      mimeType: parsed.data.mimeType,
      textContent: parsed.data.textContent,
      base64Content: parsed.data.base64Content,
      parentDocumentId: parentId,
    });

    res.status(201).json({ document: serializeDocument(doc) });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unable to index document.';
    res.status(msg === 'GEMINI_NOT_CONFIGURED' ? 503 : 400).json({
      error: msg === 'GEMINI_NOT_CONFIGURED' ? 'Server AI key is required for PDF extraction.' : msg,
    });
  }
});

businessResearchRouter.delete('/documents/:docId', async (req: AuthRequest, res: Response) => {
  const docId = parsePositiveId(req.params.docId);
  if (!docId) {
    res.status(400).json({ error: 'Invalid document ID.' });
    return;
  }
  try {
    const ctx = await resolveWorkspaceContext(req, res);
    if (!ctx) return;
    const [deleted] = await db
      .delete(knowledgeDocuments)
      .where(
        and(
          eq(knowledgeDocuments.id, docId),
          eq(knowledgeDocuments.scope, 'business'),
          eq(knowledgeDocuments.businessId, ctx.business.id),
        ),
      )
      .returning({ id: knowledgeDocuments.id });
    if (!deleted) {
      res.status(404).json({ error: 'Workspace document not found or cannot be deleted.' });
      return;
    }
    res.json({ deleted: true });
  } catch {
    res.status(500).json({ error: 'Unable to delete document.' });
  }
});

// ---------------------------------------------------------------------------
// Super Admin Global Research Engine Control Panel Routes
// Mounted at: /api/admin/research (strictly requireAdmin)
// ---------------------------------------------------------------------------

adminResearchRouter.use(requireAdmin);

adminResearchRouter.get('/overview', async (_req: AuthRequest, res: Response) => {
  try {
    await ensureResearchSeeded();
    const now = new Date();
    const [config, sessions, sources, docs, chunkCountRow, cacheCountRow, updateCountRow, lastCheckRow] =
      await Promise.all([
        getResearchConfig(),
        db.select().from(researchSessions).orderBy(desc(researchSessions.createdAt)).limit(500),
        db.select().from(knowledgeSources),
        db
          .select({
            id: knowledgeDocuments.id,
            scope: knowledgeDocuments.scope,
          })
          .from(knowledgeDocuments),
        db.select({ count: sql<number>`count(*)::int` }).from(knowledgeChunks),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(researchCache)
          .where(gt(researchCache.expiresAt, now)),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(knowledgeUpdateLogs)
          .where(eq(knowledgeUpdateLogs.status, 'update_detected')),
        db
          .select({ createdAt: knowledgeUpdateLogs.createdAt })
          .from(knowledgeUpdateLogs)
          .orderBy(desc(knowledgeUpdateLogs.createdAt))
          .limit(1),
      ]);

    const totalQueries = sessions.length;
    const successful = sessions.filter((s) => s.status === 'ok');
    const failed = sessions.filter((s) => s.status === 'failed');
    const cacheHits = sessions.filter((s) => s.cacheHit).length;
    const citedCount = successful.filter((s) => s.citationsCount > 0).length;
    const avgLatencyMs =
      successful.length > 0
        ? Math.round(successful.reduce((sum, s) => sum + s.latencyMs, 0) / successful.length)
        : 0;
    const estimatedTokensTotal = sessions.reduce((sum, s) => sum + s.estimatedTokens, 0);
    // Conservative blended estimate per 1M tokens (~$0.25/M for lightweight research models)
    const estimatedCostUsd = Math.round((estimatedTokensTotal / 1_000_000) * 0.25 * 10000) / 10000;

    const domainCounts = new Map<string, number>();
    for (const s of sessions) {
      domainCounts.set(s.domain, (domainCounts.get(s.domain) ?? 0) + 1);
    }

    res.json({
      config,
      providers: getResearchProviderStatus(),
      metrics: {
        totalQueries,
        successfulQueries: successful.length,
        failedQueries: failed.length,
        cacheHits,
        cacheHitRatePct: totalQueries > 0 ? Math.round((cacheHits / totalQueries) * 1000) / 10 : 0,
        citationCoveragePct:
          successful.length > 0 ? Math.round((citedCount / successful.length) * 1000) / 10 : 0,
        avgLatencyMs,
        estimatedTokensTotal,
        estimatedCostUsd,
        approvedSourcesCount: sources.length,
        enabledSourcesCount: sources.filter((s) => s.enabled).length,
        documentsCount: docs.length,
        globalDocumentsCount: docs.filter((d) => d.scope === 'global').length,
        businessDocumentsCount: docs.filter((d) => d.scope === 'business').length,
        chunksCount: chunkCountRow[0]?.count ?? 0,
        activeCacheEntries: cacheCountRow[0]?.count ?? 0,
        updatesDetectedCount: updateCountRow[0]?.count ?? 0,
        lastUpdateCheckAt: lastCheckRow[0]?.createdAt ? lastCheckRow[0].createdAt.toISOString() : null,
      },
      domainBreakdown: Array.from(domainCounts.entries())
        .map(([domain, count]) => ({ domain, count }))
        .sort((a, b) => b.count - a.count),
      recentErrors: failed.slice(0, 12).map((f) => ({
        id: f.id,
        query: f.query,
        errorMessage: f.errorMessage,
        createdAt: f.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('Admin research overview error:', error);
    res.status(500).json({ error: 'Unable to load Research Engine overview.' });
  }
});

const configUpdateSchema = z.object({
  enabled: z.boolean().optional(),
  liveSearchEnabled: z.boolean().optional(),
  geminiGroundingEnabled: z.boolean().optional(),
  knowledgeBaseEnabled: z.boolean().optional(),
  preferredModel: z.enum(['gemini-helium', 'gemini-3.5-flash-lite']).optional(),
  fastModel: z.enum(['gemini-3.5-flash-lite', 'gemini-helium']).optional(),
  defaultThinkingLevel: z.enum(['minimal', 'low', 'medium', 'high']).optional(),
  autoFreshnessDetection: z.boolean().optional(),
  cacheTtlMinutes: z.number().int().min(0).max(1440).optional(),
  maxDailyResearchPerUser: z.number().int().min(1).max(500).optional(),
  maxCitationsPerAnswer: z.number().int().min(1).max(15).optional(),
  updateScheduleHours: z.number().int().min(1).max(168).optional(),
  domainInstructions: z.record(DOMAIN_ENUM, z.string().max(600)).optional(),
});

adminResearchRouter.put('/config', async (req: AuthRequest, res: Response) => {
  const parsed = configUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid configuration update.' });
    return;
  }
  try {
    const admin = req.adminDbUser!;
    const updated = await saveResearchConfig(parsed.data, admin.email);
    await logAuditEvent({
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorType: 'admin',
      action: 'research.config_updated',
      targetType: 'research_config',
      targetId: 'global',
      details: parsed.data as Record<string, unknown>,
    });
    res.json({ config: updated });
  } catch {
    res.status(500).json({ error: 'Unable to save research configuration.' });
  }
});

adminResearchRouter.get('/sources', async (_req: AuthRequest, res: Response) => {
  try {
    await ensureResearchSeeded();
    const rows = await db
      .select()
      .from(knowledgeSources)
      .orderBy(asc(knowledgeSources.authorityTier), asc(knowledgeSources.jurisdiction), asc(knowledgeSources.name));
    res.json({ sources: rows.map(serializeSource) });
  } catch {
    res.status(500).json({ error: 'Unable to load approved knowledge sources.' });
  }
});

const sourceCreateSchema = z.object({
  name: z.string().trim().min(2).max(160),
  baseUrl: z.string().trim().url().max(400),
  jurisdiction: z.string().trim().min(2).max(80),
  category: z.enum(['accounting', 'tax', 'corporate_law', 'securities', 'central_bank', 'filings', 'economics', 'other']).default('other'),
  authorityTier: z.enum(['1_official_regulator', '2_standard_setter', '3_multilateral', '4_verified_reference']).default('4_verified_reference'),
  description: z.string().trim().max(400).optional().default(''),
  enabled: z.boolean().optional().default(true),
  checkFrequencyHours: z.number().int().min(1).max(720).optional().default(24),
});

adminResearchRouter.post('/sources', async (req: AuthRequest, res: Response) => {
  const parsed = sourceCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid source details.' });
    return;
  }
  if (!isSafePublicHttpUrl(parsed.data.baseUrl)) {
    res.status(400).json({ error: 'Source URL must be a valid public http(s) address.' });
    return;
  }
  const domain = extractDomainFromUrl(parsed.data.baseUrl);
  if (!domain) {
    res.status(400).json({ error: 'Could not determine domain from source URL.' });
    return;
  }
  try {
    const [created] = await db
      .insert(knowledgeSources)
      .values({
        name: parsed.data.name,
        domain,
        baseUrl: parsed.data.baseUrl,
        jurisdiction: parsed.data.jurisdiction,
        category: parsed.data.category,
        authorityTier: parsed.data.authorityTier,
        description: parsed.data.description,
        enabled: parsed.data.enabled,
        checkFrequencyHours: parsed.data.checkFrequencyHours,
      })
      .returning();

    const admin = req.adminDbUser!;
    await logAuditEvent({
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorType: 'admin',
      action: 'research.source_added',
      targetType: 'knowledge_source',
      targetId: String(created.id),
      details: { name: created.name, domain: created.domain, jurisdiction: created.jurisdiction },
    });
    res.status(201).json({ source: serializeSource(created) });
  } catch (error) {
    const msg =
      error instanceof Error && error.message.toLowerCase().includes('unique')
        ? 'A source with that domain already exists in the registry.'
        : 'Unable to add approved source.';
    res.status(400).json({ error: msg });
  }
});

adminResearchRouter.patch('/sources/:id', async (req: AuthRequest, res: Response) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid source ID.' });
    return;
  }
  const parsed = z
    .object({
      enabled: z.boolean().optional(),
      checkFrequencyHours: z.number().int().min(1).max(720).optional(),
      description: z.string().trim().max(400).optional(),
      jurisdiction: z.string().trim().min(2).max(80).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid source update.' });
    return;
  }
  try {
    const [updated] = await db
      .update(knowledgeSources)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(knowledgeSources.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Source not found.' });
      return;
    }
    const admin = req.adminDbUser!;
    await logAuditEvent({
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorType: 'admin',
      action: 'research.source_updated',
      targetType: 'knowledge_source',
      targetId: String(id),
      details: parsed.data,
    });
    res.json({ source: serializeSource(updated) });
  } catch {
    res.status(500).json({ error: 'Unable to update source.' });
  }
});

adminResearchRouter.delete('/sources/:id', async (req: AuthRequest, res: Response) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid source ID.' });
    return;
  }
  try {
    const [deleted] = await db
      .delete(knowledgeSources)
      .where(eq(knowledgeSources.id, id))
      .returning({ id: knowledgeSources.id, name: knowledgeSources.name });
    if (!deleted) {
      res.status(404).json({ error: 'Source not found.' });
      return;
    }
    const admin = req.adminDbUser!;
    await logAuditEvent({
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorType: 'admin',
      action: 'research.source_deleted',
      targetType: 'knowledge_source',
      targetId: String(id),
      details: { name: deleted.name },
    });
    res.json({ deleted: true });
  } catch {
    res.status(500).json({ error: 'Unable to delete source.' });
  }
});

adminResearchRouter.get('/updates', async (_req: AuthRequest, res: Response) => {
  try {
    const logs = await db
      .select()
      .from(knowledgeUpdateLogs)
      .orderBy(desc(knowledgeUpdateLogs.createdAt))
      .limit(60);
    res.json({
      logs: logs.map((l) => ({
        ...l,
        createdAt: l.createdAt.toISOString(),
      })),
    });
  } catch {
    res.status(500).json({ error: 'Unable to load update logs.' });
  }
});

adminResearchRouter.post('/updates/run', async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      sourceIds: z.array(z.number().int().positive()).max(8).optional(),
      maxSources: z.number().int().min(1).max(8).optional().default(4),
    })
    .safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid update sweep parameters.' });
    return;
  }
  try {
    const admin = req.adminDbUser!;
    const results = await runKnowledgeUpdateSweep({
      sourceIds: parsed.data.sourceIds,
      maxSources: parsed.data.maxSources,
    });
    await logAuditEvent({
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorType: 'admin',
      action: 'research.update_sweep_run',
      targetType: 'knowledge_sources',
      details: {
        checkedCount: results.length,
        updatesDetected: results.filter((r) => r.status === 'update_detected').length,
      },
    });
    res.json({ results });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Update check failed.';
    const rateLimited = isRateLimitError(msg);
    res.status(msg === 'GEMINI_NOT_CONFIGURED' ? 503 : rateLimited ? 429 : 502).json({
      error:
        msg === 'GEMINI_NOT_CONFIGURED'
          ? 'GEMINI_API_KEY is required to run live update checks.'
          : rateLimited
            ? 'The AI research service is temporarily rate-limited or out of quota. Please try again shortly.'
            : msg,
    });
  }
});

adminResearchRouter.get('/documents', async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(knowledgeDocuments)
      .orderBy(desc(knowledgeDocuments.isLatest), desc(knowledgeDocuments.updatedAt))
      .limit(150);
    res.json({ documents: rows.map(serializeDocument) });
  } catch {
    res.status(500).json({ error: 'Unable to load knowledge base documents.' });
  }
});

adminResearchRouter.post('/documents', async (req: AuthRequest, res: Response) => {
  const parsed = uploadDocumentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid document upload.' });
    return;
  }
  if (!parsed.data.textContent?.trim() && !parsed.data.base64Content?.trim()) {
    res.status(400).json({ error: 'Please paste document text or select a file to upload.' });
    return;
  }
  if (parsed.data.sourceUrl && !isSafePublicHttpUrl(parsed.data.sourceUrl)) {
    res.status(400).json({ error: 'Source URL must be a valid public http(s) address.' });
    return;
  }
  try {
    const admin = req.adminDbUser!;
    const doc = await ingestKnowledgeDocument({
      scope: 'global',
      businessId: null,
      uploadedByUserId: admin.id,
      title: parsed.data.title,
      domain: parsed.data.domain,
      jurisdiction: parsed.data.jurisdiction || 'Global',
      sourceName: parsed.data.sourceName || 'Official Global Reference',
      sourceUrl: parsed.data.sourceUrl || undefined,
      publicationDate: parsed.data.publicationDate || undefined,
      effectiveDate: parsed.data.effectiveDate || undefined,
      licenseNote: parsed.data.licenseNote || undefined,
      mimeType: parsed.data.mimeType,
      textContent: parsed.data.textContent,
      base64Content: parsed.data.base64Content,
      parentDocumentId: parsed.data.parentDocumentId ?? null,
    });

    await logAuditEvent({
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorType: 'admin',
      action: 'research.document_indexed',
      targetType: 'knowledge_document',
      targetId: String(doc.id),
      details: { title: doc.title, domain: doc.domain, versionNumber: doc.versionNumber, chunkCount: doc.chunkCount },
    });
    res.status(201).json({ document: serializeDocument(doc) });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unable to index document.';
    res.status(msg === 'GEMINI_NOT_CONFIGURED' ? 503 : 400).json({
      error: msg === 'GEMINI_NOT_CONFIGURED' ? 'Server AI key is required for PDF extraction.' : msg,
    });
  }
});

adminResearchRouter.delete('/documents/:id', async (req: AuthRequest, res: Response) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid document ID.' });
    return;
  }
  try {
    const [deleted] = await db
      .delete(knowledgeDocuments)
      .where(eq(knowledgeDocuments.id, id))
      .returning({ id: knowledgeDocuments.id, title: knowledgeDocuments.title });
    if (!deleted) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    const admin = req.adminDbUser!;
    await logAuditEvent({
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorType: 'admin',
      action: 'research.document_deleted',
      targetType: 'knowledge_document',
      targetId: String(id),
      details: { title: deleted.title },
    });
    res.json({ deleted: true });
  } catch {
    res.status(500).json({ error: 'Unable to delete document.' });
  }
});

adminResearchRouter.get('/history', async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(researchSessions)
      .orderBy(desc(researchSessions.createdAt))
      .limit(80);
    res.json({ sessions: rows.map(serializeSession) });
  } catch {
    res.status(500).json({ error: 'Unable to load research history.' });
  }
});

adminResearchRouter.post('/cache/clear', async (req: AuthRequest, res: Response) => {
  try {
    const deleted = await db.delete(researchCache).returning({ id: researchCache.id });
    const admin = req.adminDbUser!;
    await logAuditEvent({
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorType: 'admin',
      action: 'research.cache_cleared',
      targetType: 'research_cache',
      details: { clearedEntries: deleted.length },
    });
    res.json({ clearedEntries: deleted.length });
  } catch {
    res.status(500).json({ error: 'Unable to clear research cache.' });
  }
});
