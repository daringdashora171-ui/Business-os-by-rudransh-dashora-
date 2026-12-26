import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import {
  aiMessages,
  businesses,
  campaigns,
  customers,
  investmentPlans,
  savingsGoals,
  tasks,
  tickets,
  transactions,
  users,
} from './src/db/schema.ts';
import {
  clearSampleBusinessData,
  deleteUserAccount,
  ensurePricingPlansSeeded,
  getBusinessAiHistory,
  getBusinessOverview,
  getCampaignRows,
  getCustomerRows,
  getMonthlyAiUsageCount,
  getOrCreateUser,
  getOwnedBusiness,
  getTaskRows,
  getTicketRows,
  getTransactionRows,
  recordAiUsage,
  seedSampleBusinessData,
  updatePricingPlan,
} from './src/db/queries.ts';
import {
  analyzeBusinessProblem,
  draftSupportReply,
  generateFinanceEstimate,
  generateInvestmentPlan,
  generateMarketingCopy,
  isGeminiConfigured,
  parseVoiceTransaction,
  runBusinessAssistantChat,
  streamBusinessOscarChat,
  synthesizeSpeechWav,
  transcribeAudioBase64,
} from './src/lib/gemini-server.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { adminRouter, publicCmsRouter, webhookRouter } from './src/routes/admin-routes.ts';
import { adminResearchRouter, businessResearchRouter } from './src/routes/research-routes.ts';
import { runFinancialAnalysis } from './src/lib/financial-engine.ts';
import { ensureResearchSeeded, runExpertResearchQuery, searchKnowledgeBase } from './src/lib/research-engine.ts';
import { logAuditEvent } from './src/db/admin-queries.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '5mb' }));

// Ensure approved official regulatory sources are seeded idempotently
void ensureResearchSeeded().catch((err) => {
  console.error('Research sources seed notice:', err);
});

// Mount enterprise CMS, webhook, Research Engine, and Super Admin routers
app.use('/api', publicCmsRouter);
app.use('/api/webhooks', webhookRouter);
app.use('/api/admin/research', adminResearchRouter);
app.use('/api/admin', adminRouter);
app.use('/api/businesses/:businessId/research', businessResearchRouter);

// Simple in-memory rate limiter for public demo endpoint
const demoHits = new Map<string, number[]>();
function isRateLimited(ip: string, maxPerMin = 12): boolean {
  const now = Date.now();
  const recent = (demoHits.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= maxPerMin) {
    demoHits.set(ip, recent);
    return true;
  }
  recent.push(now);
  demoHits.set(ip, recent);
  return false;
}

function serializePlan(row: {
  id: number;
  slug: string;
  name: string;
  audience: string;
  description: string;
  monthlyPriceCents: number;
  annualPriceCents: number;
  aiMonthlyLimit: number;
  featuresJson: string;
  highlighted: boolean;
  sortOrder: number;
}) {
  let features: string[] = [];
  try {
    const parsed = JSON.parse(row.featuresJson);
    if (Array.isArray(parsed)) features = parsed.map(String);
  } catch {
    features = [];
  }
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    audience: row.audience,
    description: row.description,
    monthlyPriceCents: row.monthlyPriceCents,
    annualPriceCents: row.annualPriceCents,
    aiMonthlyLimit: row.aiMonthlyLimit,
    features,
    highlighted: row.highlighted,
    sortOrder: row.sortOrder,
  };
}

function parsePositiveId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

async function resolveUserAndBusiness(req: AuthRequest, res: Response) {
  const decoded = req.user;
  if (!decoded) {
    res.status(401).json({ error: 'Authentication required.' });
    return null;
  }
  const businessId = parsePositiveId(String(req.params.businessId ?? ''));
  if (!businessId) {
    res.status(400).json({ error: 'Invalid business identifier.' });
    return null;
  }
  const { user } = await getOrCreateUser(
    decoded.uid,
    decoded.email ?? '',
    Boolean(decoded.email_verified),
    decoded.name ?? '',
    decoded.picture ?? '',
    {
      authProvider: decoded.firebase?.sign_in_provider || 'google.com',
    },
  );
  if (user.accountStatus === 'suspended' && user.role !== 'admin') {
    res.status(403).json({
      error: 'Your account has been suspended. Please contact BusinessOS support.',
    });
    return null;
  }
  const business = await getOwnedBusiness(businessId, user.id);
  if (!business) {
    res.status(404).json({ error: 'Business workspace not found.' });
    return null;
  }
  return { user, business };
}

async function checkAiQuota(businessId: number, planTier: string) {
  const plans = await ensurePricingPlansSeeded();
  const plan = plans.find((p) => p.slug === planTier) ?? plans[0];
  const limit = plan?.aiMonthlyLimit ?? 25;
  const monthKey = new Date().toISOString().slice(0, 7);
  const used = await getMonthlyAiUsageCount(businessId, monthKey);
  return { allowed: used < limit, used, limit, monthKey };
}

function formatGeminiError(error: unknown, res: Response) {
  if (error instanceof Error && error.message === 'GEMINI_NOT_CONFIGURED') {
    res.status(503).json({
      error: 'Live AI is not configured on this server. Add a GEMINI_API_KEY in Settings > Secrets to enable live AI responses.',
      apiConfigured: false,
    });
    return;
  }
  console.error('Gemini API error:', error);
  res.status(502).json({
    error: 'The AI service could not complete this request right now. Please try again shortly.',
  });
}

// ---------------------------------------------------------------------------
// Public Endpoints
// ---------------------------------------------------------------------------

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, aiConfigured: isGeminiConfigured(), billingConfigured: Boolean(process.env.STRIPE_SECRET_KEY) });
});

app.get('/api/pricing', async (_req: Request, res: Response) => {
  try {
    const rows = await ensurePricingPlansSeeded();
    res.json({ plans: rows.map(serializePlan) });
  } catch (error) {
    console.error('Failed to load pricing:', error);
    res.status(500).json({ error: 'Unable to load pricing plans right now.' });
  }
});

const demoAnalyzeSchema = z.object({
  problem: z.string().trim().min(10, 'Describe your business challenge in at least 10 characters.').max(1200),
});

app.post('/api/demo/analyze', async (req: Request, res: Response) => {
  const clientIp = req.ip || 'unknown';
  if (isRateLimited(clientIp, 12)) {
    res.status(429).json({ error: 'Too many demo requests. Please wait a minute and try again.' });
    return;
  }
  const parsed = demoAnalyzeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid request.' });
    return;
  }
  if (!isGeminiConfigured()) {
    res.status(503).json({
      error: 'Live AI is currently unavailable because GEMINI_API_KEY is not configured. Use "Load Sample Output" to preview the structured format.',
      apiConfigured: false,
    });
    return;
  }
  try {
    const analysis = await analyzeBusinessProblem(parsed.data.problem);
    res.json({ mode: 'live', analysis });
  } catch (error) {
    formatGeminiError(error, res);
  }
});

// ---------------------------------------------------------------------------
// Authenticated User & Workspace Endpoints
// ---------------------------------------------------------------------------

const loginTrackBuckets = new Map<string, number[]>();

function isLoginTrackRateLimited(uid: string): boolean {
  const now = Date.now();
  const hits = (loginTrackBuckets.get(uid) ?? []).filter((t) => now - t < 60_000);
  if (hits.length >= 12) {
    loginTrackBuckets.set(uid, hits);
    return true;
  }
  hits.push(now);
  loginTrackBuckets.set(uid, hits);
  return false;
}

function getSafeClientIp(req: Request): string {
  const forwarded = String(req.headers['x-forwarded-for'] ?? '').split(',')[0]?.trim();
  const raw = forwarded || req.ip || '';
  return raw.replace(/[^0-9a-fA-F.:]/g, '').slice(0, 64);
}

function serializeSafeUser(
  user: {
    id: number;
    uid: string;
    email: string;
    displayName: string;
    photoUrl: string;
    role: string;
    emailVerified: boolean;
    accountStatus: string;
    country: string;
    authProvider: string;
    onboardingCompleted: boolean;
    lastLoginAt: Date | null;
    lastActiveAt: Date | null;
    createdAt: Date;
  },
  activeBusinessId: number | null,
) {
  return {
    id: user.id,
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    photoUrl: user.photoUrl,
    role: user.role,
    emailVerified: user.emailVerified,
    accountStatus: user.accountStatus,
    country: user.country,
    authProvider: user.authProvider,
    onboardingCompleted: user.onboardingCompleted,
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    lastActiveAt: user.lastActiveAt ? user.lastActiveAt.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
    activeBusinessId,
  };
}

