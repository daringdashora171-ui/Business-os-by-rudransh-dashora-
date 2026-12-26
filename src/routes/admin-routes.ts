import crypto from 'crypto';
import express, { type Request, type Response } from 'express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  adminNotifications,
  billingEvents,
  businesses,
  coupons,
  founderInquiries,
  founderInquiryReplies,
  oscarMessages,
  platformErrors,
  users,
} from '../db/schema.ts';
import {
  clearOscarHistory,
  createAdminNotification,
  getAdminBusinessDetail,
  getAdminOverviewMetrics,
  getAdminUserDetail,
  getAdminUsersSummaryAndList,
  getCmsVersions,
  getFounderInquiryDetail,
  getPlatformSettings,
  getPublicCmsPayload,
  listAdminNotifications,
  listAllBusinessesForAdmin,
  listAuditLogs,
  listBillingEvents,
  listCmsSectionsForAdmin,
  listCoupons,
  listFounderInquiriesForAdmin,
  listOscarMessages,
  logAuditEvent,
  publishCmsSection,
  recordPlatformError,
  resolveFounderEmailAddress,
  rollbackCmsVersion,
  saveCmsDraft,
  savePlatformSettings,
} from '../db/admin-queries.ts';
import {
  getEmailIntegrationInfo,
  sendFounderInquiryNotification,
  sendFounderReplyEmail,
  sendSenderConfirmationEmail,
} from '../lib/email-server.ts';
import { getInquiryTypeLabel } from '../lib/founder-constants.ts';
import { runOscarStreamTurn, runOscarTurn } from '../lib/oscar-server.ts';
import { requireAdmin, type AuthRequest } from '../middleware/auth.ts';

export const publicCmsRouter = express.Router();
export const adminRouter = express.Router();
export const webhookRouter = express.Router();

// Rate limiter for OSCAR AI turns
const oscarHits = new Map<string, number[]>();
function isOscarRateLimited(uid: string, maxPerMin = 20): boolean {
  const now = Date.now();
  const recent = (oscarHits.get(uid) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= maxPerMin) {
    oscarHits.set(uid, recent);
    return true;
  }
  recent.push(now);
  oscarHits.set(uid, recent);
  return false;
}

function parseId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

// ---------------------------------------------------------------------------
// Public CMS Endpoint (Published Content Only)
// ---------------------------------------------------------------------------

publicCmsRouter.get('/cms', async (_req: Request, res: Response) => {
  try {
    const payload = await getPublicCmsPayload();
    res.json(payload);
  } catch (error) {
    console.error('Failed to load public CMS:', error);
    await recordPlatformError({
      route: '/api/cms',
      method: 'GET',
      statusCode: 500,
      message: error instanceof Error ? error.message : 'CMS fetch failed',
    });
    res.status(500).json({ error: 'Unable to load website content.' });
  }
});

// ---------------------------------------------------------------------------
// Public Founder Contact Endpoint (Validated, Rate-Limited, Spam-Protected)
// ---------------------------------------------------------------------------

const founderContactIpHits = new Map<string, number[]>();
const founderRecentFingerprints = new Map<string, number>();

function isFounderContactRateLimited(ip: string, maxPer15Min = 5): boolean {
  const now = Date.now();
  const windowMs = 15 * 60_000;
  const recent = (founderContactIpHits.get(ip) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= maxPer15Min) {
    founderContactIpHits.set(ip, recent);
    return true;
  }
  recent.push(now);
  founderContactIpHits.set(ip, recent);
  return false;
}

function isDuplicateBurst(email: string, message: string): boolean {
  const now = Date.now();
  const fp = crypto
    .createHash('sha256')
    .update(`${email.toLowerCase()}::${message.slice(0, 300)}`)
    .digest('hex');
  const prev = founderRecentFingerprints.get(fp);
  if (prev && now - prev < 120_000) {
    return true;
  }
  founderRecentFingerprints.set(fp, now);
  if (founderRecentFingerprints.size > 500) {
    for (const [k, ts] of founderRecentFingerprints.entries()) {
      if (now - ts > 300_000) founderRecentFingerprints.delete(k);
    }
  }
  return false;
}

function countUrls(text: string): number {
  const matches = text.match(/https?:\/\/|www\./gi);
  return matches ? matches.length : 0;
}

const founderContactSchema = z.object({
  fullName: z.string().trim().min(2, 'Please enter your full name.').max(120),
  email: z.string().trim().email('Please enter a valid email address.').max(160),
  companyName: z.string().trim().max(120).optional().default(''),
  country: z.string().trim().min(2, 'Please select your country.').max(80),
  inquiryType: z.enum([
    'general',
    'partnership',
    'enterprise',
    'feedback',
    'technical',
    'investment',
    'media',
    'other',
  ]),
  subject: z.string().trim().min(3, 'Please enter a clear subject.').max(160),
  message: z.string().trim().min(15, 'Please share at least 15 characters in your message.').max(4000),
  // Anti-spam fields
  website: z.string().max(200).optional().default(''),
  formStartedAt: z.number().finite().optional(),
});

