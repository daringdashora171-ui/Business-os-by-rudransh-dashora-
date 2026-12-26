import { and, asc, desc, eq, gte, inArray, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  adminNotifications,
  aiUsageLogs,
  auditLogs,
  billingEvents,
  businesses,
  campaigns,
  cmsSections,
  cmsVersions,
  coupons,
  customers,
  founderInquiries,
  founderInquiryReplies,
  oscarMessages,
  platformErrors,
  platformSettings,
  pricingPlans,
  tasks,
  tickets,
  transactions,
  userLoginHistory,
  users,
} from './schema.ts';
import { ensurePricingPlansSeeded } from './queries.ts';
import type {
  AdminUserDetail,
  AdminUserRow,
  AdminUsersPayload,
  PlatformSettingsMap,
} from '../types.ts';

function wrapDbError(context: string, error: unknown): never {
  console.error(`Admin DB error [${context}]:`, error);
  throw new Error('Unable to complete database request. Please try again.', { cause: error });
}

// ---------------------------------------------------------------------------
// Default CMS Sections & Platform Settings
// ---------------------------------------------------------------------------

export const DEFAULT_CMS_SECTIONS: Array<{
  sectionKey: string;
  title: string;
  content: Record<string, unknown>;
}> = [
  {
    sectionKey: 'announcement',
    title: 'Announcement Bar',
    content: {
      enabled: false,
      text: 'Welcome to BusinessOS — Manage your entire business from one intelligent platform.',
      linkLabel: 'Explore modules',
      linkHref: '#modules',
    },
  },
  {
    sectionKey: 'hero',
    title: 'Homepage Hero',
    content: {
      headlineLine1: 'Your Entire Business.',
      headlineAccent: 'One Intelligent Platform.',
      subheadline:
        'Manage customers, automate operations, track performance, and grow your business with one powerful AI-driven workspace.',
      primaryCta: 'Start for Free',
      secondaryCta: 'Explore BusinessOS',
      caption: 'One platform. Less complexity. Smarter growth.',
    },
  },
  {
    sectionKey: 'features',
    title: 'Product Highlights & Screenshots',
    content: {
      eyebrow: 'Core Modules',
      heading: 'Everything Your Business Needs, Working Together.',
      subheading: 'Select any module to launch directly into its workspace once signed in.',
      screenshotCaption: 'Illustrative sample preview · Not live customer records',
    },
  },
  {
    sectionKey: 'faqs',
    title: 'FAQ Content',
    content: {
      items: [
        {
          q: 'What is BusinessOS?',
          a: 'BusinessOS is a unified business operating system combining CRM, finance tracking, marketing drafts, analytics, task management, customer support tickets, and an AI business assistant in one workspace.',
        },
        {
          q: 'Who can use BusinessOS?',
          a: 'Small businesses, startups, agencies, retailers, restaurants, service providers, and growing multi-team companies looking to reduce tool sprawl and operate from one clear dashboard.',
        },
        {
          q: 'Can I manage multiple businesses?',
          a: 'Yes. Inside your workspace settings you can create separate business profiles—each with its own currency, industry context, customers, finances, tasks, and support queue—and switch between them instantly.',
        },
        {
          q: 'Does BusinessOS replace accounting software?',
          a: 'No. BusinessOS helps you track day-to-day revenue, expenses, and operational margins alongside AI-generated estimates. For formal tax filings, statutory audits, or payroll compliance, consult a certified accountant.',
        },
        {
          q: 'How does the AI assistant work?',
          a: 'Your requests are routed securely through our backend server to the Google Gemini API. Inside the dashboard, the assistant reads summarized workspace metrics to provide grounded, practical suggestions.',
        },
        {
          q: 'Is my business data secure?',
          a: 'Protected routes require verified Firebase ID tokens, database queries are parameterized and scoped to your user ID, and sensitive API credentials remain strictly on the server.',
        },
        {
          q: 'Can I cancel my subscription?',
          a: 'Yes. You can switch back to the free Starter plan or delete your account at any time from Workspace Settings.',
        },
        {
          q: 'What features are included in the free plan?',
          a: 'The Starter plan includes one business workspace, core CRM contact tracking, the revenue and expense ledger, task and ticket tracking, essential KPI overview, and a clear monthly allowance of AI assistant requests.',
        },
      ],
    },
  },
  {
    sectionKey: 'testimonials',
    title: 'Testimonials (Real Customer Quotes Only)',
    content: {
      enabled: false,
      heading: 'What Operators Say',
      items: [],
    },
  },
  {
    sectionKey: 'logos',
    title: 'Customer Logos (Verified Partners Only)',
    content: {
      enabled: false,
      label: 'Trusted by teams',
      items: [],
    },
  },
  {
    sectionKey: 'about',
    title: 'About Page Content',
    content: {
      headline: 'Built to Replace Fragmented Business Tools.',
      body: 'BusinessOS brings customer management, daily financial tracking, task execution, support triage, and context-aware AI assistance into one focused operating system.',
    },
  },
  {
    sectionKey: 'contact',
    title: 'Contact & Support Info',
    content: {
      supportEmail: 'support@businessos.app',
      salesEmail: 'sales@businessos.app',
      hours: 'Monday – Friday, 9:00 AM – 6:00 PM',
      note: 'Send billing or platform inquiries via our support channel.',
    },
  },
  {
    sectionKey: 'founder_profile',
    title: 'Founder Profile & Contact Section',
    content: {
      heading: 'Connect Directly with the Founder',
      description:
        'Have a question, business proposal, partnership opportunity, or feedback about BusinessOS? Connect directly with Rudransh Dashora. Your ideas, suggestions, and business inquiries are always welcome.',
      founderName: 'Rudransh Dashora',
      founderRole: 'Founder & Creator of BusinessOS',
      intro:
        'BusinessOS is designed and built with a straightforward conviction: modern businesses deserve one calm, unified workspace instead of juggling disconnected tools every day.',
      vision:
        'To give startups, small businesses, service teams, and growing companies around the world practical operational clarity—combining customer management, financial visibility, execution workflows, and intelligent assistance in a single reliable platform.',
      responseNote: 'Every message submitted here goes directly to the private founder inbox.',
      socialLinks: [],
    },
  },
  {
    sectionKey: 'blog',
    title: 'Blog Posts',
    content: {
      posts: [],
    },
  },
  {
    sectionKey: 'help_center',
    title: 'Help Center Articles',
    content: {
      articles: [
        {
          title: 'Getting Started With Your First Workspace',
          category: 'Onboarding',
          summary: 'Set your industry, currency, and add live contacts or optionally explore clearly labeled sample rows.',
        },
        {
          title: 'Understanding AI Usage Allowances',
          category: 'Billing',
          summary: 'Each subscription plan includes a transparent monthly AI request count tracked per workspace.',
        },
      ],
    },
  },
  {
    sectionKey: 'footer',
    title: 'Footer & Navigation Links',
    content: {
      tagline: 'Everything Your Business Needs.',
      copyright: '© 2026 BusinessOS. All rights reserved.',
      navLinks: [
        { label: 'Product', href: '#modules' },
        { label: 'AI Demo', href: '#ai-demo' },
        { label: 'Pricing', href: '#pricing' },
        { label: 'Security', href: '#security' },
        { label: 'FAQ', href: '#faq' },
      ],
      socialLinks: [],
    },
  },
  {
    sectionKey: 'legal_privacy',
    title: 'Privacy Policy',
    content: {
      lastUpdated: '2026-12-23',
      body: 'BusinessOS stores only the account and workspace records you explicitly submit. Protected routes require verified authentication, sensitive provider credentials stay on the server, and you can delete your account and all cascading business records at any time from Workspace Settings.',
    },
  },
  {
    sectionKey: 'legal_terms',
    title: 'Terms & Conditions',
    content: {
      lastUpdated: '2026-12-23',
      body: 'BusinessOS provides operational software and AI-assisted drafting tools. AI-generated financial insights are estimates only and do not constitute tax, legal, or certified accounting advice. Administrators may update pricing allowances with prior notice.',
    },
  },
  {
    sectionKey: 'seo',
    title: 'SEO & Social Metadata',
    content: {
      siteTitle: 'BusinessOS — Everything Your Business Needs',
      metaDescription:
        'Manage customers, finances, marketing, tasks, support, and AI business insights in one intelligent operating system built for modern companies.',
      ogTitle: 'BusinessOS — Everything Your Business Needs',
      ogDescription:
        'One intelligent workspace to manage customers, automate repetitive operations, track financial performance, and grow smarter.',
    },
  },
];

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettingsMap = {
  platformName: 'BusinessOS',
  tagline: 'Everything Your Business Needs.',
  defaultLanguage: 'en',
  supportedCurrencies: ['USD', 'EUR', 'GBP', 'INR', 'SGD', 'AUD', 'CAD'],
  defaultTheme: 'light',
  trialDurationDays: 14,
  maintenanceMode: false,
  supportEmail: 'support@businessos.app',
  founderEmail: '',
  emailFromName: 'BusinessOS Team',
  emailNotificationsEnabled: true,
  founderEmailNotificationsEnabled: true,
  billingAlertsEnabled: true,
  errorAlertsEnabled: true,
  securityAlertsEnabled: true,
  featureFlags: {
    aiAssistant: true,
    marketingStudio: true,
    financeModule: true,
    supportAutomation: true,
    publicDemo: true,
    signupsOpen: true,
  },
  aiDefaultModel: 'gemini-helium',
  aiRateLimitPerHour: 60,
};