app.get('/api/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const decoded = req.user!;
    const { user, businesses: userBusinesses } = await getOrCreateUser(
      decoded.uid,
      decoded.email ?? '',
      Boolean(decoded.email_verified),
      decoded.name ?? '',
      decoded.picture ?? '',
      {
        authProvider: decoded.firebase?.sign_in_provider || 'google.com',
        ipAddress: getSafeClientIp(req),
        userAgent: String(req.headers['user-agent'] ?? '').slice(0, 260),
      },
    );
    if (user.accountStatus === 'suspended' && user.role !== 'admin') {
      res.status(403).json({
        error: 'Your account has been suspended. Please contact BusinessOS support.',
      });
      return;
    }
    const activeBusiness =
      userBusinesses.find((b) => b.id === user.activeBusinessId) ?? userBusinesses[0];
    res.json({
      user: serializeSafeUser(user, activeBusiness?.id ?? null),
      businesses: userBusinesses,
      activeBusiness: activeBusiness ?? null,
      aiConfigured: isGeminiConfigured(),
    });
  } catch (error) {
    console.error('Failed to fetch account:', error);
    res.status(500).json({ error: 'Unable to load your workspace.' });
  }
});

app.post('/api/auth/track-login', requireAuth, async (req: AuthRequest, res: Response) => {
  const decoded = req.user!;
  if (isLoginTrackRateLimited(decoded.uid)) {
    res.status(429).json({ error: 'Too many login tracking requests.' });
    return;
  }
  const parsed = z
    .object({
      country: z.string().trim().max(80).optional(),
      displayName: z.string().trim().max(120).optional(),
    })
    .safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid login tracking payload.' });
    return;
  }
  try {
    const { user, businesses: userBusinesses } = await getOrCreateUser(
      decoded.uid,
      decoded.email ?? '',
      Boolean(decoded.email_verified),
      parsed.data.displayName || decoded.name || '',
      decoded.picture ?? '',
      {
        authProvider: decoded.firebase?.sign_in_provider || 'google.com',
        country: parsed.data.country,
        ipAddress: getSafeClientIp(req),
        userAgent: String(req.headers['user-agent'] ?? '').slice(0, 260),
        recordLoginEvent: true,
      },
    );
    if (user.accountStatus === 'suspended' && user.role !== 'admin') {
      res.status(403).json({
        error: 'Your account has been suspended. Please contact BusinessOS support.',
      });
      return;
    }
    const activeBusiness =
      userBusinesses.find((b) => b.id === user.activeBusinessId) ?? userBusinesses[0];
    res.json({
      ok: true,
      user: serializeSafeUser(user, activeBusiness?.id ?? null),
      businesses: userBusinesses,
      activeBusiness: activeBusiness ?? null,
    });
  } catch (error) {
    console.error('Failed to track login event:', error);
    res.status(500).json({ error: 'Unable to record login event.' });
  }
});

app.patch('/api/me/profile', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      displayName: z.string().trim().min(1).max(120).optional(),
      country: z.string().trim().max(80).optional(),
      onboardingCompleted: z.boolean().optional(),
    })
    .safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile update.' });
    return;
  }
  try {
    const decoded = req.user!;
    const { user, businesses: userBusinesses } = await getOrCreateUser(
      decoded.uid,
      decoded.email ?? '',
      Boolean(decoded.email_verified),
      decoded.name ?? '',
      decoded.picture ?? '',
      { authProvider: decoded.firebase?.sign_in_provider || 'google.com' },
    );
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (parsed.data.displayName !== undefined) updates.displayName = parsed.data.displayName;
    if (parsed.data.country !== undefined) updates.country = parsed.data.country;
    if (parsed.data.onboardingCompleted !== undefined) {
      updates.onboardingCompleted = parsed.data.onboardingCompleted;
    }
    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, user.id))
      .returning();
    const activeBusiness =
      userBusinesses.find((b) => b.id === updated.activeBusinessId) ?? userBusinesses[0];
    res.json({ user: serializeSafeUser(updated, activeBusiness?.id ?? null) });
  } catch (error) {
    console.error('Failed to update user profile:', error);
    res.status(500).json({ error: 'Unable to update your profile.' });
  }
});

app.delete('/api/account', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const deleted = await deleteUserAccount(req.user!.uid);
    if (!deleted) {
      res.status(404).json({ error: 'Account record not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch (error) {
    console.error('Failed to delete account:', error);
    res.status(500).json({ error: 'Unable to delete account right now.' });
  }
});

const createBusinessSchema = z.object({
  name: z.string().trim().min(2).max(80),
  industry: z.string().trim().min(2).max(80).default('General Business'),
  currency: z.enum(['USD', 'EUR', 'GBP', 'INR', 'SGD', 'AUD', 'CAD']).default('USD'),
});

app.post('/api/businesses', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = createBusinessSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid business details.' });
    return;
  }
  try {
    const decoded = req.user!;
    const { user } = await getOrCreateUser(
      decoded.uid,
      decoded.email ?? '',
      Boolean(decoded.email_verified),
      decoded.name ?? '',
      decoded.picture ?? '',
    );
    const [created] = await db
      .insert(businesses)
      .values({
        userId: user.id,
        name: parsed.data.name,
        industry: parsed.data.industry,
        currency: parsed.data.currency,
        planTier: 'starter',
      })
      .returning();
    await db.update(users).set({ activeBusinessId: created.id }).where(eq(users.id, user.id));
    res.status(201).json({ business: created });
  } catch (error) {
    console.error('Failed to create business:', error);
    res.status(500).json({ error: 'Unable to create business workspace.' });
  }
});

const updateBusinessSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  industry: z.string().trim().min(2).max(80).optional(),
  currency: z.enum(['USD', 'EUR', 'GBP', 'INR', 'SGD', 'AUD', 'CAD']).optional(),
  setActive: z.boolean().optional(),
});

app.patch('/api/businesses/:businessId', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = updateBusinessSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid update payload.' });
    return;
  }
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;

    let updated = ctx.business;
    if (parsed.data.name || parsed.data.industry || parsed.data.currency) {
      const [row] = await db
        .update(businesses)
        .set({
          name: parsed.data.name ?? ctx.business.name,
          industry: parsed.data.industry ?? ctx.business.industry,
          currency: parsed.data.currency ?? ctx.business.currency,
        })
        .where(eq(businesses.id, ctx.business.id))
        .returning();
      updated = row;
    }
    if (parsed.data.setActive) {
      await db.update(users).set({ activeBusinessId: ctx.business.id }).where(eq(users.id, ctx.user.id));
    }
    res.json({ business: updated });
  } catch (error) {
    console.error('Failed to update business:', error);
    res.status(500).json({ error: 'Unable to update workspace settings.' });
  }
});

app.post('/api/businesses/:businessId/plan', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = z.object({ planTier: z.enum(['starter', 'growth', 'business']) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please select a valid plan tier.' });
    return;
  }
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const [updated] = await db
      .update(businesses)
      .set({ planTier: parsed.data.planTier })
      .where(eq(businesses.id, ctx.business.id))
      .returning();
    res.json({
      business: updated,
      billingMode: process.env.STRIPE_SECRET_KEY ? 'live' : 'preview',
    });
  } catch (error) {
    console.error('Failed to switch plan:', error);
    res.status(500).json({ error: 'Unable to update workspace plan.' });
  }
});

app.post('/api/businesses/:businessId/seed-demo', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    await seedSampleBusinessData(ctx.business.id);
    const overview = await getBusinessOverview(ctx.business.id);
    res.json({ seeded: true, overview });
  } catch (error) {
    console.error('Failed to seed sample data:', error);
    res.status(500).json({ error: 'Unable to load sample data.' });
  }
});

app.post('/api/businesses/:businessId/clear-demo', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    await clearSampleBusinessData(ctx.business.id);
    const overview = await getBusinessOverview(ctx.business.id);
    res.json({ cleared: true, overview });
  } catch (error) {
    console.error('Failed to clear sample data:', error);
    res.status(500).json({ error: 'Unable to clear sample data.' });
  }
});