publicCmsRouter.post('/founder-contact', async (req: Request, res: Response) => {
  const clientIp = req.ip || 'unknown';
  if (isFounderContactRateLimited(clientIp, 5)) {
    res.status(429).json({
      error: 'Too many inquiries submitted from this connection. Please wait a few minutes before trying again.',
    });
    return;
  }

  const parsed = founderContactSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Please check the form fields and try again.' });
    return;
  }

  const data = parsed.data;

  // Honeypot trap: silently accept bot submissions without persisting
  if (data.website && data.website.trim().length > 0) {
    res.status(201).json({
      ok: true,
      referenceCode: `BOS-${new Date().getFullYear()}-RECEIVED`,
      confirmationEmailStatus: 'not_configured',
    });
    return;
  }

  // Timing check: block automated instant submissions (< 1.5s)
  if (typeof data.formStartedAt === 'number' && Date.now() - data.formStartedAt < 1500) {
    res.status(400).json({ error: 'Please take a moment to review your message before submitting.' });
    return;
  }

  // Link-spam density protection
  if (countUrls(data.message) > 6 || countUrls(data.subject) > 2) {
    res.status(400).json({ error: 'Your message contains too many links. Please keep it concise and try again.' });
    return;
  }

  // Duplicate submission guard
  if (isDuplicateBurst(data.email, data.message)) {
    res.status(429).json({ error: 'This message was already submitted recently. Please check your inbox for confirmation.' });
    return;
  }

  try {
    const year = new Date().getFullYear();
    const token = crypto.randomBytes(3).toString('hex').toUpperCase();
    const referenceCode = `BOS-${year}-${token}`;
    const cleanFullName = data.fullName.replace(/[\r\n\0]+/g, ' ').trim();
    const cleanSubject = data.subject.replace(/[\r\n\0]+/g, ' ').trim();
    const cleanCompany = data.companyName.replace(/[\r\n\0]+/g, ' ').trim();

    const [created] = await db
      .insert(founderInquiries)
      .values({
        referenceCode,
        fullName: cleanFullName,
        email: data.email.toLowerCase(),
        companyName: cleanCompany,
        country: data.country,
        inquiryType: data.inquiryType,
        subject: cleanSubject,
        message: data.message,
        status: 'new',
        isRead: false,
        isImportant: data.inquiryType === 'investment' || data.inquiryType === 'enterprise' || data.inquiryType === 'partnership',
      })
      .returning();

    const settings = await getPlatformSettings();
    const founderEmail = await resolveFounderEmailAddress();
    const founderNotificationsEnabled = settings.founderEmailNotificationsEnabled !== false;

    const [founderEmailResult, confirmationEmailResult] = await Promise.all([
      founderEmail && founderNotificationsEnabled
        ? sendFounderInquiryNotification({
            founderEmail,
            referenceCode,
            fullName: cleanFullName,
            senderEmail: data.email.toLowerCase(),
            companyName: cleanCompany,
            country: data.country,
            inquiryType: data.inquiryType,
            subject: cleanSubject,
            message: data.message,
            submittedAtIso: created.createdAt.toISOString(),
          })
        : Promise.resolve({
            status: 'not_configured' as const,
            provider: 'none' as const,
            detail: 'Founder notification email disabled or address unset.',
          }),
      sendSenderConfirmationEmail({
        senderEmail: data.email.toLowerCase(),
        fullName: cleanFullName,
        referenceCode,
        inquiryType: data.inquiryType,
        subject: cleanSubject,
        replyToEmail: founderEmail || undefined,
      }),
    ]);

    await db
      .update(founderInquiries)
      .set({
        founderEmailStatus: founderEmailResult.status,
        confirmationEmailStatus: confirmationEmailResult.status,
        updatedAt: new Date(),
      })
      .where(eq(founderInquiries.id, created.id));

    await createAdminNotification({
      severity:
        data.inquiryType === 'investment' || data.inquiryType === 'enterprise'
          ? 'warning'
          : 'info',
      category: 'support',
      title: `New Founder Inquiry · ${getInquiryTypeLabel(data.inquiryType)}`,
      message: `${cleanFullName}${cleanCompany ? ` (${cleanCompany})` : ''} from ${data.country}: "${cleanSubject}" [${referenceCode}]`,
      relatedEntityType: 'founder_inquiry',
      relatedEntityId: String(created.id),
    });

    res.status(201).json({
      ok: true,
      referenceCode,
      confirmationEmailStatus: confirmationEmailResult.status,
    });
  } catch (error) {
    console.error('Founder contact submission error:', error);
    await recordPlatformError({
      route: '/api/founder-contact',
      method: 'POST',
      statusCode: 500,
      message: error instanceof Error ? error.message : 'Founder inquiry submission failed',
    });
    res.status(500).json({ error: 'Unable to submit your message right now. Please try again shortly.' });
  }
});

// ---------------------------------------------------------------------------
// Payment Webhooks (signature-verified; never credit revenue unverified)
// ---------------------------------------------------------------------------

webhookRouter.post('/stripe', async (req: Request, res: Response) => {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    res.status(503).json({
      error: 'Stripe webhook secret is not configured. Add STRIPE_WEBHOOK_SECRET in Settings > Secrets.',
    });
    return;
  }
  const sig = req.headers['stripe-signature'];
  if (!sig || typeof sig !== 'string') {
    res.status(400).json({ error: 'Missing Stripe-Signature header.' });
    return;
  }
  try {
    // Minimal timestamp + v1 HMAC verification compatible with Stripe webhook payloads
    const parts = Object.fromEntries(sig.split(',').map((p) => p.split('=')));
    const timestamp = parts.t;
    const v1 = parts.v1;
    if (!timestamp || !v1) {
      res.status(400).json({ error: 'Malformed Stripe signature.' });
      return;
    }
    const payload = `${timestamp}.${JSON.stringify(req.body ?? {})}`;
    const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
    if (
      expected.length !== v1.length ||
      !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(v1))
    ) {
      res.status(400).json({ error: 'Invalid webhook signature.' });
      return;
    }

    const eventType = String(req.body?.type ?? '');
    const obj = req.body?.data?.object ?? {};
    if (eventType === 'invoice.payment_succeeded' || eventType === 'invoice.payment_failed') {
      const succeeded = eventType === 'invoice.payment_succeeded';
      await db.insert(billingEvents).values({
        provider: 'stripe',
        eventType: succeeded ? 'payment_succeeded' : 'payment_failed',
        settlementStatus: succeeded ? 'collected' : 'failed',
        planTier: String(obj?.metadata?.planTier ?? 'growth'),
        amountCents: Number(obj?.amount_paid ?? obj?.amount_due ?? 0),
        currency: String(obj?.currency ?? 'usd').toUpperCase(),
        externalRef: String(req.body?.id ?? ''),
        note: `Stripe webhook: ${eventType}`,
      });
      await createAdminNotification({
        severity: succeeded ? 'info' : 'warning',
        category: 'billing',
        title: succeeded ? 'Stripe payment collected' : 'Stripe payment failed',
        message: `Event ${req.body?.id ?? ''} processed for ${String(obj?.customer_email ?? 'subscriber')}.`,
      });
    }
    res.json({ received: true });
  } catch (error) {
    console.error('Stripe webhook processing error:', error);
    res.status(500).json({ error: 'Webhook processing failed.' });
  }
});

webhookRouter.post('/razorpay', async (req: Request, res: Response) => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) {
    res.status(503).json({
      error: 'Razorpay webhook secret is not configured. Add RAZORPAY_WEBHOOK_SECRET in Settings > Secrets.',
    });
    return;
  }
  const sig = req.headers['x-razorpay-signature'];
  if (!sig || typeof sig !== 'string') {
    res.status(400).json({ error: 'Missing x-razorpay-signature header.' });
    return;
  }
  try {
    const expected = crypto
      .createHmac('sha256', secret)
      .update(JSON.stringify(req.body ?? {}))
      .digest('hex');
    if (
      expected.length !== sig.length ||
      !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig))
    ) {
      res.status(400).json({ error: 'Invalid Razorpay webhook signature.' });
      return;
    }

    const eventType = String(req.body?.event ?? '');
    const payment = req.body?.payload?.payment?.entity ?? {};
    if (eventType === 'payment.captured' || eventType === 'payment.failed') {
      const captured = eventType === 'payment.captured';
      await db.insert(billingEvents).values({
        provider: 'razorpay',
        eventType: captured ? 'payment_succeeded' : 'payment_failed',
        settlementStatus: captured ? 'collected' : 'failed',
        planTier: String(payment?.notes?.planTier ?? 'growth'),
        amountCents: Number(payment?.amount ?? 0),
        currency: String(payment?.currency ?? 'INR').toUpperCase(),
        externalRef: String(payment?.id ?? ''),
        note: `Razorpay webhook: ${eventType}`,
      });
      await createAdminNotification({
        severity: captured ? 'info' : 'warning',
        category: 'billing',
        title: captured ? 'Razorpay payment captured' : 'Razorpay payment failed',
        message: `Payment ${payment?.id ?? ''} (${eventType}).`,
      });
    }
    res.json({ received: true });
  } catch (error) {
    console.error('Razorpay webhook processing error:', error);
    res.status(500).json({ error: 'Webhook processing failed.' });
  }
});