// ---------------------------------------------------------------------------
// Audit Logging, Notifications, Error Logging
// ---------------------------------------------------------------------------

export async function logAuditEvent(params: {
  actorUid: string;
  actorEmail: string;
  actorType: 'admin' | 'oscar_ai' | 'system';
  action: string;
  targetType?: string;
  targetId?: string;
  details?: Record<string, unknown>;
}) {
  try {
    await db.insert(auditLogs).values({
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      actorType: params.actorType,
      action: params.action,
      targetType: params.targetType ?? '',
      targetId: params.targetId ?? '',
      detailsJson: JSON.stringify(params.details ?? {}),
    });
  } catch (error) {
    console.error('Failed to write audit log:', error);
  }
}

export async function createAdminNotification(params: {
  severity: 'info' | 'warning' | 'critical';
  category: 'registration' | 'billing' | 'trial' | 'error' | 'security' | 'support' | 'system';
  title: string;
  message: string;
  relatedEntityType?: string;
  relatedEntityId?: string;
}) {
  try {
    await db.insert(adminNotifications).values({
      severity: params.severity,
      category: params.category,
      title: params.title,
      message: params.message,
      relatedEntityType: params.relatedEntityType ?? '',
      relatedEntityId: params.relatedEntityId ?? '',
      isRead: false,
    });
  } catch (error) {
    console.error('Failed to create admin notification:', error);
  }
}

export async function recordPlatformError(params: {
  route: string;
  method: string;
  statusCode: number;
  message: string;
}) {
  try {
    await db.insert(platformErrors).values({
      route: params.route.slice(0, 180),
      method: params.method.slice(0, 16),
      statusCode: params.statusCode,
      message: params.message.slice(0, 500),
    });
  } catch (error) {
    console.error('Failed to log platform error:', error);
  }
}

// ---------------------------------------------------------------------------
// CMS Operations (Seed, Read, Draft, Publish, Version History, Rollback)
// ---------------------------------------------------------------------------

export async function ensureCmsSeeded() {
  try {
    const existing = await db.select().from(cmsSections).orderBy(asc(cmsSections.id));
    const existingKeys = new Set(existing.map((s) => s.sectionKey));
    for (const def of DEFAULT_CMS_SECTIONS) {
      if (!existingKeys.has(def.sectionKey)) {
        const json = JSON.stringify(def.content);
        await db
          .insert(cmsSections)
          .values({
            sectionKey: def.sectionKey,
            title: def.title,
            draftJson: json,
            publishedJson: json,
            isPublished: true,
            updatedBy: 'system',
            publishedAt: new Date(),
          })
          .onConflictDoNothing({ target: cmsSections.sectionKey });
      }
    }
    return await db.select().from(cmsSections).orderBy(asc(cmsSections.id));
  } catch (error) {
    wrapDbError('ensureCmsSeeded', error);
  }
}