app.get('/api/businesses/:businessId/overview', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const [overview, plans] = await Promise.all([
      getBusinessOverview(ctx.business.id),
      ensurePricingPlansSeeded(),
    ]);
    const activePlan = plans.find((p) => p.slug === ctx.business.planTier) ?? plans[0];
    res.json({
      ...overview,
      aiMonthlyLimit: activePlan?.aiMonthlyLimit ?? 25,
    });
  } catch (error) {
    console.error('Failed to load overview:', error);
    res.status(500).json({ error: 'Unable to load dashboard overview.' });
  }
});

// ---------------------------------------------------------------------------
// CRM & Customers
// ---------------------------------------------------------------------------

const customerSchema = z.object({
  name: z.string().trim().min(1).max(120),
  company: z.string().trim().max(120).optional().default(''),
  email: z.string().trim().max(160).optional().default(''),
  phone: z.string().trim().max(60).optional().default(''),
  stage: z.enum(['lead', 'contacted', 'proposal', 'won', 'lost']).default('lead'),
  estimatedValueCents: z.number().int().min(0).max(1_000_000_000).default(0),
  lastInteraction: z.string().trim().max(300).optional().default(''),
  followUpDate: z.string().trim().max(20).optional().default(''),
  notes: z.string().trim().max(1000).optional().default(''),
});

app.get('/api/businesses/:businessId/customers', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const rows = await getCustomerRows(ctx.business.id);
    res.json({ customers: rows });
  } catch (error) {
    console.error('Failed to list customers:', error);
    res.status(500).json({ error: 'Unable to load customers.' });
  }
});

app.post('/api/businesses/:businessId/customers', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = customerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid customer fields.' });
    return;
  }
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const [created] = await db
      .insert(customers)
      .values({ ...parsed.data, businessId: ctx.business.id, isSample: false })
      .returning();
    res.status(201).json({ customer: created });
  } catch (error) {
    console.error('Failed to create customer:', error);
    res.status(500).json({ error: 'Unable to save customer.' });
  }
});

app.patch('/api/businesses/:businessId/customers/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = parsePositiveId(String(req.params.id ?? ''));
  if (!id) {
    res.status(400).json({ error: 'Invalid customer id.' });
    return;
  }
  const parsed = customerSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid customer update.' });
    return;
  }
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const [updated] = await db
      .update(customers)
      .set(parsed.data)
      .where(and(eq(customers.id, id), eq(customers.businessId, ctx.business.id)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }
    res.json({ customer: updated });
  } catch (error) {
    console.error('Failed to update customer:', error);
    res.status(500).json({ error: 'Unable to update customer.' });
  }
});

app.delete('/api/businesses/:businessId/customers/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = parsePositiveId(String(req.params.id ?? ''));
  if (!id) {
    res.status(400).json({ error: 'Invalid customer id.' });
    return;
  }
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const [deleted] = await db
      .delete(customers)
      .where(and(eq(customers.id, id), eq(customers.businessId, ctx.business.id)))
      .returning({ id: customers.id });
    if (!deleted) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch (error) {
    console.error('Failed to delete customer:', error);
    res.status(500).json({ error: 'Unable to delete customer.' });
  }
});

// ---------------------------------------------------------------------------
// Finance & Expenses
// ---------------------------------------------------------------------------

const transactionSchema = z.object({
  type: z.enum(['revenue', 'expense']),
  category: z.string().trim().min(1).max(60),
  description: z.string().trim().min(1).max(200),
  amountCents: z.number().int().positive().max(1_000_000_000),
  occurredAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format.'),
});

app.get('/api/businesses/:businessId/transactions', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const rows = await getTransactionRows(ctx.business.id);
    res.json({ transactions: rows });
  } catch (error) {
    console.error('Failed to list transactions:', error);
    res.status(500).json({ error: 'Unable to load transactions.' });
  }
});

app.post('/api/businesses/:businessId/transactions', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = transactionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid transaction fields.' });
    return;
  }
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const [created] = await db
      .insert(transactions)
      .values({ ...parsed.data, businessId: ctx.business.id, isSample: false })
      .returning();
    res.status(201).json({ transaction: created });
  } catch (error) {
    console.error('Failed to create transaction:', error);
    res.status(500).json({ error: 'Unable to save transaction.' });
  }
});

app.delete('/api/businesses/:businessId/transactions/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = parsePositiveId(String(req.params.id ?? ''));
  if (!id) {
    res.status(400).json({ error: 'Invalid transaction id.' });
    return;
  }
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const [deleted] = await db
      .delete(transactions)
      .where(and(eq(transactions.id, id), eq(transactions.businessId, ctx.business.id)))
      .returning({ id: transactions.id });
    if (!deleted) {
      res.status(404).json({ error: 'Transaction not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch (error) {
    console.error('Failed to delete transaction:', error);
    res.status(500).json({ error: 'Unable to delete transaction.' });
  }
});

// ---------------------------------------------------------------------------
// Tasks & Team
// ---------------------------------------------------------------------------

const taskSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(600).optional().default(''),
  assignee: z.string().trim().max(80).optional().default('Unassigned'),
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
  status: z.enum(['todo', 'in_progress', 'done']).default('todo'),
  dueDate: z.string().trim().max(20).optional().default(''),
  recurrence: z.enum(['none', 'weekly', 'monthly']).default('none'),
});

app.get('/api/businesses/:businessId/tasks', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const rows = await getTaskRows(ctx.business.id);
    res.json({ tasks: rows });
  } catch (error) {
    console.error('Failed to list tasks:', error);
    res.status(500).json({ error: 'Unable to load tasks.' });
  }
});

app.post('/api/businesses/:businessId/tasks', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = taskSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid task fields.' });
    return;
  }
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const [created] = await db
      .insert(tasks)
      .values({ ...parsed.data, businessId: ctx.business.id, isSample: false })
      .returning();
    res.status(201).json({ task: created });
  } catch (error) {
    console.error('Failed to create task:', error);
    res.status(500).json({ error: 'Unable to create task.' });
  }
});

app.patch('/api/businesses/:businessId/tasks/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = parsePositiveId(String(req.params.id ?? ''));
  if (!id) {
    res.status(400).json({ error: 'Invalid task id.' });
    return;
  }
  const parsed = taskSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid task update.' });
    return;
  }
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const [updated] = await db
      .update(tasks)
      .set(parsed.data)
      .where(and(eq(tasks.id, id), eq(tasks.businessId, ctx.business.id)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    res.json({ task: updated });
  } catch (error) {
    console.error('Failed to update task:', error);
    res.status(500).json({ error: 'Unable to update task.' });
  }
});

app.delete('/api/businesses/:businessId/tasks/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = parsePositiveId(String(req.params.id ?? ''));
  if (!id) {
    res.status(400).json({ error: 'Invalid task id.' });
    return;
  }
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const [deleted] = await db
      .delete(tasks)
      .where(and(eq(tasks.id, id), eq(tasks.businessId, ctx.business.id)))
      .returning({ id: tasks.id });
    if (!deleted) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch (error) {
    console.error('Failed to delete task:', error);
    res.status(500).json({ error: 'Unable to delete task.' });
  }
});

// ---------------------------------------------------------------------------
// Customer Support Tickets
// ---------------------------------------------------------------------------

const ticketSchema = z.object({
  customerName: z.string().trim().min(1).max(120),
  customerEmail: z.string().trim().max(160).optional().default(''),
  subject: z.string().trim().min(1).max(160),
  message: z.string().trim().min(1).max(2000),
  aiDraftReply: z.string().trim().max(4000).optional().default(''),
  status: z.enum(['open', 'pending', 'escalated', 'resolved']).default('open'),
  priority: z.enum(['low', 'normal', 'urgent']).default('normal'),
});

app.get('/api/businesses/:businessId/tickets', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const rows = await getTicketRows(ctx.business.id);
    res.json({ tickets: rows });
  } catch (error) {
    console.error('Failed to list tickets:', error);
    res.status(500).json({ error: 'Unable to load support tickets.' });
  }
});

app.post('/api/businesses/:businessId/tickets', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = ticketSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid ticket fields.' });
    return;
  }
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const [created] = await db
      .insert(tickets)
      .values({ ...parsed.data, businessId: ctx.business.id, isSample: false })
      .returning();
    res.status(201).json({ ticket: created });
  } catch (error) {
    console.error('Failed to create ticket:', error);
    res.status(500).json({ error: 'Unable to create ticket.' });
  }
});