// ---------------------------------------------------------------------------
// Super Admin Protected Routes (ALL strictly require requireAdmin)
// ---------------------------------------------------------------------------

adminRouter.use(requireAdmin);

adminRouter.get('/overview', async (_req: AuthRequest, res: Response) => {
  try {
    const overview = await getAdminOverviewMetrics();
    res.json(overview);
  } catch (error) {
    await recordPlatformError({
      route: '/api/admin/overview',
      method: 'GET',
      statusCode: 500,
      message: error instanceof Error ? error.message : 'Overview error',
    });
    res.status(500).json({ error: 'Unable to load platform overview.' });
  }
});

// --- User Database Management (Strictly Admin-Only) ---

const adminExportHits = new Map<string, number[]>();
function isAdminExportRateLimited(uid: string, maxPerMin = 6): boolean {
  const now = Date.now();
  const recent = (adminExportHits.get(uid) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= maxPerMin) {
    adminExportHits.set(uid, recent);
    return true;
  }
  recent.push(now);
  adminExportHits.set(uid, recent);
  return false;
}

function csvSafeCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const formulaNeutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${formulaNeutralized.replace(/"/g, '""')}"`;
}

function extractUserFilterParams(query: Request['query']) {
  return {
    search: typeof query.search === 'string' ? query.search : undefined,
    dateRange: typeof query.dateRange === 'string' ? query.dateRange : undefined,
    country: typeof query.country === 'string' ? query.country : undefined,
    plan: typeof query.plan === 'string' ? query.plan : undefined,
    status: typeof query.status === 'string' ? query.status : undefined,
    verified: typeof query.verified === 'string' ? query.verified : undefined,
    role: typeof query.role === 'string' ? query.role : undefined,
  };
}

adminRouter.get('/users', async (req: AuthRequest, res: Response) => {
  try {
    const payload = await getAdminUsersSummaryAndList(extractUserFilterParams(req.query));
    res.json(payload);
  } catch (error) {
    await recordPlatformError({
      route: '/api/admin/users',
      method: 'GET',
      statusCode: 500,
      message: error instanceof Error ? error.message : 'Users list error',
    });
    res.status(500).json({ error: 'Unable to load registered users.' });
  }
});

// Register /users/export/csv BEFORE /users/:id so "export" is never matched as an :id parameter
adminRouter.get('/users/export/csv', async (req: AuthRequest, res: Response) => {
  const admin = req.adminDbUser!;
  if (isAdminExportRateLimited(admin.uid, 6)) {
    res.status(429).json({ error: 'Too many CSV exports requested. Please wait a minute and try again.' });
    return;
  }
  try {
    const payload = await getAdminUsersSummaryAndList(extractUserFilterParams(req.query));
    const headers = [
      'User ID',
      'Full Name',
      'Email',
      'Role',
      'Account Status',
      'Email Verified',
      'Auth Provider',
      'Country',
      'Primary Organization',
      'Organizations Count',
      'Plan Tier',
      'Subscription Status',
      'Onboarding Completed',
      'Trial Ends At',
      'Registered At',
      'Last Login At',
      'Last Active At',
    ];
    const lines = [
      headers.map(csvSafeCell).join(','),
      ...payload.users.map((u) =>
        [
          u.id,
          u.displayName,
          u.email,
          u.role,
          u.accountStatus,
          u.emailVerified ? 'Yes' : 'No',
          u.authProvider,
          u.country,
          u.primaryBusinessName,
          u.organizationCount,
          u.planTier,
          u.subscriptionStatus,
          u.onboardingCompleted ? 'Yes' : 'No',
          u.trialEndsAt ?? '',
          u.createdAt,
          u.lastLoginAt ?? '',
          u.lastActiveAt ?? '',
        ]
          .map(csvSafeCell)
          .join(','),
      ),
    ];

    await logAuditEvent({
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorType: 'admin',
      action: 'users.exported_csv',
      targetType: 'users',
      targetId: 'bulk',
      details: {
        rowCount: payload.users.length,
        filters: extractUserFilterParams(req.query),
      },
    });

    const filename = `businessos-users-${new Date().toISOString().slice(0, 10)}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(`\uFEFF${lines.join('\r\n')}`);
  } catch (error) {
    console.error('Users CSV export error:', error);
    res.status(500).json({ error: 'Unable to export user data.' });
  }
});

adminRouter.get('/users/:id', async (req: AuthRequest, res: Response) => {
  const id = parseId(String(req.params.id ?? ''));
  if (!id) {
    res.status(400).json({ error: 'Invalid user id.' });
    return;
  }
  try {
    const detail = await getAdminUserDetail(id);
    if (!detail) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json(detail);
  } catch {
    res.status(500).json({ error: 'Unable to load user profile.' });
  }
});

const patchUserStatusSchema = z.object({
  accountStatus: z.enum(['active', 'suspended']),
  reason: z.string().trim().max(240).optional(),
});

adminRouter.patch('/users/:id/status', async (req: AuthRequest, res: Response) => {
  const id = parseId(String(req.params.id ?? ''));
  if (!id) {
    res.status(400).json({ error: 'Invalid user id.' });
    return;
  }
  const parsed = patchUserStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid status update.' });
    return;
  }
  const admin = req.adminDbUser!;
  if (admin.id === id && parsed.data.accountStatus === 'suspended') {
    res.status(400).json({ error: 'You cannot suspend your own super-admin account.' });
    return;
  }
  try {
    const [existing] = await db
      .select({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        role: users.role,
        accountStatus: users.accountStatus,
      })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (existing.role === 'admin' && parsed.data.accountStatus === 'suspended') {
      res.status(400).json({ error: 'Platform administrator accounts cannot be suspended from this panel.' });
      return;
    }

    await db
      .update(users)
      .set({
        accountStatus: parsed.data.accountStatus,
        updatedAt: new Date(),
      })
      .where(eq(users.id, id));

    await logAuditEvent({
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorType: 'admin',
      action:
        parsed.data.accountStatus === 'suspended' ? 'user.suspended' : 'user.reactivated',
      targetType: 'user',
      targetId: String(id),
      details: {
        email: existing.email,
        previousStatus: existing.accountStatus,
        nextStatus: parsed.data.accountStatus,
        reason: parsed.data.reason ?? '',
      },
    });

    await createAdminNotification({
      severity: parsed.data.accountStatus === 'suspended' ? 'warning' : 'info',
      category: 'security',
      title: `User ${parsed.data.accountStatus}: ${existing.displayName || existing.email}`,
      message: parsed.data.reason || `Account status updated by ${admin.email}.`,
      relatedEntityType: 'user',
      relatedEntityId: String(id),
    });

    const detail = await getAdminUserDetail(id);
    res.json({ detail });
  } catch {
    res.status(500).json({ error: 'Unable to update user account status.' });
  }
});