function safeParseObject(raw: string): Record<string, unknown> {
  try {
    const p = JSON.parse(raw);
    return p && typeof p === 'object' ? (p as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export async function getPublicCmsPayload() {
  const rows = await ensureCmsSeeded();
  const sections: Record<string, Record<string, unknown>> = {};
  for (const row of rows) {
    sections[row.sectionKey] = safeParseObject(row.publishedJson);
  }
  const settings = await getPlatformSettings();
  return {
    sections,
    platform: {
      platformName: settings.platformName,
      tagline: settings.tagline,
      maintenanceMode: settings.maintenanceMode,
      supportEmail: settings.supportEmail,
      featureFlags: settings.featureFlags,
    },
  };
}

export async function listCmsSectionsForAdmin() {
  const rows = await ensureCmsSeeded();
  return rows.map((row) => ({
    id: row.id,
    sectionKey: row.sectionKey,
    title: row.title,
    draft: safeParseObject(row.draftJson),
    published: safeParseObject(row.publishedJson),
    isPublished: row.isPublished,
    updatedBy: row.updatedBy,
    updatedAt: row.updatedAt.toISOString(),
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    hasUnpublishedChanges: row.draftJson !== row.publishedJson,
  }));
}

export async function saveCmsDraft(
  sectionKey: string,
  draftObj: Record<string, unknown>,
  actorEmail: string,
  title?: string,
) {
  try {
    await ensureCmsSeeded();
    const json = JSON.stringify(draftObj);
    const [updated] = await db
      .update(cmsSections)
      .set({
        draftJson: json,
        ...(title ? { title } : {}),
        updatedBy: actorEmail,
        updatedAt: new Date(),
      })
      .where(eq(cmsSections.sectionKey, sectionKey))
      .returning();
    return updated ?? null;
  } catch (error) {
    wrapDbError('saveCmsDraft', error);
  }
}

export async function publishCmsSection(sectionKey: string, actorEmail: string, note = 'Published update') {
  try {
    const [row] = await db
      .select()
      .from(cmsSections)
      .where(eq(cmsSections.sectionKey, sectionKey))
      .limit(1);
    if (!row) return null;

    const existingVersions = await db
      .select({ versionNumber: cmsVersions.versionNumber })
      .from(cmsVersions)
      .where(eq(cmsVersions.sectionKey, sectionKey))
      .orderBy(desc(cmsVersions.versionNumber))
      .limit(1);
    const nextVersion = (existingVersions[0]?.versionNumber ?? 0) + 1;

    await db.insert(cmsVersions).values({
      sectionKey,
      versionNumber: nextVersion,
      snapshotJson: row.draftJson,
      note,
      createdBy: actorEmail,
    });

    const [updated] = await db
      .update(cmsSections)
      .set({
        publishedJson: row.draftJson,
        isPublished: true,
        updatedBy: actorEmail,
        updatedAt: new Date(),
        publishedAt: new Date(),
      })
      .where(eq(cmsSections.sectionKey, sectionKey))
      .returning();

    return { section: updated, versionNumber: nextVersion };
  } catch (error) {
    wrapDbError('publishCmsSection', error);
  }
}

export async function getCmsVersions(sectionKey: string) {
  try {
    const rows = await db
      .select()
      .from(cmsVersions)
      .where(eq(cmsVersions.sectionKey, sectionKey))
      .orderBy(desc(cmsVersions.versionNumber))
      .limit(20);
    return rows.map((r) => ({
      id: r.id,
      sectionKey: r.sectionKey,
      versionNumber: r.versionNumber,
      snapshot: safeParseObject(r.snapshotJson),
      note: r.note,
      createdBy: r.createdBy,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (error) {
    wrapDbError('getCmsVersions', error);
  }
}

export async function rollbackCmsVersion(sectionKey: string, versionId: number, actorEmail: string) {
  try {
    const [ver] = await db
      .select()
      .from(cmsVersions)
      .where(and(eq(cmsVersions.id, versionId), eq(cmsVersions.sectionKey, sectionKey)))
      .limit(1);
    if (!ver) return null;

    const [updated] = await db
      .update(cmsSections)
      .set({
        draftJson: ver.snapshotJson,
        publishedJson: ver.snapshotJson,
        isPublished: true,
        updatedBy: actorEmail,
        updatedAt: new Date(),
        publishedAt: new Date(),
      })
      .where(eq(cmsSections.sectionKey, sectionKey))
      .returning();

    return { section: updated, versionNumber: ver.versionNumber };
  } catch (error) {
    wrapDbError('rollbackCmsVersion', error);
  }
}

// ---------------------------------------------------------------------------
// Platform Settings (no secrets ever stored here)
// ---------------------------------------------------------------------------

export async function getPlatformSettings(): Promise<PlatformSettingsMap> {
  try {
    const rows = await db.select().from(platformSettings);
    const merged: PlatformSettingsMap = {
      ...DEFAULT_PLATFORM_SETTINGS,
      featureFlags: { ...DEFAULT_PLATFORM_SETTINGS.featureFlags },
    };
    const [main] = rows.filter((r) => r.settingKey === 'global');
    if (main) {
      const parsed = safeParseObject(main.valueJson);
      Object.assign(merged, parsed);
      if (parsed.featureFlags && typeof parsed.featureFlags === 'object') {
        merged.featureFlags = {
          ...DEFAULT_PLATFORM_SETTINGS.featureFlags,
          ...(parsed.featureFlags as Record<string, boolean>),
        };
      }
    }
    return merged;
  } catch (error) {
    wrapDbError('getPlatformSettings', error);
  }
}

export async function savePlatformSettings(next: Partial<PlatformSettingsMap>, actorEmail: string) {
  try {
    const current = await getPlatformSettings();
    const merged: PlatformSettingsMap = {
      ...current,
      ...next,
      featureFlags: {
        ...current.featureFlags,
        ...(next.featureFlags ?? {}),
      },
    };
    await db
      .insert(platformSettings)
      .values({
        settingKey: 'global',
        valueJson: JSON.stringify(merged),
        updatedBy: actorEmail,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: platformSettings.settingKey,
        set: {
          valueJson: JSON.stringify(merged),
          updatedBy: actorEmail,
          updatedAt: new Date(),
        },
      });
    return merged;
  } catch (error) {
    wrapDbError('savePlatformSettings', error);
  }
}

// ---------------------------------------------------------------------------
// Global Super Admin Analytics (100% real DB records & calculations)
// ---------------------------------------------------------------------------

export async function getAdminOverviewMetrics() {
  try {
    const pingStart = Date.now();
    await db.execute(sql`SELECT 1`);
    const databaseLatencyMs = Date.now() - pingStart;

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const sevenDaysAgo = new Date(now.getTime() - 7 * 86_400_000);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 86_400_000);
    const twentyFourHoursAgo = new Date(now.getTime() - 86_400_000);
    const monthKey = now.toISOString().slice(0, 7);

    const [
      allUsers,
      allBusinesses,
      plans,
      allBilling,
      allCustomers,
      allTx,
      allTasks,
      allTickets,
      allCampaigns,
      allAiLogs,
      recentAudit,
      recentErrRows,
      unreadNotifRow,
      unreadFounderRow,
    ] = await Promise.all([
      db.select().from(users),
      db.select().from(businesses),
      ensurePricingPlansSeeded(),
      db.select().from(billingEvents).orderBy(desc(billingEvents.createdAt)),
      db.select({ id: customers.id, businessId: customers.businessId }).from(customers),
      db.select({ id: transactions.id, businessId: transactions.businessId }).from(transactions),
      db.select({ id: tasks.id, businessId: tasks.businessId }).from(tasks),
      db.select({ id: tickets.id, businessId: tickets.businessId }).from(tickets),
      db.select({ id: campaigns.id, businessId: campaigns.businessId }).from(campaigns),
      db.select({ id: aiUsageLogs.id, businessId: aiUsageLogs.businessId, monthKey: aiUsageLogs.monthKey }).from(aiUsageLogs),
      db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(20),
      db.select().from(platformErrors).orderBy(desc(platformErrors.createdAt)).limit(15),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(adminNotifications)
        .where(eq(adminNotifications.isRead, false)),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(founderInquiries)
        .where(eq(founderInquiries.isRead, false)),
    ]);

    const planPriceMap = new Map<string, number>();
    for (const p of plans) {
      planPriceMap.set(p.slug, p.monthlyPriceCents);
    }

    const totalUsers = allUsers.length;
    const totalBusinesses = allBusinesses.length;
    const activeBusinesses = allBusinesses.filter((b) => b.accountStatus === 'active').length;
    const suspendedBusinesses = allBusinesses.filter((b) => b.accountStatus === 'suspended').length;

    const registrationsToday = allUsers.filter((u) => u.createdAt >= startOfToday).length;
    const registrationsWeek = allUsers.filter((u) => u.createdAt >= sevenDaysAgo).length;
    const registrationsMonth = allUsers.filter((u) => u.createdAt >= thirtyDaysAgo).length;

    const activePaidBusinesses = allBusinesses.filter(
      (b) => b.subscriptionStatus === 'active' && (planPriceMap.get(b.planTier) ?? 0) > 0,
    );
    const activeSubscriptions = allBusinesses.filter((b) => b.subscriptionStatus === 'active').length;
    const trialUsers = allBusinesses.filter((b) => b.subscriptionStatus === 'trial').length;
    const expiredTrials = allBusinesses.filter((b) => b.subscriptionStatus === 'expired_trial').length;
    const cancelledSubscriptions = allBusinesses.filter((b) => b.subscriptionStatus === 'cancelled').length;
    const pastDueSubscriptions = allBusinesses.filter((b) => b.subscriptionStatus === 'past_due').length;

    const mrrCents = activePaidBusinesses.reduce((sum, b) => sum + (planPriceMap.get(b.planTier) ?? 0), 0);
    const arrCents = mrrCents * 12;

    // Strict revenue settlement separation: ONLY 'collected' counts as collected revenue
    const collectedEvents = allBilling.filter((e) => e.settlementStatus === 'collected' && e.eventType === 'payment_succeeded');
    const collectedRevenueCents = collectedEvents.reduce((sum, e) => sum + e.amountCents, 0);
    const collectedThisWeekCents = collectedEvents
      .filter((e) => e.createdAt >= sevenDaysAgo)
      .reduce((sum, e) => sum + e.amountCents, 0);
    const collectedThisMonthCents = collectedEvents
      .filter((e) => e.createdAt >= thirtyDaysAgo)
      .reduce((sum, e) => sum + e.amountCents, 0);

    const pendingRevenueCents = allBilling
      .filter((e) => e.settlementStatus === 'pending')
      .reduce((sum, e) => sum + e.amountCents, 0);
    const failedEvents = allBilling.filter((e) => e.settlementStatus === 'failed' || e.eventType === 'payment_failed');
    const failedPaymentsCount = failedEvents.length;
    const failedPaymentsCents = failedEvents.reduce((sum, e) => sum + e.amountCents, 0);

    const refundEvents = allBilling.filter((e) => e.settlementStatus === 'refunded' || e.eventType === 'refund');
    const refundsCount = refundEvents.length;
    const refundsCents = refundEvents.reduce((sum, e) => sum + e.amountCents, 0);

    const conversionRate =
      totalBusinesses > 0 ? Math.round((activePaidBusinesses.length / totalBusinesses) * 1000) / 10 : 0;
    const churnBase = activeSubscriptions + cancelledSubscriptions;
    const churnRate = churnBase > 0 ? Math.round((cancelledSubscriptions / churnBase) * 1000) / 10 : 0;

    const aiRequestsThisMonth = allAiLogs.filter((l) => l.monthKey === monthKey).length;
    const errorsLast24h = recentErrRows.filter((e) => e.createdAt >= twentyFourHoursAgo).length;

    // 14-day registration series
    const registrationSeries: Array<{ date: string; users: number; businesses: number }> = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      registrationSeries.push({
        date: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        users: allUsers.filter((u) => u.createdAt.toISOString().slice(0, 10) === iso).length,
        businesses: allBusinesses.filter((b) => b.createdAt.toISOString().slice(0, 10) === iso).length,
      });
    }

    // Plan distribution
    const planDistribution = ['starter', 'growth', 'business'].map((slug) => {
      const count = allBusinesses.filter((b) => b.planTier === slug).length;
      const activeCount = allBusinesses.filter((b) => b.planTier === slug && b.subscriptionStatus === 'active').length;
      return {
        plan: slug.charAt(0).toUpperCase() + slug.slice(1),
        count,
        mrrDollars: (activeCount * (planPriceMap.get(slug) ?? 0)) / 100,
      };
    });

    // Feature usage from actual DB record counts
    const featureUsage = [
      { feature: 'CRM Contacts', records: allCustomers.length },
      { feature: 'Finance Entries', records: allTx.length },
      { feature: 'Team Tasks', records: allTasks.length },
      { feature: 'Support Tickets', records: allTickets.length },
      { feature: 'Marketing Drafts', records: allCampaigns.length },
      { feature: 'AI Requests', records: allAiLogs.length },
    ].sort((a, b) => b.records - a.records);

    // Country distribution
    const countryMap = new Map<string, number>();
    for (const b of allBusinesses) {
      const c = b.country || 'Unspecified';
      countryMap.set(c, (countryMap.get(c) ?? 0) + 1);
    }
    const countryDistribution = Array.from(countryMap.entries())
      .map(([country, count]) => ({ country, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    // Activity count per business
    const bizActivityMap = new Map<number, number>();
    for (const r of [...allCustomers, ...allTx, ...allTasks, ...allTickets, ...allCampaigns, ...allAiLogs]) {
      bizActivityMap.set(r.businessId, (bizActivityMap.get(r.businessId) ?? 0) + 1);
    }
    const topBusinesses = [...allBusinesses]
      .map((b) => ({
        id: b.id,
        name: b.name,
        industry: b.industry,
        country: b.country,
        planTier: b.planTier,
        subscriptionStatus: b.subscriptionStatus,
        activityCount: bizActivityMap.get(b.id) ?? 0,
      }))
      .sort((a, b) => b.activityCount - a.activityCount)
      .slice(0, 8);

    const bizNameMap = new Map(allBusinesses.map((b) => [b.id, b.name]));

    return {
      kpis: {
        totalUsers,
        totalBusinesses,
        activeBusinesses,
        suspendedBusinesses,
        registrationsToday,
        registrationsWeek,
        registrationsMonth,
        activeSubscriptions,
        trialUsers,
        expiredTrials,
        cancelledSubscriptions,
        pastDueSubscriptions,
        mrrCents,
        arrCents,
        collectedRevenueCents,
        collectedThisWeekCents,
        collectedThisMonthCents,
        pendingRevenueCents,
        failedPaymentsCount,
        failedPaymentsCents,
        refundsCount,
        refundsCents,
        conversionRate,
        churnRate,
        aiRequestsThisMonth,
        errorsLast24h,
        unreadNotifications: unreadNotifRow[0]?.count ?? 0,
        unreadFounderInquiries: unreadFounderRow[0]?.count ?? 0,
      },
      registrationSeries,
      planDistribution,
      featureUsage,
      countryDistribution,
      topBusinesses,
      recentActivity: recentAudit.map((a) => ({
        ...a,
        createdAt: a.createdAt.toISOString(),
      })),
      recentBillingEvents: allBilling.slice(0, 15).map((e) => ({
        ...e,
        businessName: e.businessId ? bizNameMap.get(e.businessId) ?? null : null,
        createdAt: e.createdAt.toISOString(),
      })),
      recentErrors: recentErrRows.map((e) => ({
        ...e,
        createdAt: e.createdAt.toISOString(),
      })),
      health: {
        status: errorsLast24h > 10 ? ('degraded' as const) : ('healthy' as const),
        databaseLatencyMs,
        uptimeSeconds: Math.round(process.uptime()),
        memoryUsedMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
        aiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
        stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
        razorpayConfigured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
        checkedAt: now.toISOString(),
      },
    };
  } catch (error) {
    wrapDbError('getAdminOverviewMetrics', error);
  }
}

// ---------------------------------------------------------------------------
// Business Management (Super Admin)
// ---------------------------------------------------------------------------

export async function listAllBusinessesForAdmin(filters?: {
  search?: string;
  country?: string;
  plan?: string;
  status?: string;
}) {
  try {
    const monthKey = new Date().toISOString().slice(0, 7);
    const [allBiz, allUsers, custRows, txRows, taskRows, ticketRows, campRows, aiRows] = await Promise.all([
      db.select().from(businesses).orderBy(desc(businesses.createdAt)),
      db.select().from(users),
      db.select({ businessId: customers.businessId }).from(customers),
      db.select({ businessId: transactions.businessId }).from(transactions),
      db.select({ businessId: tasks.businessId }).from(tasks),
      db.select({ businessId: tickets.businessId }).from(tickets),
      db.select({ businessId: campaigns.businessId }).from(campaigns),
      db.select({ businessId: aiUsageLogs.businessId, monthKey: aiUsageLogs.monthKey }).from(aiUsageLogs),
    ]);

    const userMap = new Map(allUsers.map((u) => [u.id, u]));
    const countBy = (arr: Array<{ businessId: number }>) => {
      const m = new Map<number, number>();
      for (const r of arr) m.set(r.businessId, (m.get(r.businessId) ?? 0) + 1);
      return m;
    };
    const custMap = countBy(custRows);
    const txMap = countBy(txRows);
    const taskMap = countBy(taskRows);
    const ticketMap = countBy(ticketRows);
    const campMap = countBy(campRows);
    const aiMap = countBy(aiRows.filter((a) => a.monthKey === monthKey));

    let rows = allBiz.map((b) => {
      const owner = userMap.get(b.userId);
      return {
        ...b,
        trialEndsAt: b.trialEndsAt ? b.trialEndsAt.toISOString() : null,
        createdAt: b.createdAt.toISOString(),
        ownerEmail: owner?.email ?? 'Unknown',
        ownerName: owner?.displayName ?? 'Owner',
        customerCount: custMap.get(b.id) ?? 0,
        transactionCount: txMap.get(b.id) ?? 0,
        taskCount: taskMap.get(b.id) ?? 0,
        ticketCount: ticketMap.get(b.id) ?? 0,
        campaignCount: campMap.get(b.id) ?? 0,
        aiUsedThisMonth: aiMap.get(b.id) ?? 0,
      };
    });

    if (filters?.search?.trim()) {
      const q = filters.search.trim().toLowerCase();
      rows = rows.filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          r.ownerEmail.toLowerCase().includes(q) ||
          r.industry.toLowerCase().includes(q) ||
          r.country.toLowerCase().includes(q),
      );
    }
    if (filters?.country && filters.country !== 'all') {
      rows = rows.filter((r) => r.country.toLowerCase() === filters.country!.toLowerCase());
    }
    if (filters?.plan && filters.plan !== 'all') {
      rows = rows.filter((r) => r.planTier === filters.plan);
    }
    if (filters?.status && filters.status !== 'all') {
      rows = rows.filter((r) => r.accountStatus === filters.status || r.subscriptionStatus === filters.status);
    }
    return rows;
  } catch (error) {
    wrapDbError('listAllBusinessesForAdmin', error);
  }
}

export async function getAdminBusinessDetail(businessId: number) {
  try {
    const allRows = await listAllBusinessesForAdmin();
    const business = allRows.find((b) => b.id === businessId);
    if (!business) return null;

    const [bizAudit, bizBilling, bizTickets] = await Promise.all([
      db
        .select()
        .from(auditLogs)
        .where(and(eq(auditLogs.targetType, 'business'), eq(auditLogs.targetId, String(businessId))))
        .orderBy(desc(auditLogs.createdAt))
        .limit(20),
      db
        .select()
        .from(billingEvents)
        .where(eq(billingEvents.businessId, businessId))
        .orderBy(desc(billingEvents.createdAt))
        .limit(20),
      db
        .select()
        .from(tickets)
        .where(eq(tickets.businessId, businessId))
        .orderBy(desc(tickets.createdAt))
        .limit(15),
    ]);

    return {
      business,
      recentAuditLogs: bizAudit.map((a) => ({ ...a, createdAt: a.createdAt.toISOString() })),
      billingEvents: bizBilling.map((e) => ({ ...e, businessName: business.name, createdAt: e.createdAt.toISOString() })),
      supportTickets: bizTickets.map((t) => ({ ...t, createdAt: t.createdAt.toISOString() })),
      usageSummary: {
        customers: business.customerCount,
        transactions: business.transactionCount,
        tasks: business.taskCount,
        tickets: business.ticketCount,
        campaigns: business.campaignCount,
        aiUsedThisMonth: business.aiUsedThisMonth,
      },
      teamMembers: [
        { name: business.ownerName, role: 'Workspace Owner', email: business.ownerEmail },
      ],
    };
  } catch (error) {
    wrapDbError('getAdminBusinessDetail', error);
  }
}

// ---------------------------------------------------------------------------
// Billing Events & Coupons
// ---------------------------------------------------------------------------

export async function listBillingEvents(limit = 60) {
  try {
    const [events, allBiz] = await Promise.all([
      db.select().from(billingEvents).orderBy(desc(billingEvents.createdAt)).limit(limit),
      db.select({ id: businesses.id, name: businesses.name }).from(businesses),
    ]);
    const nameMap = new Map(allBiz.map((b) => [b.id, b.name]));
    return events.map((e) => ({
      ...e,
      businessName: e.businessId ? nameMap.get(e.businessId) ?? null : null,
      createdAt: e.createdAt.toISOString(),
    }));
  } catch (error) {
    wrapDbError('listBillingEvents', error);
  }
}

export async function listCoupons() {
  try {
    const rows = await db.select().from(coupons).orderBy(desc(coupons.createdAt));
    return rows.map((c) => ({ ...c, createdAt: c.createdAt.toISOString() }));
  } catch (error) {
    wrapDbError('listCoupons', error);
  }
}

// ---------------------------------------------------------------------------
// Notifications & Audit Logs & OSCAR History
// ---------------------------------------------------------------------------

export async function listAdminNotifications(unreadOnly = false) {
  try {
    const rows = unreadOnly
      ? await db
          .select()
          .from(adminNotifications)
          .where(eq(adminNotifications.isRead, false))
          .orderBy(desc(adminNotifications.createdAt))
          .limit(60)
      : await db.select().from(adminNotifications).orderBy(desc(adminNotifications.createdAt)).limit(60);
    return rows.map((n) => ({ ...n, createdAt: n.createdAt.toISOString() }));
  } catch (error) {
    wrapDbError('listAdminNotifications', error);
  }
}

export async function listAuditLogs(limit = 80) {
  try {
    const rows = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(limit);
    return rows.map((a) => ({ ...a, createdAt: a.createdAt.toISOString() }));
  } catch (error) {
    wrapDbError('listAuditLogs', error);
  }
}

export async function listOscarMessages(adminUserId: number) {
  try {
    const rows = await db
      .select()
      .from(oscarMessages)
      .where(eq(oscarMessages.adminUserId, adminUserId))
      .orderBy(asc(oscarMessages.createdAt))
      .limit(50);
    return rows.map((m) => {
      let parsed: Array<{ name: string; status: 'executed' | 'pending_confirmation'; summary?: string }> = [];
      let citations: unknown[] = [];
      let researchMeta: Record<string, unknown> | null = null;
      try {
        const raw = JSON.parse(m.toolActionsJson);
        if (Array.isArray(raw)) parsed = raw;
      } catch {
        parsed = [];
      }
      try {
        const rawC = JSON.parse(m.citationsJson || '[]');
        if (Array.isArray(rawC)) citations = rawC;
      } catch {
        citations = [];
      }
      try {
        const rawM = JSON.parse(m.researchMetaJson || '{}');
        if (rawM && typeof rawM === 'object' && Object.keys(rawM).length > 0) {
          researchMeta = rawM as Record<string, unknown>;
        }
      } catch {
        researchMeta = null;
      }
      return {
        id: m.id,
        role: m.role as 'user' | 'assistant',
        content: m.content,
        toolActions: parsed,
        citations,
        researchMeta,
        createdAt: m.createdAt.toISOString(),
      };
    });
  } catch (error) {
    wrapDbError('listOscarMessages', error);
  }
}

export async function clearOscarHistory(adminUserId: number) {
  try {
    await db.delete(oscarMessages).where(eq(oscarMessages.adminUserId, adminUserId));
  } catch (error) {
    wrapDbError('clearOscarHistory', error);
  }
}

export async function getTrialAndExpiringBusinesses() {
  try {
    const all = await listAllBusinessesForAdmin();
    const soonThreshold = Date.now() + 10 * 86_400_000;
    return all.filter(
      (b) =>
        b.subscriptionStatus === 'trial' ||
        b.subscriptionStatus === 'expired_trial' ||
        b.subscriptionStatus === 'past_due' ||
        (b.trialEndsAt && new Date(b.trialEndsAt).getTime() <= soonThreshold),
    );
  } catch (error) {
    wrapDbError('getTrialAndExpiringBusinesses', error);
  }
}

// ---------------------------------------------------------------------------
// Founder Contact Inquiries (Private Super Admin Inbox)
// ---------------------------------------------------------------------------

export async function resolveFounderEmailAddress(): Promise<string> {
  if (process.env.FOUNDER_EMAIL && process.env.FOUNDER_EMAIL.trim().length > 0) {
    return process.env.FOUNDER_EMAIL.trim();
  }
  const settings = await getPlatformSettings();
  if (settings.founderEmail && settings.founderEmail.trim().length > 0) {
    return settings.founderEmail.trim();
  }
  const adminUsers = await db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.role, 'admin'))
    .orderBy(asc(users.createdAt))
    .limit(1);
  return adminUsers[0]?.email?.trim() || '';
}

function serializeFounderInquiry(row: typeof founderInquiries.$inferSelect) {
  return {
    id: row.id,
    referenceCode: row.referenceCode,
    fullName: row.fullName,
    email: row.email,
    companyName: row.companyName,
    country: row.country,
    inquiryType: row.inquiryType,
    subject: row.subject,
    message: row.message,
    status: row.status,
    isRead: row.isRead,
    isImportant: row.isImportant,
    privateNotes: row.privateNotes,
    founderEmailStatus: row.founderEmailStatus,
    confirmationEmailStatus: row.confirmationEmailStatus,
    repliedAt: row.repliedAt ? row.repliedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listFounderInquiriesForAdmin(filters?: {
  search?: string;
  inquiryType?: string;
  country?: string;
  status?: string;
  read?: string;
  important?: string;
}) {
  try {
    const allRows = await db
      .select()
      .from(founderInquiries)
      .orderBy(desc(founderInquiries.createdAt));

    const stats = {
      total: allRows.length,
      unread: allRows.filter((r) => !r.isRead && r.status !== 'archived').length,
      important: allRows.filter((r) => r.isImportant).length,
      newCount: allRows.filter((r) => r.status === 'new').length,
      inProgressCount: allRows.filter((r) => r.status === 'in_progress').length,
      repliedCount: allRows.filter((r) => r.status === 'replied').length,
      resolvedCount: allRows.filter((r) => r.status === 'resolved').length,
      archivedCount: allRows.filter((r) => r.status === 'archived').length,
    };

    const countrySet = new Set<string>();
    for (const r of allRows) {
      if (r.country) countrySet.add(r.country);
    }
    const countries = Array.from(countrySet).sort((a, b) => a.localeCompare(b));

    let rows = allRows;
    if (filters?.inquiryType && filters.inquiryType !== 'all') {
      rows = rows.filter((r) => r.inquiryType === filters.inquiryType);
    }
    if (filters?.country && filters.country !== 'all') {
      rows = rows.filter((r) => r.country.toLowerCase() === filters.country!.toLowerCase());
    }
    if (filters?.status && filters.status !== 'all') {
      rows = rows.filter((r) => r.status === filters.status);
    } else if (filters?.status !== 'all' && filters?.important !== 'true' && !filters?.search?.trim()) {
      // By default show non-archived unless filtered or searching
      rows = rows.filter((r) => r.status !== 'archived');
    }
    if (filters?.read === 'unread') {
      rows = rows.filter((r) => !r.isRead);
    } else if (filters?.read === 'read') {
      rows = rows.filter((r) => r.isRead);
    }
    if (filters?.important === 'true') {
      rows = rows.filter((r) => r.isImportant);
    }
    if (filters?.search?.trim()) {
      const q = filters.search.trim().toLowerCase();
      rows = rows.filter(
        (r) =>
          r.fullName.toLowerCase().includes(q) ||
          r.email.toLowerCase().includes(q) ||
          r.companyName.toLowerCase().includes(q) ||
          r.country.toLowerCase().includes(q) ||
          r.subject.toLowerCase().includes(q) ||
          r.message.toLowerCase().includes(q) ||
          r.referenceCode.toLowerCase().includes(q),
      );
    }

    return {
      inquiries: rows.map(serializeFounderInquiry),
      stats,
      countries,
    };
  } catch (error) {
    wrapDbError('listFounderInquiriesForAdmin', error);
  }
}

export async function getFounderInquiryDetail(id: number) {
  try {
    const [row] = await db
      .select()
      .from(founderInquiries)
      .where(eq(founderInquiries.id, id))
      .limit(1);
    if (!row) return null;

    const replies = await db
      .select()
      .from(founderInquiryReplies)
      .where(eq(founderInquiryReplies.inquiryId, id))
      .orderBy(asc(founderInquiryReplies.createdAt));

    return {
      ...serializeFounderInquiry(row),
      replies: replies.map((rep) => ({
        ...rep,
        createdAt: rep.createdAt.toISOString(),
      })),
    };
  } catch (error) {
    wrapDbError('getFounderInquiryDetail', error);
  }
}

// ---------------------------------------------------------------------------
// Super Admin Users Management (100% real DB records, zero secrets exposed)
// ---------------------------------------------------------------------------

export interface AdminUsersFilters {
  search?: string;
  dateRange?: string;
  country?: string;
  plan?: string;
  status?: string;
  verified?: string;
  role?: string;
}

function normalizePlanTier(raw: string | undefined): 'starter' | 'growth' | 'business' {
  if (raw === 'growth' || raw === 'business') return raw;
  return 'starter';
}

function normalizeSubscriptionStatus(
  raw: string | undefined,
): 'trial' | 'active' | 'expired_trial' | 'cancelled' | 'past_due' {
  if (
    raw === 'trial' ||
    raw === 'active' ||
    raw === 'expired_trial' ||
    raw === 'cancelled' ||
    raw === 'past_due'
  ) {
    return raw;
  }
  return 'trial';
}

export async function getAdminUsersSummaryAndList(
  filters: AdminUsersFilters = {},
): Promise<AdminUsersPayload> {
  try {
    const [allUsers, allBusinesses, plans] = await Promise.all([
      db
        .select({
          id: users.id,
          uid: users.uid,
          email: users.email,
          displayName: users.displayName,
          photoUrl: users.photoUrl,
          role: users.role,
          emailVerified: users.emailVerified,
          accountStatus: users.accountStatus,
          country: users.country,
          authProvider: users.authProvider,
          onboardingCompleted: users.onboardingCompleted,
          activeBusinessId: users.activeBusinessId,
          lastLoginAt: users.lastLoginAt,
          lastActiveAt: users.lastActiveAt,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(desc(users.createdAt)),
      db
        .select({
          id: businesses.id,
          userId: businesses.userId,
          name: businesses.name,
          country: businesses.country,
          planTier: businesses.planTier,
          subscriptionStatus: businesses.subscriptionStatus,
          trialEndsAt: businesses.trialEndsAt,
          createdAt: businesses.createdAt,
        })
        .from(businesses)
        .orderBy(asc(businesses.createdAt)),
      ensurePricingPlansSeeded(),
    ]);

    const planPriceMap = new Map<string, number>();
    for (const p of plans) {
      planPriceMap.set(p.slug, p.monthlyPriceCents);
    }

    const bizByUser = new Map<number, typeof allBusinesses>();
    for (const b of allBusinesses) {
      const list = bizByUser.get(b.userId) ?? [];
      list.push(b);
      bizByUser.set(b.userId, list);
    }

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const sevenDaysAgo = new Date(now.getTime() - 7 * 86_400_000);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 86_400_000);
    const ninetyDaysAgo = new Date(now.getTime() - 90 * 86_400_000);

    const countrySet = new Set<string>();
    const allRows: AdminUserRow[] = allUsers.map((u) => {
      const owned = bizByUser.get(u.id) ?? [];
      const primary =
        owned.find((b) => b.id === u.activeBusinessId) ?? owned[0] ?? null;
      const effectiveCountry = (u.country || primary?.country || '').trim();
      if (effectiveCountry) countrySet.add(effectiveCountry);
      return {
        id: u.id,
        uid: u.uid,
        displayName: u.displayName || u.email.split('@')[0] || 'User',
        email: u.email,
        photoUrl: u.photoUrl,
        role: u.role === 'admin' ? 'admin' : 'user',
        accountStatus: u.accountStatus === 'suspended' ? 'suspended' : 'active',
        emailVerified: Boolean(u.emailVerified),
        authProvider: u.authProvider || 'google.com',
        country: effectiveCountry,
        onboardingCompleted: Boolean(u.onboardingCompleted),
        createdAt: u.createdAt.toISOString(),
        lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
        lastActiveAt: u.lastActiveAt ? u.lastActiveAt.toISOString() : null,
        primaryBusinessId: primary?.id ?? null,
        primaryBusinessName: primary?.name ?? '',
        organizationCount: owned.length,
        planTier: normalizePlanTier(primary?.planTier),
        subscriptionStatus: normalizeSubscriptionStatus(primary?.subscriptionStatus),
        trialEndsAt: primary?.trialEndsAt ? primary.trialEndsAt.toISOString() : null,
      };
    });

    const summary = {
      totalUsers: allRows.length,
      newToday: allUsers.filter((u) => u.createdAt >= startOfToday).length,
      newWeek: allUsers.filter((u) => u.createdAt >= sevenDaysAgo).length,
      newMonth: allUsers.filter((u) => u.createdAt >= thirtyDaysAgo).length,
      activeUsers: allUsers.filter((u) => {
        if (u.accountStatus === 'suspended') return false;
        const lastSeen = u.lastActiveAt ?? u.lastLoginAt ?? u.createdAt;
        return lastSeen >= thirtyDaysAgo;
      }).length,
      verifiedUsers: allRows.filter((r) => r.emailVerified).length,
      unverifiedUsers: allRows.filter((r) => !r.emailVerified).length,
      trialUsers: allRows.filter((r) => {
        const owned = bizByUser.get(r.id) ?? [];
        return owned.some((b) => b.subscriptionStatus === 'trial');
      }).length,
      paidSubscribers: allRows.filter((r) => {
        const owned = bizByUser.get(r.id) ?? [];
        return owned.some(
          (b) => b.subscriptionStatus === 'active' && (planPriceMap.get(b.planTier) ?? 0) > 0,
        );
      }).length,
      suspendedAccounts: allRows.filter((r) => r.accountStatus === 'suspended').length,
    };

    let filtered = allRows;

    if (filters.search?.trim()) {
      const q = filters.search.trim().toLowerCase();
      filtered = filtered.filter(
        (r) =>
          r.displayName.toLowerCase().includes(q) ||
          r.email.toLowerCase().includes(q) ||
          r.primaryBusinessName.toLowerCase().includes(q) ||
          r.country.toLowerCase().includes(q),
      );
    }

    if (filters.dateRange && filters.dateRange !== 'all') {
      const cutoff =
        filters.dateRange === 'today'
          ? startOfToday
          : filters.dateRange === '7d'
            ? sevenDaysAgo
            : filters.dateRange === '30d'
              ? thirtyDaysAgo
              : filters.dateRange === '90d'
                ? ninetyDaysAgo
                : null;
      if (cutoff) {
        filtered = filtered.filter((r) => new Date(r.createdAt) >= cutoff);
      }
    }

    if (filters.country && filters.country !== 'all') {
      const targetCountry = filters.country.trim().toLowerCase();
      filtered = filtered.filter((r) => r.country.toLowerCase() === targetCountry);
    }

    if (filters.plan && filters.plan !== 'all') {
      filtered = filtered.filter((r) => r.planTier === filters.plan);
    }

    if (filters.status && filters.status !== 'all') {
      filtered = filtered.filter((r) => r.accountStatus === filters.status);
    }

    if (filters.verified === 'verified') {
      filtered = filtered.filter((r) => r.emailVerified);
    } else if (filters.verified === 'unverified') {
      filtered = filtered.filter((r) => !r.emailVerified);
    }

    if (filters.role === 'admin' || filters.role === 'user') {
      filtered = filtered.filter((r) => r.role === filters.role);
    }

    return {
      summary,
      users: filtered,
      countries: Array.from(countrySet).sort((a, b) => a.localeCompare(b)),
    };
  } catch (error) {
    wrapDbError('getAdminUsersSummaryAndList', error);
  }
}

export async function getAdminUserDetail(userId: number): Promise<AdminUserDetail | null> {
  try {
    const [u] = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        displayName: users.displayName,
        photoUrl: users.photoUrl,
        role: users.role,
        emailVerified: users.emailVerified,
        accountStatus: users.accountStatus,
        country: users.country,
        authProvider: users.authProvider,
        onboardingCompleted: users.onboardingCompleted,
        activeBusinessId: users.activeBusinessId,
        lastLoginAt: users.lastLoginAt,
        lastActiveAt: users.lastActiveAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!u) return null;

    const ownedBusinesses = await db
      .select()
      .from(businesses)
      .where(eq(businesses.userId, u.id))
      .orderBy(asc(businesses.createdAt));

    const primary =
      ownedBusinesses.find((b) => b.id === u.activeBusinessId) ??
      ownedBusinesses[0] ??
      null;

    const bizIds = ownedBusinesses.map((b) => b.id);
    const bizNameMap = new Map(ownedBusinesses.map((b) => [b.id, b.name]));
    const monthKey = new Date().toISOString().slice(0, 7);

    const [loginRows, auditRows, usageData] = await Promise.all([
      db
        .select({
          id: userLoginHistory.id,
          provider: userLoginHistory.provider,
          eventType: userLoginHistory.eventType,
          ipAddress: userLoginHistory.ipAddress,
          userAgent: userLoginHistory.userAgent,
          createdAt: userLoginHistory.createdAt,
        })
        .from(userLoginHistory)
        .where(eq(userLoginHistory.userId, u.id))
        .orderBy(desc(userLoginHistory.createdAt))
        .limit(50),
      db
        .select({
          id: auditLogs.id,
          actorEmail: auditLogs.actorEmail,
          actorType: auditLogs.actorType,
          action: auditLogs.action,
          detailsJson: auditLogs.detailsJson,
          createdAt: auditLogs.createdAt,
        })
        .from(auditLogs)
        .where(
          or(
            and(eq(auditLogs.targetType, 'user'), eq(auditLogs.targetId, String(u.id))),
            eq(auditLogs.actorUid, u.uid),
          ),
        )
        .orderBy(desc(auditLogs.createdAt))
        .limit(40),
      bizIds.length > 0
        ? Promise.all([
            db
              .select({ id: aiUsageLogs.id, monthKey: aiUsageLogs.monthKey })
              .from(aiUsageLogs)
              .where(inArray(aiUsageLogs.businessId, bizIds)),
            db
              .select({ count: sql<number>`count(*)::int` })
              .from(customers)
              .where(inArray(customers.businessId, bizIds)),
            db
              .select({ count: sql<number>`count(*)::int` })
              .from(transactions)
              .where(inArray(transactions.businessId, bizIds)),
            db
              .select({ count: sql<number>`count(*)::int` })
              .from(tasks)
              .where(inArray(tasks.businessId, bizIds)),
            db
              .select({ count: sql<number>`count(*)::int` })
              .from(campaigns)
              .where(inArray(campaigns.businessId, bizIds)),
            db
              .select({
                id: tickets.id,
                businessId: tickets.businessId,
                customerName: tickets.customerName,
                subject: tickets.subject,
                status: tickets.status,
                priority: tickets.priority,
                createdAt: tickets.createdAt,
              })
              .from(tickets)
              .where(inArray(tickets.businessId, bizIds))
              .orderBy(desc(tickets.createdAt))
              .limit(25),
            db
              .select({ count: sql<number>`count(*)::int` })
              .from(tickets)
              .where(inArray(tickets.businessId, bizIds)),
          ])
        : Promise.resolve(null),
    ]);

    const userRow: AdminUserRow = {
      id: u.id,
      uid: u.uid,
      displayName: u.displayName || u.email.split('@')[0] || 'User',
      email: u.email,
      photoUrl: u.photoUrl,
      role: u.role === 'admin' ? 'admin' : 'user',
      accountStatus: u.accountStatus === 'suspended' ? 'suspended' : 'active',
      emailVerified: Boolean(u.emailVerified),
      authProvider: u.authProvider || 'google.com',
      country: (u.country || primary?.country || '').trim(),
      onboardingCompleted: Boolean(u.onboardingCompleted),
      createdAt: u.createdAt.toISOString(),
      lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
      lastActiveAt: u.lastActiveAt ? u.lastActiveAt.toISOString() : null,
      primaryBusinessId: primary?.id ?? null,
      primaryBusinessName: primary?.name ?? '',
      organizationCount: ownedBusinesses.length,
      planTier: normalizePlanTier(primary?.planTier),
      subscriptionStatus: normalizeSubscriptionStatus(primary?.subscriptionStatus),
      trialEndsAt: primary?.trialEndsAt ? primary.trialEndsAt.toISOString() : null,
    };

    const aiLogs = usageData?.[0] ?? [];

    return {
      user: userRow,
      businesses: ownedBusinesses.map((b) => ({
        id: b.id,
        name: b.name,
        industry: b.industry,
        country: b.country,
        currency: b.currency,
        planTier: b.planTier,
        accountStatus: b.accountStatus,
        subscriptionStatus: b.subscriptionStatus,
        trialEndsAt: b.trialEndsAt ? b.trialEndsAt.toISOString() : null,
        onboardingStep: b.onboardingStep,
        createdAt: b.createdAt.toISOString(),
      })),
      loginHistory: loginRows.map((l) => ({
        id: l.id,
        provider: l.provider,
        eventType: l.eventType,
        ipAddress: l.ipAddress,
        userAgent: l.userAgent,
        createdAt: l.createdAt.toISOString(),
      })),
      usage: {
        aiRequestsTotal: aiLogs.length,
        aiRequestsThisMonth: aiLogs.filter((a) => a.monthKey === monthKey).length,
        customersCount: usageData?.[1][0]?.count ?? 0,
        transactionsCount: usageData?.[2][0]?.count ?? 0,
        tasksCount: usageData?.[3][0]?.count ?? 0,
        campaignsCount: usageData?.[4][0]?.count ?? 0,
        ticketsCount: usageData?.[6][0]?.count ?? 0,
      },
      supportHistory: (usageData?.[5] ?? []).map((t) => ({
        id: t.id,
        businessId: t.businessId,
        businessName: bizNameMap.get(t.businessId) ?? 'Workspace',
        customerName: t.customerName,
        subject: t.subject,
        status: t.status,
        priority: t.priority,
        createdAt: t.createdAt.toISOString(),
      })),
      auditRecords: auditRows.map((a) => ({
        id: a.id,
        actorEmail: a.actorEmail,
        actorType: a.actorType,
        action: a.action,
        detailsJson: a.detailsJson,
        createdAt: a.createdAt.toISOString(),
      })),
    };
  } catch (error) {
    wrapDbError('getAdminUserDetail', error);
  }
}

// Keep unused imports clean
void gte;
void pricingPlans;