app.patch('/api/businesses/:businessId/tickets/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = parsePositiveId(String(req.params.id ?? ''));
  if (!id) {
    res.status(400).json({ error: 'Invalid ticket id.' });
    return;
  }
  const parsed = ticketSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid ticket update.' });
    return;
  }
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const [updated] = await db
      .update(tickets)
      .set(parsed.data)
      .where(and(eq(tickets.id, id), eq(tickets.businessId, ctx.business.id)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    res.json({ ticket: updated });
  } catch (error) {
    console.error('Failed to update ticket:', error);
    res.status(500).json({ error: 'Unable to update ticket.' });
  }
});

app.delete('/api/businesses/:businessId/tickets/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = parsePositiveId(String(req.params.id ?? ''));
  if (!id) {
    res.status(400).json({ error: 'Invalid ticket id.' });
    return;
  }
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const [deleted] = await db
      .delete(tickets)
      .where(and(eq(tickets.id, id), eq(tickets.businessId, ctx.business.id)))
      .returning({ id: tickets.id });
    if (!deleted) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch (error) {
    console.error('Failed to delete ticket:', error);
    res.status(500).json({ error: 'Unable to delete ticket.' });
  }
});

// ---------------------------------------------------------------------------
// Marketing Campaigns
// ---------------------------------------------------------------------------

const campaignSchema = z.object({
  channel: z.enum(['social', 'email', 'ad', 'promo']),
  title: z.string().trim().min(1).max(120),
  goal: z.string().trim().max(300).optional().default(''),
  content: z.string().trim().min(1).max(4000),
  status: z.enum(['draft', 'scheduled', 'published']).default('draft'),
});

app.get('/api/businesses/:businessId/campaigns', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const rows = await getCampaignRows(ctx.business.id);
    res.json({ campaigns: rows });
  } catch (error) {
    console.error('Failed to list campaigns:', error);
    res.status(500).json({ error: 'Unable to load campaigns.' });
  }
});

app.post('/api/businesses/:businessId/campaigns', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = campaignSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid campaign fields.' });
    return;
  }
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const [created] = await db
      .insert(campaigns)
      .values({ ...parsed.data, businessId: ctx.business.id, isSample: false })
      .returning();
    res.status(201).json({ campaign: created });
  } catch (error) {
    console.error('Failed to save campaign:', error);
    res.status(500).json({ error: 'Unable to save campaign.' });
  }
});

app.patch('/api/businesses/:businessId/campaigns/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = parsePositiveId(String(req.params.id ?? ''));
  if (!id) {
    res.status(400).json({ error: 'Invalid campaign id.' });
    return;
  }
  const parsed = campaignSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid campaign update.' });
    return;
  }
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const [updated] = await db
      .update(campaigns)
      .set(parsed.data)
      .where(and(eq(campaigns.id, id), eq(campaigns.businessId, ctx.business.id)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    res.json({ campaign: updated });
  } catch (error) {
    console.error('Failed to update campaign:', error);
    res.status(500).json({ error: 'Unable to update campaign.' });
  }
});

app.delete('/api/businesses/:businessId/campaigns/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = parsePositiveId(String(req.params.id ?? ''));
  if (!id) {
    res.status(400).json({ error: 'Invalid campaign id.' });
    return;
  }
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const [deleted] = await db
      .delete(campaigns)
      .where(and(eq(campaigns.id, id), eq(campaigns.businessId, ctx.business.id)))
      .returning({ id: campaigns.id });
    if (!deleted) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch (error) {
    console.error('Failed to delete campaign:', error);
    res.status(500).json({ error: 'Unable to delete campaign.' });
  }
});

// ---------------------------------------------------------------------------
// Authenticated AI Endpoints (Gemini API, quota-tracked)
// ---------------------------------------------------------------------------

app.get('/api/businesses/:businessId/ai/messages', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const [messages, quota] = await Promise.all([
      getBusinessAiHistory(ctx.business.id),
      checkAiQuota(ctx.business.id, ctx.business.planTier),
    ]);
    res.json({ messages, quota: { used: quota.used, limit: quota.limit } });
  } catch (error) {
    console.error('Failed to load AI history:', error);
    res.status(500).json({ error: 'Unable to load assistant history.' });
  }
});

app.delete('/api/businesses/:businessId/ai/messages', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    await db.delete(aiMessages).where(eq(aiMessages.businessId, ctx.business.id));
    res.json({ cleared: true });
  } catch (error) {
    console.error('Failed to clear AI history:', error);
    res.status(500).json({ error: 'Unable to clear conversation.' });
  }
});

app.post('/api/businesses/:businessId/ai/chat', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      prompt: z.string().trim().min(2).max(2000),
      language: z.enum(['en-US', 'hi-IN']).optional().default('en-US'),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a message for the assistant.' });
    return;
  }
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const quota = await checkAiQuota(ctx.business.id, ctx.business.planTier);
    if (!quota.allowed) {
      res.status(429).json({
        error: `Monthly AI limit reached (${quota.used}/${quota.limit}). Upgrade your workspace plan in Settings to increase capacity.`,
      });
      return;
    }

    const [overview, history] = await Promise.all([
      getBusinessOverview(ctx.business.id),
      getBusinessAiHistory(ctx.business.id),
    ]);

    const contextSummary = [
      `Business Name: ${ctx.business.name}`,
      `Industry: ${ctx.business.industry}`,
      `Currency: ${ctx.business.currency}`,
      `Data includes sample rows: ${overview.hasSampleData ? 'Yes (clearly marked as sample)' : 'No (live records only)'}`,
      `Total Revenue: ${(overview.metrics.totalRevenueCents / 100).toFixed(2)}`,
      `Total Expenses: ${(overview.metrics.totalExpenseCents / 100).toFixed(2)}`,
      `Net Profit: ${(overview.metrics.netProfitCents / 100).toFixed(2)} (${overview.metrics.profitMargin}% margin)`,
      `CRM Contacts: ${overview.metrics.customerCount} (${overview.metrics.wonCount} won, ${overview.metrics.conversionRate}% conversion)`,
      `Pipeline Value: ${(overview.metrics.pipelineValueCents / 100).toFixed(2)}`,
      `Pending Tasks: ${overview.metrics.pendingTasks}, Completed Tasks: ${overview.metrics.completedTasks}`,
      `Open Support Tickets: ${overview.metrics.openTickets} (${overview.metrics.escalatedTickets} escalated)`,
      `Top Expense Categories: ${overview.expenseBreakdown.map((e) => `${e.category}: ${e.amount.toFixed(2)}`).join(', ') || 'None logged'}`,
    ].join('\n');

    const replyText = await runBusinessAssistantChat({
      businessContext: contextSummary,
      history: history.map((m) => ({ role: m.role, content: m.content })),
      prompt: parsed.data.prompt,
      language: parsed.data.language,
    });

    const [userMsg] = await db
      .insert(aiMessages)
      .values({
        businessId: ctx.business.id,
        userId: ctx.user.id,
        role: 'user',
        content: parsed.data.prompt,
      })
      .returning();

    const [assistantMsg] = await db
      .insert(aiMessages)
      .values({
        businessId: ctx.business.id,
        userId: ctx.user.id,
        role: 'assistant',
        content: replyText,
      })
      .returning();

    await recordAiUsage(ctx.business.id, ctx.user.id, 'assistant', quota.monthKey);

    res.json({
      userMessage: userMsg,
      assistantMessage: assistantMsg,
      quota: { used: quota.used + 1, limit: quota.limit },
    });
  } catch (error) {
    formatGeminiError(error, res);
  }
});

// Rate limiter for workspace OSCAR streaming
const bizOscarHits = new Map<string, number[]>();
function isBizOscarRateLimited(uid: string, maxPerMin = 25): boolean {
  const now = Date.now();
  const recent = (bizOscarHits.get(uid) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= maxPerMin) {
    bizOscarHits.set(uid, recent);
    return true;
  }
  recent.push(now);
  bizOscarHits.set(uid, recent);
  return false;
}