const patchUserSubscriptionSchema = z.object({
  planTier: z.enum(['starter', 'growth', 'business']).optional(),
  subscriptionStatus: z
    .enum(['trial', 'active', 'expired_trial', 'cancelled', 'past_due'])
    .optional(),
  extendTrialDays: z.number().int().min(1).max(365).optional(),
  reason: z.string().trim().max(240).optional(),
});

adminRouter.patch('/users/:id/subscription', async (req: AuthRequest, res: Response) => {
  const id = parseId(String(req.params.id ?? ''));
  if (!id) {
    res.status(400).json({ error: 'Invalid user id.' });
    return;
  }
  const parsed = patchUserSubscriptionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid subscription update.' });
    return;
  }
  try {
    const [targetUser] = await db
      .select({ id: users.id, email: users.email, activeBusinessId: users.activeBusinessId })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);
    if (!targetUser) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const owned = await db
      .select()
      .from(businesses)
      .where(eq(businesses.userId, id));
    const primary =
      owned.find((b) => b.id === targetUser.activeBusinessId) ?? owned[0] ?? null;
    if (!primary) {
      res.status(404).json({ error: 'User does not have an organization workspace yet.' });
      return;
    }

    let nextTrialEnd = primary.trialEndsAt;
    if (parsed.data.extendTrialDays) {
      const base =
        primary.trialEndsAt && primary.trialEndsAt.getTime() > Date.now()
          ? primary.trialEndsAt.getTime()
          : Date.now();
      nextTrialEnd = new Date(base + parsed.data.extendTrialDays * 86_400_000);
    }

    await db
      .update(businesses)
      .set({
        planTier: parsed.data.planTier ?? primary.planTier,
        subscriptionStatus:
          parsed.data.subscriptionStatus ??
          (parsed.data.extendTrialDays ? 'trial' : primary.subscriptionStatus),
        trialEndsAt: nextTrialEnd,
      })
      .where(eq(businesses.id, primary.id));

    const admin = req.adminDbUser!;
    await logAuditEvent({
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorType: 'admin',
      action: 'user.subscription_updated',
      targetType: 'user',
      targetId: String(id),
      details: {
        businessId: primary.id,
        previousPlan: primary.planTier,
        previousSubscriptionStatus: primary.subscriptionStatus,
        ...parsed.data,
      },
    });

    const detail = await getAdminUserDetail(id);
    res.json({ detail });
  } catch {
    res.status(500).json({ error: 'Unable to update user subscription.' });
  }
});

// --- Business Management ---

adminRouter.get('/businesses', async (req: AuthRequest, res: Response) => {
  try {
    const rows = await listAllBusinessesForAdmin({
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      country: typeof req.query.country === 'string' ? req.query.country : undefined,
      plan: typeof req.query.plan === 'string' ? req.query.plan : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
    });
    res.json({ businesses: rows });
  } catch {
    res.status(500).json({ error: 'Unable to list registered businesses.' });
  }
});

adminRouter.get('/businesses/:id', async (req: AuthRequest, res: Response) => {
  const id = parseId(String(req.params.id ?? ''));
  if (!id) {
    res.status(400).json({ error: 'Invalid business id.' });
    return;
  }
  try {
    const detail = await getAdminBusinessDetail(id);
    if (!detail) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }
    res.json(detail);
  } catch {
    res.status(500).json({ error: 'Unable to load business profile.' });
  }
});

const patchAdminBusinessSchema = z.object({
  planTier: z.enum(['starter', 'growth', 'business']).optional(),
  accountStatus: z.enum(['active', 'suspended']).optional(),
  subscriptionStatus: z.enum(['trial', 'active', 'expired_trial', 'cancelled', 'past_due']).optional(),
  country: z.string().trim().min(2).max(80).optional(),
  extendTrialDays: z.number().int().min(1).max(365).optional(),
  reason: z.string().trim().max(240).optional(),
});

adminRouter.patch('/businesses/:id', async (req: AuthRequest, res: Response) => {
  const id = parseId(String(req.params.id ?? ''));
  if (!id) {
    res.status(400).json({ error: 'Invalid business id.' });
    return;
  }
  const parsed = patchAdminBusinessSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid business update.' });
    return;
  }
  try {
    const [existing] = await db.select().from(businesses).where(eq(businesses.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }

    let nextTrialEnd = existing.trialEndsAt;
    if (parsed.data.extendTrialDays) {
      const base =
        existing.trialEndsAt && existing.trialEndsAt.getTime() > Date.now()
          ? existing.trialEndsAt.getTime()
          : Date.now();
      nextTrialEnd = new Date(base + parsed.data.extendTrialDays * 86_400_000);
    }

    const [updated] = await db
      .update(businesses)
      .set({
        planTier: parsed.data.planTier ?? existing.planTier,
        accountStatus: parsed.data.accountStatus ?? existing.accountStatus,
        subscriptionStatus: parsed.data.subscriptionStatus ?? (parsed.data.extendTrialDays ? 'trial' : existing.subscriptionStatus),
        country: parsed.data.country ?? existing.country,
        trialEndsAt: nextTrialEnd,
      })
      .where(eq(businesses.id, id))
      .returning();

    const admin = req.adminDbUser!;
    await logAuditEvent({
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorType: 'admin',
      action: 'business.updated',
      targetType: 'business',
      targetId: String(id),
      details: { ...parsed.data, previousPlan: existing.planTier, previousStatus: existing.accountStatus },
    });

    if (parsed.data.accountStatus && parsed.data.accountStatus !== existing.accountStatus) {
      await createAdminNotification({
        severity: parsed.data.accountStatus === 'suspended' ? 'warning' : 'info',
        category: 'security',
        title: `Account ${parsed.data.accountStatus}: ${existing.name}`,
        message: parsed.data.reason || `Status updated by ${admin.email}.`,
        relatedEntityType: 'business',
        relatedEntityId: String(id),
      });
    }

    res.json({ business: updated });
  } catch {
    res.status(500).json({ error: 'Unable to update business account.' });
  }
});

// --- Billing & Revenue ---

adminRouter.get('/billing/events', async (_req: AuthRequest, res: Response) => {
  try {
    const events = await listBillingEvents(80);
    res.json({ events });
  } catch {
    res.status(500).json({ error: 'Unable to load billing events.' });
  }
});