app.post('/api/businesses/:businessId/ai/chat/stream', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      prompt: z.string().trim().min(1, 'Please enter a message for OSCAR.').max(2000),
      language: z.enum(['en-US', 'hi-IN']).optional().default('en-US'),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Please enter a message for OSCAR.' });
    return;
  }

  let ctx: Awaited<ReturnType<typeof resolveUserAndBusiness>> = null;
  try {
    ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    if (isBizOscarRateLimited(ctx.user.uid)) {
      res.status(429).json({ error: 'Too many messages sent quickly. Please wait a moment and try again.' });
      return;
    }
    const quota = await checkAiQuota(ctx.business.id, ctx.business.planTier);
    if (!quota.allowed) {
      res.status(429).json({
        error: `Monthly AI limit reached (${quota.used}/${quota.limit}). Upgrade your workspace plan in Settings to increase capacity.`,
      });
      return;
    }

    const [overview, history] = await Promise.all([
      getBusinessOverview(ctx.business.id),
      getBusinessAiHistory(ctx.business.id),
    ]);

    // Switch response into SSE stream
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const abortController = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) abortController.abort();
    });

    const emit = (payload: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    const [userMsg] = await db
      .insert(aiMessages)
      .values({
        businessId: ctx.business.id,
        userId: ctx.user.id,
        role: 'user',
        content: parsed.data.prompt,
      })
      .returning();

    emit({ type: 'user_saved', userMessage: userMsg });

    const contextSummary = [
      `Business Name: ${ctx.business.name}`,
      `Industry: ${ctx.business.industry}`,
      `Country: ${ctx.business.country}`,
      `Currency: ${ctx.business.currency}`,
      `Data includes sample rows: ${overview.hasSampleData ? 'Yes (marked as sample)' : 'No (live records only)'}`,
      `Total Revenue: ${(overview.metrics.totalRevenueCents / 100).toFixed(2)} ${ctx.business.currency}`,
      `Total Expenses: ${(overview.metrics.totalExpenseCents / 100).toFixed(2)} ${ctx.business.currency}`,
      `Net Profit: ${(overview.metrics.netProfitCents / 100).toFixed(2)} ${ctx.business.currency} (${overview.metrics.profitMargin}% margin)`,
      `CRM Contacts: ${overview.metrics.customerCount} (${overview.metrics.wonCount} won, ${overview.metrics.conversionRate}% conversion)`,
      `Pipeline Value: ${(overview.metrics.pipelineValueCents / 100).toFixed(2)} ${ctx.business.currency}`,
      `Pending Tasks: ${overview.metrics.pendingTasks}, Completed Tasks: ${overview.metrics.completedTasks}`,
      `Open Support Tickets: ${overview.metrics.openTickets} (${overview.metrics.escalatedTickets} escalated)`,
      `Top Expense Categories: ${overview.expenseBreakdown.map((e) => `${e.category}: ${e.amount.toFixed(2)}`).join(', ') || 'None logged'}`,
      `Monthly Series: ${overview.monthlySeries.map((m) => `${m.month}: rev ${m.revenue.toFixed(0)} / exp ${m.expenses.toFixed(0)}`).join('; ') || 'None yet'}`,
    ].join('\n');

    const bizId = ctx.business.id;
    const bizUserId = ctx.user.id;
    const bizCountry = ctx.business.country;
    const currency = ctx.business.currency;
    const bizLang = parsed.data.language;

    const result = await streamBusinessOscarChat({
      businessContext: contextSummary,
      history: history.map((m) => ({ role: m.role, content: m.content })),
      prompt: parsed.data.prompt,
      language: parsed.data.language,
      todayDate: new Date().toISOString().slice(0, 10),
      signal: abortController.signal,
      onStatus: (label) => emit({ type: 'status', label }),
      onTool: (tool) => emit({ type: 'tool', tool }),
      onNavigate: (section) => emit({ type: 'navigate', section }),
      onDelta: (chunk) => emit({ type: 'delta', text: chunk }),
      executeTool: async (name, args) => {
        if (name === 'get_business_overview') {
          const ov = await getBusinessOverview(bizId);
          return {
            output: { metrics: ov.metrics, monthlySeries: ov.monthlySeries, expenseBreakdown: ov.expenseBreakdown },
            summary: 'Checked live workspace KPIs',
          };
        }
        if (name === 'list_recent_transactions') {
          const rows = await getTransactionRows(bizId);
          const filter = typeof args.type === 'string' && args.type !== 'all' ? args.type : null;
          const matched = filter ? rows.filter((r) => r.type === filter) : rows;
          return {
            output: {
              currency,
              count: matched.length,
              recent: matched.slice(0, 15).map((r) => ({
                date: r.occurredAt,
                type: r.type,
                category: r.category,
                description: r.description,
                amount: (r.amountCents / 100).toFixed(2),
              })),
            },
            summary: `Reviewed ${Math.min(15, matched.length)} recent transactions`,
          };
        }
        if (name === 'list_customers') {
          const rows = await getCustomerRows(bizId);
          const stage = typeof args.stage === 'string' && args.stage !== 'all' ? args.stage : null;
          const matched = stage ? rows.filter((c) => c.stage === stage) : rows;
          return {
            output: {
              count: matched.length,
              customers: matched.slice(0, 15).map((c) => ({
                name: c.name,
                company: c.company,
                stage: c.stage,
                estimatedValue: (c.estimatedValueCents / 100).toFixed(2),
                followUpDate: c.followUpDate,
                lastInteraction: c.lastInteraction,
              })),
            },
            summary: `Checked ${matched.length} CRM contacts`,
          };
        }
        if (name === 'list_tasks') {
          const rows = await getTaskRows(bizId);
          return {
            output: {
              count: rows.length,
              tasks: rows.slice(0, 15).map((t) => ({
                title: t.title,
                status: t.status,
                priority: t.priority,
                dueDate: t.dueDate,
                assignee: t.assignee,
              })),
            },
            summary: `Checked ${rows.length} workspace tasks`,
          };
        }
        if (name === 'list_savings_goals') {
          const rows = await db
            .select()
            .from(savingsGoals)
            .where(eq(savingsGoals.businessId, bizId))
            .orderBy(desc(savingsGoals.createdAt));
          return {
            output: {
              currency,
              count: rows.length,
              goals: rows.slice(0, 10).map((g) => ({
                name: g.name,
                category: g.category,
                saved: (g.currentAmountCents / 100).toFixed(2),
                target: (g.targetAmountCents / 100).toFixed(2),
                monthly: (g.monthlyContributionCents / 100).toFixed(2),
              })),
            },
            summary: `Checked ${rows.length} savings & investment goals`,
          };
        }
        if (name === 'create_task') {
          const title = String(args.title ?? '').trim().slice(0, 140);
          if (!title) return { output: { error: 'Task title required' }, summary: 'Skipped empty task' };
          const priority = args.priority === 'high' || args.priority === 'low' ? args.priority : 'medium';
          const dueDate = typeof args.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.dueDate) ? args.dueDate : '';
          const [created] = await db
            .insert(tasks)
            .values({
              businessId: bizId,
              title,
              priority,
              status: 'todo',
              dueDate,
              assignee: 'Owner',
              description: 'Created by OSCAR from conversation.',
              isSample: false,
            })
            .returning();
          return {
            output: { created: true, id: created.id, title: created.title, priority: created.priority, dueDate: created.dueDate },
            summary: `Created task: ${created.title}`,
          };
        }
        if (name === 'navigate_workspace') {
          const allowed = ['overview', 'assistant', 'crm', 'marketing', 'finance', 'investments', 'analytics', 'tasks', 'support', 'settings'];
          const sec = String(args.section ?? '');
          if (allowed.includes(sec)) {
            return { output: { navigatedTo: sec }, summary: `Opened ${sec}`, navigateTo: sec };
          }
          return { output: { error: 'Invalid section' }, summary: 'Unknown section' };
        }
        if (name === 'research_expert_knowledge') {
          const researchQuery = String(args.query ?? parsed.data.prompt).trim();
          const resData = await runExpertResearchQuery({
            scope: 'business',
            businessId: bizId,
            userId: bizUserId,
            query: researchQuery,
            language: bizLang,
            jurisdictionOverride: typeof args.jurisdiction === 'string' ? args.jurisdiction : bizCountry,
            forceLiveSearch: typeof args.forceLiveSearch === 'boolean' ? args.forceLiveSearch : undefined,
          });
          return {
            output: {
              answer: resData.answer,
              meta: resData.meta,
              citationsCount: resData.citations.length,
              topSources: resData.citations.slice(0, 5).map((c) => ({
                title: c.title,
                domain: c.domain,
                url: c.url,
                authorityTier: c.authorityTier,
              })),
            },
            summary: `Verified via ${resData.citations.length} source${resData.citations.length === 1 ? '' : 's'} (${resData.meta.jurisdiction})`,
            citations: resData.citations,
            researchMeta: resData.meta,
          };
        }
        if (name === 'run_financial_analysis') {
          const analysisType = String(args.analysisType ?? 'financial_ratios');
          const inputs = args.inputs && typeof args.inputs === 'object' ? (args.inputs as Record<string, unknown>) : {};
          const calc = runFinancialAnalysis(analysisType, { currency, ...inputs });
          return {
            output: { calculation: calc },
            summary: `Calculated ${analysisType.replace(/_/g, ' ')}`,
          };
        }
        if (name === 'search_knowledge_base') {
          const hits = await searchKnowledgeBase({
            query: String(args.query ?? parsed.data.prompt),
            businessId: bizId,
            domain: typeof args.domain === 'string' ? args.domain : undefined,
            jurisdiction: bizCountry || undefined,
            limit: 5,
          });
          const kbCitations = hits.slice(0, 3).map((h) => ({
            title: `${h.title} (v${h.versionNumber})`,
            url: h.sourceUrl || '',
            domain: h.sourceName,
            sourceType: 'knowledge_base' as const,
            authorityTier: 'internal_knowledge_base',
            jurisdictionMatch: true,
            publicationDate: h.publicationDate || undefined,
            effectiveDate: h.effectiveDate || undefined,
            sectionLabel: h.sectionLabel,
            retrievedAt: new Date().toISOString().slice(0, 10),
            snippet: h.content.slice(0, 180),
          }));
          return {
            output: {
              count: hits.length,
              hits: hits.map((h) => ({ title: h.title, section: h.sectionLabel, jurisdiction: h.jurisdiction, excerpt: h.content.slice(0, 500) })),
            },
            summary: `Matched ${hits.length} KB excerpts`,
            citations: kbCitations,
          };
        }
        return { output: { error: 'Tool not allowed' }, summary: 'Skipped unknown tool' };
      },
    });

    if (result.reply) {
      const [assistantMsg] = await db
        .insert(aiMessages)
        .values({
          businessId: ctx.business.id,
          userId: ctx.user.id,
          role: 'assistant',
          content: result.reply,
          citationsJson: JSON.stringify(result.citations ?? []),
          researchMetaJson: JSON.stringify(result.researchMeta ?? {}),
        })
        .returning();

      await recordAiUsage(ctx.business.id, ctx.user.id, 'assistant', quota.monthKey);

      emit({
        type: 'done',
        assistantMessage: {
          ...assistantMsg,
          citations: result.citations ?? [],
          researchMeta: result.researchMeta ?? null,
        },
        toolActions: result.toolActions,
        navigateTo: result.navigateTo,
        quota: { used: quota.used + 1, limit: quota.limit },
      });
    } else {
      emit({ type: 'done', aborted: true });
    }
    if (!res.writableEnded) res.end();
  } catch (error) {
    if (!res.headersSent) {
      formatGeminiError(error, res);
      return;
    }
    const msg =
      error instanceof Error && error.message === 'GEMINI_NOT_CONFIGURED'
        ? 'AI service key is not configured on the server.'
        : error instanceof Error && error.message
          ? 'OSCAR could not finish this reply right now. Please tap Retry.'
          : 'OSCAR encountered a temporary error.';
    console.error('OSCAR stream error:', error);
    res.write(`data: ${JSON.stringify({ type: 'error', error: msg })}\n\n`);
    res.end();
  }
});