const billingEventSchema = z.object({
  businessId: z.number().int().positive().nullable().optional(),
  provider: z.enum(['stripe', 'razorpay', 'manual']).default('manual'),
  eventType: z.enum([
    'payment_succeeded',
    'payment_failed',
    'refund',
    'upgrade',
    'downgrade',
    'cancellation',
    'trial_started',
    'trial_expired',
  ]),
  settlementStatus: z.enum(['collected', 'pending', 'failed', 'refunded']),
  planTier: z.enum(['starter', 'growth', 'business']).default('growth'),
  amountCents: z.number().int().min(0).max(100_000_000),
  currency: z.string().trim().min(3).max(6).default('USD'),
  externalRef: z.string().trim().max(120).optional().default(''),
  note: z.string().trim().max(300).optional().default(''),
});

adminRouter.post('/billing/events', async (req: AuthRequest, res: Response) => {
  const parsed = billingEventSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid billing event.' });
    return;
  }
  try {
    const [created] = await db
      .insert(billingEvents)
      .values({
        businessId: parsed.data.businessId ?? null,
        provider: parsed.data.provider,
        eventType: parsed.data.eventType,
        settlementStatus: parsed.data.settlementStatus,
        planTier: parsed.data.planTier,
        amountCents: parsed.data.amountCents,
        currency: parsed.data.currency.toUpperCase(),
        externalRef: parsed.data.externalRef,
        note: parsed.data.note,
      })
      .returning();

    const admin = req.adminDbUser!;
    await logAuditEvent({
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorType: 'admin',
      action: 'billing.event_recorded',
      targetType: 'billing_event',
      targetId: String(created.id),
      details: parsed.data,
    });
    res.status(201).json({ event: { ...created, createdAt: created.createdAt.toISOString() } });
  } catch {
    res.status(500).json({ error: 'Unable to record billing event.' });
  }
});

adminRouter.get('/billing/coupons', async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await listCoupons();
    res.json({ coupons: rows });
  } catch {
    res.status(500).json({ error: 'Unable to load coupons.' });
  }
});

const couponSchema = z.object({
  code: z.string().trim().min(2).max(32).transform((s) => s.toUpperCase()),
  description: z.string().trim().max(200).optional().default(''),
  discountType: z.enum(['percent', 'fixed']).default('percent'),
  discountValue: z.number().int().min(1).max(1_000_000),
  maxRedemptions: z.number().int().positive().nullable().optional(),
  expiresAt: z.string().trim().max(24).optional().default(''),
  active: z.boolean().optional().default(true),
});

adminRouter.post('/billing/coupons', async (req: AuthRequest, res: Response) => {
  const parsed = couponSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid coupon details.' });
    return;
  }
  if (parsed.data.discountType === 'percent' && parsed.data.discountValue > 100) {
    res.status(400).json({ error: 'Percent discount cannot exceed 100%.' });
    return;
  }
  try {
    const [created] = await db
      .insert(coupons)
      .values({
        code: parsed.data.code,
        description: parsed.data.description,
        discountType: parsed.data.discountType,
        discountValue: parsed.data.discountValue,
        maxRedemptions: parsed.data.maxRedemptions ?? null,
        expiresAt: parsed.data.expiresAt,
        active: parsed.data.active,
      })
      .returning();

    const admin = req.adminDbUser!;
    await logAuditEvent({
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorType: 'admin',
      action: 'coupon.created',
      targetType: 'coupon',
      targetId: created.code,
      details: parsed.data,
    });
    res.status(201).json({ coupon: { ...created, createdAt: created.createdAt.toISOString() } });
  } catch (error) {
    const msg = error instanceof Error && error.message.includes('unique')
      ? 'A coupon with that code already exists.'
      : 'Unable to create coupon.';
    res.status(400).json({ error: msg });
  }
});