app.post('/api/businesses/:businessId/ai/marketing', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      channel: z.enum(['social', 'email', 'ad', 'promo']),
      goal: z.string().trim().min(4).max(300),
      offerDetails: z.string().trim().max(800).optional().default(''),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid marketing brief.' });
    return;
  }
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const quota = await checkAiQuota(ctx.business.id, ctx.business.planTier);
    if (!quota.allowed) {
      res.status(429).json({
        error: `Monthly AI limit reached (${quota.used}/${quota.limit}). Upgrade your workspace plan in Settings.`,
      });
      return;
    }
    const generated = await generateMarketingCopy({
      businessName: ctx.business.name,
      industry: ctx.business.industry,
      ...parsed.data,
    });
    const [saved] = await db
      .insert(campaigns)
      .values({
        businessId: ctx.business.id,
        channel: parsed.data.channel,
        title: generated.title,
        goal: parsed.data.goal,
        content: generated.content,
        status: 'draft',
        isSample: false,
      })
      .returning();
    await recordAiUsage(ctx.business.id, ctx.user.id, 'marketing', quota.monthKey);
    res.json({ campaign: saved, quota: { used: quota.used + 1, limit: quota.limit } });
  } catch (error) {
    formatGeminiError(error, res);
  }
});

app.post('/api/businesses/:businessId/ai/support-draft', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      ticketId: z.number().int().positive(),
      tone: z.enum(['Warm & concise', 'Formal & precise', 'Direct & action-oriented']).default('Warm & concise'),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid ticket request.' });
    return;
  }
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const quota = await checkAiQuota(ctx.business.id, ctx.business.planTier);
    if (!quota.allowed) {
      res.status(429).json({
        error: `Monthly AI limit reached (${quota.used}/${quota.limit}). Upgrade your workspace plan in Settings.`,
      });
      return;
    }
    const [ticket] = await db
      .select()
      .from(tickets)
      .where(and(eq(tickets.id, parsed.data.ticketId), eq(tickets.businessId, ctx.business.id)))
      .limit(1);
    if (!ticket) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    const draft = await draftSupportReply({
      businessName: ctx.business.name,
      customerName: ticket.customerName,
      subject: ticket.subject,
      message: ticket.message,
      tone: parsed.data.tone,
    });
    const [updated] = await db
      .update(tickets)
      .set({ aiDraftReply: draft })
      .where(eq(tickets.id, ticket.id))
      .returning();
    await recordAiUsage(ctx.business.id, ctx.user.id, 'support', quota.monthKey);
    res.json({ ticket: updated, quota: { used: quota.used + 1, limit: quota.limit } });
  } catch (error) {
    formatGeminiError(error, res);
  }
});

app.post('/api/businesses/:businessId/ai/finance-insight', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const quota = await checkAiQuota(ctx.business.id, ctx.business.planTier);
    if (!quota.allowed) {
      res.status(429).json({
        error: `Monthly AI limit reached (${quota.used}/${quota.limit}). Upgrade your workspace plan in Settings.`,
      });
      return;
    }
    const overview = await getBusinessOverview(ctx.business.id);
    if (overview.metrics.totalRevenueCents === 0 && overview.metrics.totalExpenseCents === 0) {
      res.status(400).json({ error: 'Add at least one revenue or expense entry before generating an estimate.' });
      return;
    }
    const summaryText = [
      `Total Revenue: ${(overview.metrics.totalRevenueCents / 100).toFixed(2)}`,
      `Total Expenses: ${(overview.metrics.totalExpenseCents / 100).toFixed(2)}`,
      `Net Profit: ${(overview.metrics.netProfitCents / 100).toFixed(2)} (${overview.metrics.profitMargin}% margin)`,
      `Monthly Breakdown: ${overview.monthlySeries.map((m) => `${m.month}: rev ${m.revenue.toFixed(0)} / exp ${m.expenses.toFixed(0)}`).join('; ')}`,
      `Expense Categories: ${overview.expenseBreakdown.map((c) => `${c.category}: ${c.amount.toFixed(0)}`).join(', ')}`,
      `Includes Sample Records: ${overview.hasSampleData ? 'Yes' : 'No'}`,
    ].join('\n');

    const insight = await generateFinanceEstimate({
      businessName: ctx.business.name,
      currency: ctx.business.currency,
      summaryText,
    });
    await recordAiUsage(ctx.business.id, ctx.user.id, 'finance', quota.monthKey);
    res.json({
      insight,
      label: 'AI-generated estimate — not guaranteed financial or accounting advice.',
      quota: { used: quota.used + 1, limit: quota.limit },
    });
  } catch (error) {
    formatGeminiError(error, res);
  }
});

// ---------------------------------------------------------------------------
// Savings Goals & Investment Plans
// ---------------------------------------------------------------------------

const SAVINGS_GOAL_CATEGORIES = [
  'emergency',
  'tax',
  'fixed_deposit',
  'sip_mutual_fund',
  'bonds',
  'equipment',
  'expansion',
  'other',
] as const;

app.get('/api/businesses/:businessId/savings-goals', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const rows = await db
      .select()
      .from(savingsGoals)
      .where(eq(savingsGoals.businessId, ctx.business.id))
      .orderBy(desc(savingsGoals.createdAt));
    res.json({ goals: rows });
  } catch (error) {
    console.error('Failed to load savings goals:', error);
    res.status(500).json({ error: 'Unable to load savings goals.' });
  }
});

app.post('/api/businesses/:businessId/savings-goals', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      name: z.string().trim().min(2, 'Enter a goal name.').max(120),
      category: z.enum(SAVINGS_GOAL_CATEGORIES).default('emergency'),
      targetAmountCents: z.number().int().positive('Target amount must be greater than 0.').max(1_000_000_000),
      currentAmountCents: z.number().int().min(0).max(1_000_000_000).optional().default(0),
      monthlyContributionCents: z.number().int().min(0).max(1_000_000_000).optional().default(0),
      expectedReturnBps: z.number().int().min(0).max(3000).optional().default(600),
      targetDate: z.string().trim().max(20).optional().default(''),
      notes: z.string().trim().max(500).optional().default(''),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid savings goal.' });
    return;
  }
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const [created] = await db
      .insert(savingsGoals)
      .values({
        businessId: ctx.business.id,
        ...parsed.data,
      })
      .returning();
    res.status(201).json({ goal: created });
  } catch (error) {
    console.error('Failed to create savings goal:', error);
    res.status(500).json({ error: 'Unable to save goal.' });
  }
});

app.patch('/api/businesses/:businessId/savings-goals/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid goal ID.' });
    return;
  }
  const parsed = z
    .object({
      name: z.string().trim().min(2).max(120).optional(),
      category: z.enum(SAVINGS_GOAL_CATEGORIES).optional(),
      targetAmountCents: z.number().int().positive().max(1_000_000_000).optional(),
      currentAmountCents: z.number().int().min(0).max(1_000_000_000).optional(),
      addAmountCents: z.number().int().positive().max(1_000_000_000).optional(),
      monthlyContributionCents: z.number().int().min(0).max(1_000_000_000).optional(),
      expectedReturnBps: z.number().int().min(0).max(3000).optional(),
      targetDate: z.string().trim().max(20).optional(),
      notes: z.string().trim().max(500).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid update payload.' });
    return;
  }
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const [existing] = await db
      .select()
      .from(savingsGoals)
      .where(and(eq(savingsGoals.id, id), eq(savingsGoals.businessId, ctx.business.id)))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Savings goal not found.' });
      return;
    }
    const { addAmountCents, ...rest } = parsed.data;
    const nextCurrent =
      typeof rest.currentAmountCents === 'number'
        ? rest.currentAmountCents
        : typeof addAmountCents === 'number'
          ? Math.min(1_000_000_000, existing.currentAmountCents + addAmountCents)
          : existing.currentAmountCents;

    const [updated] = await db
      .update(savingsGoals)
      .set({
        ...rest,
        currentAmountCents: nextCurrent,
      })
      .where(and(eq(savingsGoals.id, id), eq(savingsGoals.businessId, ctx.business.id)))
      .returning();
    res.json({ goal: updated });
  } catch (error) {
    console.error('Failed to update savings goal:', error);
    res.status(500).json({ error: 'Unable to update savings goal.' });
  }
});

app.delete('/api/businesses/:businessId/savings-goals/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid goal ID.' });
    return;
  }
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const [deleted] = await db
      .delete(savingsGoals)
      .where(and(eq(savingsGoals.id, id), eq(savingsGoals.businessId, ctx.business.id)))
      .returning({ id: savingsGoals.id });
    if (!deleted) {
      res.status(404).json({ error: 'Savings goal not found.' });
      return;
    }
    res.json({ ok: true, id: deleted.id });
  } catch (error) {
    console.error('Failed to delete savings goal:', error);
    res.status(500).json({ error: 'Unable to delete savings goal.' });
  }
});

app.get('/api/businesses/:businessId/investment-plans', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const rows = await db
      .select()
      .from(investmentPlans)
      .where(eq(investmentPlans.businessId, ctx.business.id))
      .orderBy(desc(investmentPlans.createdAt));
    const plansList = rows
      .map((r) => {
        try {
          return {
            id: r.id,
            businessId: r.businessId,
            monthlyAmountCents: r.monthlyAmountCents,
            riskProfile: r.riskProfile,
            horizonMonths: r.horizonMonths,
            goalSummary: r.goalSummary,
            language: r.language,
            plan: JSON.parse(r.planJson),
            createdAt: r.createdAt,
          };
        } catch {
          return null;
        }
      })
      .filter(Boolean);
    res.json({ plans: plansList });
  } catch (error) {
    console.error('Failed to list investment plans:', error);
    res.status(500).json({ error: 'Unable to load saved investment plans.' });
  }
});

app.post('/api/businesses/:businessId/ai/investment-plan', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      monthlyAmountCents: z.number().int().positive('Enter a monthly amount greater than 0.').max(1_000_000_000),
      riskProfile: z.enum(['conservative', 'balanced', 'growth']).default('balanced'),
      horizonMonths: z.number().int().min(3).max(360).default(36),
      goalSummary: z.string().trim().max(500).optional().default(''),
      language: z.enum(['en-US', 'hi-IN']).optional().default('en-US'),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid investment plan inputs.' });
    return;
  }
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const quota = await checkAiQuota(ctx.business.id, ctx.business.planTier);
    if (!quota.allowed) {
      res.status(429).json({
        error: `Monthly AI limit reached (${quota.used}/${quota.limit}). Upgrade your workspace plan in Settings.`,
      });
      return;
    }

    const overview = await getBusinessOverview(ctx.business.id);
    const financeSnapshot =
      overview.metrics.totalRevenueCents === 0 && overview.metrics.totalExpenseCents === 0
        ? 'No ledger transactions recorded yet.'
        : [
            `Total Revenue: ${(overview.metrics.totalRevenueCents / 100).toFixed(2)} ${ctx.business.currency}`,
            `Total Expenses: ${(overview.metrics.totalExpenseCents / 100).toFixed(2)} ${ctx.business.currency}`,
            `Net Profit: ${(overview.metrics.netProfitCents / 100).toFixed(2)} ${ctx.business.currency} (${overview.metrics.profitMargin}% margin)`,
          ].join('; ');

    const generated = await generateInvestmentPlan({
      businessName: ctx.business.name,
      industry: ctx.business.industry,
      country: ctx.business.country,
      currency: ctx.business.currency,
      monthlyAmount: Math.round((parsed.data.monthlyAmountCents / 100) * 100) / 100,
      riskProfile: parsed.data.riskProfile,
      horizonMonths: parsed.data.horizonMonths,
      goalSummary: parsed.data.goalSummary,
      language: parsed.data.language,
      financeSnapshot,
    });

    const [saved] = await db
      .insert(investmentPlans)
      .values({
        businessId: ctx.business.id,
        monthlyAmountCents: parsed.data.monthlyAmountCents,
        riskProfile: parsed.data.riskProfile,
        horizonMonths: parsed.data.horizonMonths,
        goalSummary: parsed.data.goalSummary,
        language: parsed.data.language,
        planJson: JSON.stringify(generated),
      })
      .returning();

    await recordAiUsage(ctx.business.id, ctx.user.id, 'investments', quota.monthKey);

    res.json({
      plan: {
        id: saved.id,
        businessId: saved.businessId,
        monthlyAmountCents: saved.monthlyAmountCents,
        riskProfile: saved.riskProfile,
        horizonMonths: saved.horizonMonths,
        goalSummary: saved.goalSummary,
        language: saved.language,
        plan: generated,
        createdAt: saved.createdAt,
      },
      quota: { used: quota.used + 1, limit: quota.limit },
    });
  } catch (error) {
    formatGeminiError(error, res);
  }
});

app.delete('/api/businesses/:businessId/investment-plans/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid plan ID.' });
    return;
  }
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const [deleted] = await db
      .delete(investmentPlans)
      .where(and(eq(investmentPlans.id, id), eq(investmentPlans.businessId, ctx.business.id)))
      .returning({ id: investmentPlans.id });
    if (!deleted) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }
    res.json({ ok: true, id: deleted.id });
  } catch (error) {
    console.error('Failed to delete investment plan:', error);
    res.status(500).json({ error: 'Unable to delete investment plan.' });
  }
});