adminRouter.patch('/billing/coupons/:id', async (req: AuthRequest, res: Response) => {
  const id = parseId(String(req.params.id ?? ''));
  if (!id) {
    res.status(400).json({ error: 'Invalid coupon id.' });
    return;
  }
  const parsed = z.object({ active: z.boolean() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid update.' });
    return;
  }
  try {
    const [updated] = await db
      .update(coupons)
      .set({ active: parsed.data.active })
      .where(eq(coupons.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Coupon not found.' });
      return;
    }
    res.json({ coupon: { ...updated, createdAt: updated.createdAt.toISOString() } });
  } catch {
    res.status(500).json({ error: 'Unable to update coupon.' });
  }
});

adminRouter.delete('/billing/coupons/:id', async (req: AuthRequest, res: Response) => {
  const id = parseId(String(req.params.id ?? ''));
  if (!id) {
    res.status(400).json({ error: 'Invalid coupon id.' });
    return;
  }
  try {
    const [deleted] = await db.delete(coupons).where(eq(coupons.id, id)).returning({ id: coupons.id });
    if (!deleted) {
      res.status(404).json({ error: 'Coupon not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch {
    res.status(500).json({ error: 'Unable to delete coupon.' });
  }
});

// --- Website CMS (Draft -> Preview -> Publish -> Version Rollback) ---

adminRouter.get('/cms', async (_req: AuthRequest, res: Response) => {
  try {
    const sections = await listCmsSectionsForAdmin();
    res.json({ sections });
  } catch {
    res.status(500).json({ error: 'Unable to load CMS sections.' });
  }
});

adminRouter.put('/cms/:sectionKey', async (req: AuthRequest, res: Response) => {
  const sectionKey = String(req.params.sectionKey ?? '').trim();
  if (!/^[a-z0-9_]+$/.test(sectionKey)) {
    res.status(400).json({ error: 'Invalid section key.' });
    return;
  }
  const parsed = z
    .object({
      draft: z.record(z.string(), z.unknown()),
      title: z.string().trim().min(1).max(120).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid CMS draft payload.' });
    return;
  }
  try {
    const admin = req.adminDbUser!;
    const updated = await saveCmsDraft(sectionKey, parsed.data.draft, admin.email, parsed.data.title);
    if (!updated) {
      res.status(404).json({ error: 'CMS section not found.' });
      return;
    }
    await logAuditEvent({
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorType: 'admin',
      action: 'cms.draft_saved',
      targetType: 'cms_section',
      targetId: sectionKey,
    });
    const sections = await listCmsSectionsForAdmin();
    res.json({ sections });
  } catch {
    res.status(500).json({ error: 'Unable to save CMS draft.' });
  }
});

adminRouter.post('/cms/:sectionKey/publish', async (req: AuthRequest, res: Response) => {
  const sectionKey = String(req.params.sectionKey ?? '').trim();
  const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 140) : 'Published update';
  try {
    const admin = req.adminDbUser!;
    const result = await publishCmsSection(sectionKey, admin.email, note);
    if (!result) {
      res.status(404).json({ error: 'CMS section not found.' });
      return;
    }
    await logAuditEvent({
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorType: 'admin',
      action: 'cms.published',
      targetType: 'cms_section',
      targetId: sectionKey,
      details: { versionNumber: result.versionNumber, note },
    });
    const sections = await listCmsSectionsForAdmin();
    res.json({ versionNumber: result.versionNumber, sections });
  } catch {
    res.status(500).json({ error: 'Unable to publish CMS section.' });
  }
});

adminRouter.get('/cms/:sectionKey/versions', async (req: AuthRequest, res: Response) => {
  const sectionKey = String(req.params.sectionKey ?? '').trim();
  try {
    const versions = await getCmsVersions(sectionKey);
    res.json({ versions });
  } catch {
    res.status(500).json({ error: 'Unable to load version history.' });
  }
});

adminRouter.post('/cms/:sectionKey/rollback/:versionId', async (req: AuthRequest, res: Response) => {
  const sectionKey = String(req.params.sectionKey ?? '').trim();
  const versionId = parseId(String(req.params.versionId ?? ''));
  if (!versionId) {
    res.status(400).json({ error: 'Invalid version id.' });
    return;
  }
  try {
    const admin = req.adminDbUser!;
    const result = await rollbackCmsVersion(sectionKey, versionId, admin.email);
    if (!result) {
      res.status(404).json({ error: 'Version snapshot not found.' });
      return;
    }
    await logAuditEvent({
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorType: 'admin',
      action: 'cms.rollback',
      targetType: 'cms_section',
      targetId: sectionKey,
      details: { rolledBackToVersion: result.versionNumber },
    });
    const sections = await listCmsSectionsForAdmin();
    res.json({ versionNumber: result.versionNumber, sections });
  } catch {
    res.status(500).json({ error: 'Unable to roll back CMS section.' });
  }
});

// --- Notifications ---

adminRouter.get('/notifications', async (req: AuthRequest, res: Response) => {
  try {
    const unreadOnly = req.query.unread === 'true';
    const notifications = await listAdminNotifications(unreadOnly);
    res.json({ notifications });
  } catch {
    res.status(500).json({ error: 'Unable to load notifications.' });
  }
});

adminRouter.post('/notifications/mark-read', async (req: AuthRequest, res: Response) => {
  try {
    const id = req.body?.id ? Number(req.body.id) : null;
    if (id && Number.isSafeInteger(id) && id > 0) {
      await db.update(adminNotifications).set({ isRead: true }).where(eq(adminNotifications.id, id));
    } else {
      await db.update(adminNotifications).set({ isRead: true }).where(eq(adminNotifications.isRead, false));
    }
    const notifications = await listAdminNotifications(false);
    res.json({ notifications });
  } catch {
    res.status(500).json({ error: 'Unable to update notifications.' });
  }
});

// --- Platform Settings (NO secrets ever stored or returned) ---

adminRouter.get('/settings', async (_req: AuthRequest, res: Response) => {
  try {
    const settings = await getPlatformSettings();
    res.json({
      settings,
      integrations: {
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
        stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
        stripeWebhookConfigured: Boolean(process.env.STRIPE_WEBHOOK_SECRET),
        razorpayConfigured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
        razorpayWebhookConfigured: Boolean(process.env.RAZORPAY_WEBHOOK_SECRET),
        email: getEmailIntegrationInfo(),
      },
    });
  } catch {
    res.status(500).json({ error: 'Unable to load platform settings.' });
  }
});

const settingsSchema = z.object({
  platformName: z.string().trim().min(1).max(60).optional(),
  tagline: z.string().trim().min(1).max(160).optional(),
  defaultLanguage: z.string().trim().min(2).max(12).optional(),
  supportedCurrencies: z.array(z.string().trim().min(3).max(6)).min(1).max(20).optional(),
  defaultTheme: z.enum(['light', 'dark']).optional(),
  trialDurationDays: z.number().int().min(1).max(90).optional(),
  maintenanceMode: z.boolean().optional(),
  supportEmail: z.string().trim().email().max(120).optional(),
  founderEmail: z.union([z.literal(''), z.string().trim().email().max(160)]).optional(),
  emailFromName: z.string().trim().min(1).max(80).optional(),
  emailNotificationsEnabled: z.boolean().optional(),
  founderEmailNotificationsEnabled: z.boolean().optional(),
  billingAlertsEnabled: z.boolean().optional(),
  errorAlertsEnabled: z.boolean().optional(),
  securityAlertsEnabled: z.boolean().optional(),
  aiRateLimitPerHour: z.number().int().min(5).max(5000).optional(),
  featureFlags: z
    .object({
      aiAssistant: z.boolean(),
      marketingStudio: z.boolean(),
      financeModule: z.boolean(),
      supportAutomation: z.boolean(),
      publicDemo: z.boolean(),
      signupsOpen: z.boolean(),
    })
    .optional(),
});

adminRouter.put('/settings', async (req: AuthRequest, res: Response) => {
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid platform settings.' });
    return;
  }
  try {
    const admin = req.adminDbUser!;
    const updated = await savePlatformSettings(parsed.data, admin.email);
    await logAuditEvent({
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorType: 'admin',
      action: 'platform.settings_updated',
      targetType: 'settings',
      targetId: 'global',
      details: parsed.data,
    });
    res.json({ settings: updated });
  } catch {
    res.status(500).json({ error: 'Unable to save platform settings.' });
  }
});

// --- Audit Logs & Errors ---

adminRouter.get('/audit-logs', async (_req: AuthRequest, res: Response) => {
  try {
    const logs = await listAuditLogs(100);
    res.json({ logs });
  } catch {
    res.status(500).json({ error: 'Unable to load audit logs.' });
  }
});

adminRouter.get('/errors', async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db.select().from(platformErrors).limit(50);
    res.json({
      errors: rows
        .map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    });
  } catch {
    res.status(500).json({ error: 'Unable to load error logs.' });
  }
});

// --- OSCAR AI Robot Assistant ---

adminRouter.get('/oscar/messages', async (req: AuthRequest, res: Response) => {
  try {
    const admin = req.adminDbUser!;
    const messages = await listOscarMessages(admin.id);
    res.json({ messages });
  } catch {
    res.status(500).json({ error: 'Unable to load OSCAR conversation history.' });
  }
});

adminRouter.delete('/oscar/messages', async (req: AuthRequest, res: Response) => {
  try {
    const admin = req.adminDbUser!;
    await clearOscarHistory(admin.id);
    res.json({ cleared: true });
  } catch {
    res.status(500).json({ error: 'Unable to clear OSCAR history.' });
  }
});

adminRouter.post('/oscar/chat', async (req: AuthRequest, res: Response) => {
  const admin = req.adminDbUser!;
  if (isOscarRateLimited(admin.uid, 20)) {
    res.status(429).json({ error: 'OSCAR rate limit reached. Please wait a minute before sending more commands.' });
    return;
  }
  const parsed = z
    .object({
      prompt: z.string().trim().min(2).max(2000),
      language: z.enum(['en-US', 'hi-IN']).optional().default('en-US'),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a command or question for OSCAR.' });
    return;
  }
  try {
    const history = await listOscarMessages(admin.id);
    const result = await runOscarTurn({
      adminUid: admin.uid,
      adminEmail: admin.email,
      prompt: parsed.data.prompt,
      history: history.map((m) => ({ role: m.role, content: m.content })),
      language: parsed.data.language,
    });

    const [userMsg] = await db
      .insert(oscarMessages)
      .values({
        adminUserId: admin.id,
        role: 'user',
        content: parsed.data.prompt,
        toolActionsJson: '[]',
      })
      .returning();

    const [assistantMsg] = await db
      .insert(oscarMessages)
      .values({
        adminUserId: admin.id,
        role: 'assistant',
        content: result.reply,
        toolActionsJson: JSON.stringify(result.toolActions),
        citationsJson: JSON.stringify(result.citations ?? []),
        researchMetaJson: JSON.stringify(result.researchMeta ?? {}),
      })
      .returning();

    res.json({
      userMessage: {
        id: userMsg.id,
        role: 'user',
        content: userMsg.content,
        toolActions: [],
        createdAt: userMsg.createdAt.toISOString(),
      },
      assistantMessage: {
        id: assistantMsg.id,
        role: 'assistant',
        content: assistantMsg.content,
        toolActions: result.toolActions,
        pendingAction: result.pendingAction,
        navigateTo: result.navigateTo,
        citations: result.citations ?? [],
        researchMeta: result.researchMeta ?? null,
        createdAt: assistantMsg.createdAt.toISOString(),
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'GEMINI_NOT_CONFIGURED') {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to enable OSCAR.',
      });
      return;
    }
    console.error('OSCAR chat error:', error);
    await recordPlatformError({
      route: '/api/admin/oscar/chat',
      method: 'POST',
      statusCode: 502,
      message: error instanceof Error ? error.message : 'OSCAR AI error',
    });
    res.status(502).json({ error: 'OSCAR could not complete that request right now. Please try again.' });
  }
});

adminRouter.post('/oscar/chat/stream', async (req: AuthRequest, res: Response) => {
  const admin = req.adminDbUser!;
  if (isOscarRateLimited(admin.uid, 20)) {
    res.status(429).json({ error: 'OSCAR rate limit reached. Please wait a minute before sending more commands.' });
    return;
  }
  const parsed = z
    .object({
      prompt: z.string().trim().min(1).max(2000),
      language: z.enum(['en-US', 'hi-IN']).optional().default('en-US'),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a command or question for OSCAR.' });
    return;
  }

  try {
    const history = await listOscarMessages(admin.id);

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
      .insert(oscarMessages)
      .values({
        adminUserId: admin.id,
        role: 'user',
        content: parsed.data.prompt,
        toolActionsJson: '[]',
      })
      .returning();

    emit({
      type: 'user_saved',
      userMessage: {
        id: userMsg.id,
        role: 'user',
        content: userMsg.content,
        toolActions: [],
        createdAt: userMsg.createdAt.toISOString(),
      },
    });

    const result = await runOscarStreamTurn({
      adminUid: admin.uid,
      adminEmail: admin.email,
      prompt: parsed.data.prompt,
      history: history.map((m) => ({ role: m.role, content: m.content })),
      language: parsed.data.language,
      signal: abortController.signal,
      onStatus: (label) => emit({ type: 'status', label }),
      onTool: (tool) => emit({ type: 'tool', tool }),
      onDelta: (chunk) => emit({ type: 'delta', text: chunk }),
    });

    if (result.reply) {
      const [assistantMsg] = await db
        .insert(oscarMessages)
        .values({
          adminUserId: admin.id,
          role: 'assistant',
          content: result.reply,
          toolActionsJson: JSON.stringify(result.toolActions),
          citationsJson: JSON.stringify(result.citations ?? []),
          researchMetaJson: JSON.stringify(result.researchMeta ?? {}),
        })
        .returning();

      emit({
        type: 'done',
        assistantMessage: {
          id: assistantMsg.id,
          role: 'assistant',
          content: assistantMsg.content,
          toolActions: result.toolActions,
          pendingAction: result.pendingAction,
          navigateTo: result.navigateTo,
          citations: result.citations ?? [],
          researchMeta: result.researchMeta ?? null,
          createdAt: assistantMsg.createdAt.toISOString(),
        },
      });
    } else {
      emit({ type: 'done', aborted: true });
    }
    if (!res.writableEnded) res.end();
  } catch (error) {
    console.error('OSCAR stream error:', error);
    await recordPlatformError({
      route: '/api/admin/oscar/chat/stream',
      method: 'POST',
      statusCode: 502,
      message: error instanceof Error ? error.message : 'OSCAR stream error',
    });
    if (!res.headersSent) {
      res.status(502).json({ error: 'OSCAR could not complete that request right now. Please try again.' });
      return;
    }
    const errMsg =
      error instanceof Error && error.message === 'GEMINI_NOT_CONFIGURED'
        ? 'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.'
        : 'OSCAR could not finish this reply right now. Please try again.';
    res.write(`data: ${JSON.stringify({ type: 'error', error: errMsg })}\n\n`);
    res.end();
  }
});

const confirmActionSchema = z.object({
  type: z.enum(['change_business_plan', 'suspend_business', 'reactivate_business', 'extend_trial']),
  payload: z.object({
    businessId: z.number().int().positive(),
    businessName: z.string().optional(),
    planTier: z.enum(['starter', 'growth', 'business']).optional(),
    trialDays: z.number().int().min(1).max(365).optional(),
    reason: z.string().max(240).optional(),
  }),
});

adminRouter.post('/oscar/confirm-action', async (req: AuthRequest, res: Response) => {
  const parsed = confirmActionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid confirmed action payload.' });
    return;
  }
  try {
    const admin = req.adminDbUser!;
    const { businessId, planTier, trialDays, reason } = parsed.data.payload;
    const [biz] = await db.select().from(businesses).where(eq(businesses.id, businessId)).limit(1);
    if (!biz) {
      res.status(404).json({ error: 'Target business not found.' });
      return;
    }

    let summary = '';
    if (parsed.data.type === 'change_business_plan' && planTier) {
      await db.update(businesses).set({ planTier }).where(eq(businesses.id, businessId));
      summary = `Updated ${biz.name} plan to ${planTier.toUpperCase()}.`;
    } else if (parsed.data.type === 'suspend_business') {
      await db.update(businesses).set({ accountStatus: 'suspended' }).where(eq(businesses.id, businessId));
      summary = `Suspended workspace ${biz.name}.`;
    } else if (parsed.data.type === 'reactivate_business') {
      await db.update(businesses).set({ accountStatus: 'active' }).where(eq(businesses.id, businessId));
      summary = `Reactivated workspace ${biz.name}.`;
    } else if (parsed.data.type === 'extend_trial') {
      const days = trialDays ?? 14;
      const base = biz.trialEndsAt && biz.trialEndsAt.getTime() > Date.now() ? biz.trialEndsAt.getTime() : Date.now();
      await db
        .update(businesses)
        .set({ subscriptionStatus: 'trial', trialEndsAt: new Date(base + days * 86_400_000) })
        .where(eq(businesses.id, businessId));
      summary = `Extended trial for ${biz.name} by ${days} days.`;
    } else {
      res.status(400).json({ error: 'Missing required parameters for action.' });
      return;
    }

    await logAuditEvent({
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorType: 'oscar_ai',
      action: `oscar.confirmed.${parsed.data.type}`,
      targetType: 'business',
      targetId: String(businessId),
      details: { summary, reason: reason ?? '' },
    });

    await createAdminNotification({
      severity: parsed.data.type === 'suspend_business' ? 'warning' : 'info',
      category: 'security',
      title: `OSCAR Action Confirmed`,
      message: `${summary} Approved by ${admin.email}.`,
      relatedEntityType: 'business',
      relatedEntityId: String(businessId),
    });

    res.json({ ok: true, summary });
  } catch {
    res.status(500).json({ error: 'Unable to execute confirmed action.' });
  }
});

// --- Founder Inbox (Strictly Admin-Only) ---

adminRouter.get('/founder-inquiries', async (req: AuthRequest, res: Response) => {
  try {
    const result = await listFounderInquiriesForAdmin({
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      inquiryType: typeof req.query.inquiryType === 'string' ? req.query.inquiryType : undefined,
      country: typeof req.query.country === 'string' ? req.query.country : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      read: typeof req.query.read === 'string' ? req.query.read : undefined,
      important: typeof req.query.important === 'string' ? req.query.important : undefined,
    });
    res.json({
      ...result,
      emailIntegration: getEmailIntegrationInfo(),
      founderEmailConfigured: Boolean(await resolveFounderEmailAddress()),
    });
  } catch {
    res.status(500).json({ error: 'Unable to load founder inquiries.' });
  }
});

adminRouter.get('/founder-inquiries/:id', async (req: AuthRequest, res: Response) => {
  const id = parseId(String(req.params.id ?? ''));
  if (!id) {
    res.status(400).json({ error: 'Invalid inquiry id.' });
    return;
  }
  try {
    const detail = await getFounderInquiryDetail(id);
    if (!detail) {
      res.status(404).json({ error: 'Inquiry not found.' });
      return;
    }
    res.json({ inquiry: detail, emailIntegration: getEmailIntegrationInfo() });
  } catch {
    res.status(500).json({ error: 'Unable to load inquiry details.' });
  }
});

const patchInquirySchema = z.object({
  status: z.enum(['new', 'in_progress', 'replied', 'resolved', 'archived']).optional(),
  isRead: z.boolean().optional(),
  isImportant: z.boolean().optional(),
  privateNotes: z.string().max(4000).optional(),
});

adminRouter.patch('/founder-inquiries/:id', async (req: AuthRequest, res: Response) => {
  const id = parseId(String(req.params.id ?? ''));
  if (!id) {
    res.status(400).json({ error: 'Invalid inquiry id.' });
    return;
  }
  const parsed = patchInquirySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid inquiry update.' });
    return;
  }
  try {
    const admin = req.adminDbUser!;
    const [existing] = await db
      .select()
      .from(founderInquiries)
      .where(eq(founderInquiries.id, id))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Inquiry not found.' });
      return;
    }

    const patch: Partial<typeof founderInquiries.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (parsed.data.status !== undefined) patch.status = parsed.data.status;
    if (parsed.data.isRead !== undefined) patch.isRead = parsed.data.isRead;
    if (parsed.data.isImportant !== undefined) patch.isImportant = parsed.data.isImportant;
    if (parsed.data.privateNotes !== undefined) patch.privateNotes = parsed.data.privateNotes;

    await db.update(founderInquiries).set(patch).where(eq(founderInquiries.id, id));

    await logAuditEvent({
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorType: 'admin',
      action: 'founder_inquiry.updated',
      targetType: 'founder_inquiry',
      targetId: String(id),
      details: {
        referenceCode: existing.referenceCode,
        changedFields: Object.keys(parsed.data),
      },
    });

    const detail = await getFounderInquiryDetail(id);
    res.json({ inquiry: detail });
  } catch {
    res.status(500).json({ error: 'Unable to update inquiry.' });
  }
});

const replyInquirySchema = z.object({
  subject: z.string().trim().min(2, 'Please provide a reply subject.').max(180),
  message: z.string().trim().min(5, 'Please write a reply message.').max(5000),
});

adminRouter.post('/founder-inquiries/:id/reply', async (req: AuthRequest, res: Response) => {
  const id = parseId(String(req.params.id ?? ''));
  if (!id) {
    res.status(400).json({ error: 'Invalid inquiry id.' });
    return;
  }
  const parsed = replyInquirySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid reply message.' });
    return;
  }
  try {
    const admin = req.adminDbUser!;
    const [existing] = await db
      .select()
      .from(founderInquiries)
      .where(eq(founderInquiries.id, id))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Inquiry not found.' });
      return;
    }

    const founderEmail = await resolveFounderEmailAddress();
    const delivery = await sendFounderReplyEmail({
      recipientEmail: existing.email,
      recipientName: existing.fullName,
      referenceCode: existing.referenceCode,
      subject: parsed.data.subject,
      message: parsed.data.message,
      replyToEmail: founderEmail || undefined,
    });

    await db.insert(founderInquiryReplies).values({
      inquiryId: id,
      adminEmail: admin.email,
      subject: parsed.data.subject,
      message: parsed.data.message,
      deliveryStatus: delivery.status,
      deliveryNote: delivery.detail,
    });

    await db
      .update(founderInquiries)
      .set({
        status: 'replied',
        isRead: true,
        repliedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(founderInquiries.id, id));

    await logAuditEvent({
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorType: 'admin',
      action: 'founder_inquiry.replied',
      targetType: 'founder_inquiry',
      targetId: String(id),
      details: {
        referenceCode: existing.referenceCode,
        deliveryStatus: delivery.status,
        provider: delivery.provider,
      },
    });

    const detail = await getFounderInquiryDetail(id);
    res.json({ inquiry: detail, delivery });
  } catch {
    res.status(500).json({ error: 'Unable to save reply.' });
  }
});

adminRouter.delete('/founder-inquiries/:id', async (req: AuthRequest, res: Response) => {
  const id = parseId(String(req.params.id ?? ''));
  if (!id) {
    res.status(400).json({ error: 'Invalid inquiry id.' });
    return;
  }
  try {
    const admin = req.adminDbUser!;
    const [existing] = await db
      .select()
      .from(founderInquiries)
      .where(eq(founderInquiries.id, id))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Inquiry not found.' });
      return;
    }

    await db.delete(founderInquiries).where(eq(founderInquiries.id, id));

    await logAuditEvent({
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorType: 'admin',
      action: 'founder_inquiry.deleted',
      targetType: 'founder_inquiry',
      targetId: String(id),
      details: {
        referenceCode: existing.referenceCode,
        senderEmail: existing.email,
      },
    });

    res.json({ deleted: true, id });
  } catch {
    res.status(500).json({ error: 'Unable to delete inquiry.' });
  }
});