const VOICE_TX_CATEGORIES = ['Retainers', 'Projects', 'Sales', 'Payroll', 'Software', 'Marketing', 'Operations', 'Inventory', 'Other'];

app.post('/api/voice/transcribe', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      audioBase64: z.string().min(20, 'Recorded audio was empty.').max(6_000_000, 'Audio clip is too long.'),
      mimeType: z.string().trim().min(5).max(80).default('audio/webm'),
      language: z.enum(['en-US', 'hi-IN']).optional().default('en-US'),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid audio payload.' });
    return;
  }
  try {
    const allowedMime = parsed.data.mimeType.split(';')[0].trim().toLowerCase();
    const safeMime = ['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/mpeg', 'audio/mp3', 'audio/x-m4a'].includes(allowedMime)
      ? allowedMime
      : 'audio/webm';
    const transcript = await transcribeAudioBase64({
      audioBase64: parsed.data.audioBase64,
      mimeType: safeMime,
      language: parsed.data.language,
    });
    if (!transcript) {
      res.status(422).json({
        error:
          parsed.data.language === 'hi-IN'
            ? 'कोई स्पष्ट आवाज़ सुनाई नहीं दी। कृपया फिर से बोलें।'
            : 'No clear speech was detected. Please try speaking closer to your microphone.',
      });
      return;
    }
    res.json({ transcript });
  } catch (error) {
    formatGeminiError(error, res);
  }
});

// Bounded in-memory TTS cache + per-user rate limit (allows fast multi-chunk responses)
const ttsCache = new Map<string, { audioBase64: string; mimeType: string; voice: string; expiresAt: number }>();
const TTS_CACHE_MAX = 80;
const TTS_CACHE_TTL_MS = 10 * 60 * 1000;
const ttsRateBuckets = new Map<string, number[]>();

function isTtsRateLimited(uid: string): boolean {
  const now = Date.now();
  const windowMs = 60_000;
  const maxPerMin = 60; // generous so long chunked replies never throttle
  const hits = (ttsRateBuckets.get(uid) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= maxPerMin) {
    ttsRateBuckets.set(uid, hits);
    return true;
  }
  hits.push(now);
  ttsRateBuckets.set(uid, hits);
  return false;
}

app.post('/api/voice/tts', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      text: z.string().trim().min(1, 'Text is required for speech synthesis.').max(1600, 'Speech chunk too long.'),
      language: z.enum(['en-US', 'hi-IN']).optional().default('en-US'),
      voice: z.enum(['Charon', 'Puck', 'Kore', 'Fenrir', 'Zephyr']).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid TTS payload.' });
    return;
  }

  const uid = req.user?.uid ?? req.ip ?? 'anon';
  if (isTtsRateLimited(uid)) {
    res.status(429).json({ error: 'Voice synthesis rate limit reached. Switching to local voice temporarily.' });
    return;
  }

  if (!isGeminiConfigured()) {
    res.status(503).json({ error: 'Neural TTS is not configured on this server.', fallbackAllowed: true });
    return;
  }

  const resolvedVoice = parsed.data.voice ?? 'Charon';
  const cacheKey = `${parsed.data.language}|${resolvedVoice}|${parsed.data.text}`;
  const now = Date.now();
  const cached = ttsCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    // Refresh recency
    ttsCache.delete(cacheKey);
    ttsCache.set(cacheKey, cached);
    res.json({
      audioBase64: cached.audioBase64,
      mimeType: cached.mimeType,
      voice: cached.voice,
      cached: true,
    });
    return;
  }

  try {
    const startMs = Date.now();
    const audio = await synthesizeSpeechWav({
      text: parsed.data.text,
      language: parsed.data.language,
      voice: resolvedVoice,
    });
    if (ttsCache.size >= TTS_CACHE_MAX) {
      const oldestKey = ttsCache.keys().next().value;
      if (oldestKey) ttsCache.delete(oldestKey);
    }
    ttsCache.set(cacheKey, {
      audioBase64: audio.audioBase64,
      mimeType: audio.mimeType,
      voice: audio.voice,
      expiresAt: now + TTS_CACHE_TTL_MS,
    });
    res.json({
      audioBase64: audio.audioBase64,
      mimeType: audio.mimeType,
      voice: audio.voice,
      latencyMs: Date.now() - startMs,
      cached: false,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('[OSCAR TTS] Synthesis error:', message);
    const isQuota = /429|RESOURCE_EXHAUSTED|quota/i.test(message);
    res.status(isQuota ? 429 : 502).json({
      error: isQuota
        ? 'Voice synthesis quota reached. Using device voice.'
        : 'Voice synthesis temporarily unavailable.',
      fallbackAllowed: true,
    });
  }
});

app.post('/api/businesses/:businessId/ai/parse-voice-transaction', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      transcript: z.string().trim().min(3, 'Please speak or type a transaction description.').max(600),
      language: z.enum(['en-US', 'hi-IN']).optional().default('en-US'),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid voice transcript.' });
    return;
  }
  try {
    const ctx = await resolveUserAndBusiness(req, res);
    if (!ctx) return;
    const quota = await checkAiQuota(ctx.business.id, ctx.business.planTier);
    if (!quota.allowed) {
      res.status(429).json({
        error: `Monthly AI limit reached (${quota.used}/${quota.limit}). Upgrade your workspace plan in Settings.`,
      });
      return;
    }
    const todayDate = new Date().toISOString().slice(0, 10);
    const transaction = await parseVoiceTransaction({
      transcript: parsed.data.transcript,
      currency: ctx.business.currency,
      language: parsed.data.language,
      todayDate,
      allowedCategories: VOICE_TX_CATEGORIES,
    });
    await recordAiUsage(ctx.business.id, ctx.user.id, 'voice_transaction', quota.monthKey);
    res.json({
      transaction,
      quota: { used: quota.used + 1, limit: quota.limit },
    });
  } catch (error) {
    formatGeminiError(error, res);
  }
});

// ---------------------------------------------------------------------------
// Admin Pricing Configuration (role === 'admin')
// ---------------------------------------------------------------------------

const updatePricingSchema = z.object({
  name: z.string().trim().min(1).max(40),
  audience: z.string().trim().min(1).max(100),
  description: z.string().trim().min(1).max(240),
  monthlyPriceCents: z.number().int().min(0).max(10_000_000),
  annualPriceCents: z.number().int().min(0).max(10_000_000),
  aiMonthlyLimit: z.number().int().min(1).max(1_000_000),
  features: z.array(z.string().trim().min(1).max(120)).min(1).max(12),
  highlighted: z.boolean(),
});

app.put('/api/admin/pricing/:slug', requireAuth, async (req: AuthRequest, res: Response) => {
  const slug = String(req.params.slug ?? '');
  if (!['starter', 'growth', 'business'].includes(slug)) {
    res.status(400).json({ error: 'Invalid pricing tier slug.' });
    return;
  }
  const parsed = updatePricingSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid pricing configuration.' });
    return;
  }
  try {
    const decoded = req.user!;
    const { user } = await getOrCreateUser(
      decoded.uid,
      decoded.email ?? '',
      Boolean(decoded.email_verified),
      decoded.name ?? '',
      decoded.picture ?? '',
    );
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'Administrator access required to update pricing tiers.' });
      return;
    }
    const updated = await updatePricingPlan(slug, parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'Pricing plan not found.' });
      return;
    }
    const allPlans = await ensurePricingPlansSeeded();
    await logAuditEvent({
      actorUid: user.uid,
      actorEmail: user.email,
      actorType: 'admin',
      action: 'pricing.updated',
      targetType: 'pricing_plan',
      targetId: slug,
      details: { monthlyPriceCents: parsed.data.monthlyPriceCents, aiMonthlyLimit: parsed.data.aiMonthlyLimit },
    });
    res.json({ plan: serializePlan(updated), plans: allPlans.map(serializePlan) });
  } catch (error) {
    console.error('Failed to update pricing plan:', error);
    res.status(500).json({ error: 'Unable to update pricing plan.' });
  }
});

// Keep ts-unused check clean if needed
void desc;

// ---------------------------------------------------------------------------
// Frontend Hosting (Vite dev middleware in dev, dist/ in prod)
// ---------------------------------------------------------------------------

async function startServer() {
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`BusinessOS server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
