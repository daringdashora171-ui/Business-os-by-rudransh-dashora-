import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  adminNotifications,
  aiMessages,
  aiUsageLogs,
  auditLogs,
  businesses,
  campaigns,
  customers,
  pricingPlans,
  tasks,
  tickets,
  transactions,
  userLoginHistory,
  users,
} from './schema.ts';

const INITIAL_ADMIN_EMAIL = 'dashoramahesh74@gmail.com';

export const DEFAULT_PRICING_PLANS = [
  {
    slug: 'starter',
    name: 'Starter',
    audience: 'For solo founders & small shops',
    description: 'Core workspace to organize customers, finances, and everyday tasks without bloat.',
    monthlyPriceCents: 0,
    annualPriceCents: 0,
    aiMonthlyLimit: 25,
    featuresJson: JSON.stringify([
      '1 business workspace',
      '25 AI assistant requests / month',
      'Basic CRM & contact profiles',
      'Revenue & expense ledger',
      'Essential KPI overview',
    ]),
    highlighted: false,
    sortOrder: 1,
  },
  {
    slug: 'growth',
    name: 'Growth',
    audience: 'For scaling businesses & agencies',
    description: 'Automate follow-ups, generate campaigns, and get deeper operational visibility.',
    monthlyPriceCents: 3900,
    annualPriceCents: 3100,
    aiMonthlyLimit: 250,
    featuresJson: JSON.stringify([
      'Up to 3 business workspaces',
      '250 AI requests / month',
      'Smart Marketing Studio drafts',
      'Full sales pipeline & reminders',
      'AI support reply suggestions',
      'Profit & loss summary exports',
    ]),
    highlighted: true,
    sortOrder: 2,
  },
  {
    slug: 'business',
    name: 'Business',
    audience: 'For established teams & multi-location ops',
    description: 'Higher AI capacity, multi-entity control, and structured operational reporting.',
    monthlyPriceCents: 9900,
    annualPriceCents: 7900,
    aiMonthlyLimit: 1000,
    featuresJson: JSON.stringify([
      'Unlimited business workspaces',
      '1,000 AI requests / month',
      'Team task workflows & recurrence',
      'Priority ticket escalation queue',
      'Advanced financial breakdown reports',
      'Priority email support',
    ]),
    highlighted: false,
    sortOrder: 3,
  },
];

function wrapDbError(context: string, error: unknown): never {
  console.error(`Database error [${context}]:`, error);
  throw new Error('Unable to complete database request. Please try again.', { cause: error });
}

export async function ensurePricingPlansSeeded() {
  try {
    const existing = await db.select().from(pricingPlans).orderBy(asc(pricingPlans.sortOrder));
    if (existing.length > 0) return existing;

    for (const plan of DEFAULT_PRICING_PLANS) {
      await db
        .insert(pricingPlans)
        .values(plan)
        .onConflictDoNothing({ target: pricingPlans.slug });
    }
    return await db.select().from(pricingPlans).orderBy(asc(pricingPlans.sortOrder));
  } catch (error) {
    wrapDbError('ensurePricingPlansSeeded', error);
  }
}

export async function updatePricingPlan(
  slug: string,
  payload: {
    name: string;
    audience: string;
    description: string;
    monthlyPriceCents: number;
    annualPriceCents: number;
    aiMonthlyLimit: number;
    features: string[];
    highlighted: boolean;
  },
) {
  try {
    const [updated] = await db
      .update(pricingPlans)
      .set({
        name: payload.name,
        audience: payload.audience,
        description: payload.description,
        monthlyPriceCents: payload.monthlyPriceCents,
        annualPriceCents: payload.annualPriceCents,
        aiMonthlyLimit: payload.aiMonthlyLimit,
        featuresJson: JSON.stringify(payload.features),
        highlighted: payload.highlighted,
        updatedAt: new Date(),
      })
      .where(eq(pricingPlans.slug, slug))
      .returning();
    return updated ?? null;
  } catch (error) {
    wrapDbError('updatePricingPlan', error);
  }
}

export interface GetOrCreateUserOptions {
  authProvider?: string;
  country?: string;
  ipAddress?: string;
  userAgent?: string;
  recordLoginEvent?: boolean;
}

export async function recordUserLoginEvent(params: {
  userId: number;
  provider: string;
  eventType: 'register' | 'login' | 'email_verified';
  ipAddress?: string;
  userAgent?: string;
}): Promise<void> {
  try {
    await db.insert(userLoginHistory).values({
      userId: params.userId,
      provider: params.provider.slice(0, 48) || 'google.com',
      eventType: params.eventType,
      ipAddress: (params.ipAddress ?? '').slice(0, 64),
      userAgent: (params.userAgent ?? '').slice(0, 260),
    });
  } catch (error) {
    console.error('Failed to record user login event:', error);
  }
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  emailVerified: boolean,
  displayName: string,
  photoUrl: string,
  options?: GetOrCreateUserOptions,
) {
  try {
    const normalizedEmail = email.trim().toLowerCase();
    const shouldBeAdmin = emailVerified && normalizedEmail === INITIAL_ADMIN_EMAIL;
    const provider = (options?.authProvider || 'google.com').slice(0, 48);
    const providedCountry = (options?.country ?? '').trim().slice(0, 80);
    const now = new Date();

    const [existingUser] = await db
      .select({
        id: users.id,
        emailVerified: users.emailVerified,
        country: users.country,
        displayName: users.displayName,
        photoUrl: users.photoUrl,
        lastActiveAt: users.lastActiveAt,
      })
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);

    const isNew = !existingUser;
    const becameVerified = Boolean(existingUser && !existingUser.emailVerified && emailVerified);

    const [user] = await db
      .insert(users)
      .values({
        uid,
        email: normalizedEmail,
        displayName: displayName || normalizedEmail.split('@')[0] || 'Founder',
        photoUrl: photoUrl || '',
        role: shouldBeAdmin ? 'admin' : 'user',
        emailVerified,
        accountStatus: 'active',
        country: providedCountry,
        authProvider: provider,
        onboardingCompleted: false,
        lastLoginAt: now,
        lastActiveAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: normalizedEmail,
          displayName: displayName || existingUser?.displayName || normalizedEmail.split('@')[0] || 'Founder',
          photoUrl: photoUrl || existingUser?.photoUrl || '',
          emailVerified: emailVerified || Boolean(existingUser?.emailVerified),
          authProvider: provider,
          country: providedCountry || existingUser?.country || '',
          lastActiveAt: now,
          updatedAt: now,
          ...(options?.recordLoginEvent ? { lastLoginAt: now } : {}),
          ...(shouldBeAdmin ? { role: 'admin' } : {}),
        },
      })
      .returning();

    if (isNew) {
      await recordUserLoginEvent({
        userId: user.id,
        provider,
        eventType: 'register',
        ipAddress: options?.ipAddress,
        userAgent: options?.userAgent,
      });
      await db.insert(adminNotifications).values({
        severity: 'info',
        category: 'registration',
        title: `New user registered: ${user.displayName}`,
        message: `${user.email} joined BusinessOS via ${provider}.`,
        relatedEntityType: 'user',
        relatedEntityId: String(user.id),
      });
      await db.insert(auditLogs).values({
        actorUid: user.uid,
        actorEmail: user.email,
        actorType: 'system',
        action: 'user.registered',
        targetType: 'user',
        targetId: String(user.id),
        detailsJson: JSON.stringify({ role: user.role, provider, emailVerified }),
      });
    } else if (options?.recordLoginEvent) {
      await recordUserLoginEvent({
        userId: user.id,
        provider,
        eventType: 'login',
        ipAddress: options?.ipAddress,
        userAgent: options?.userAgent,
      });
    }

    if (becameVerified) {
      await recordUserLoginEvent({
        userId: user.id,
        provider,
        eventType: 'email_verified',
        ipAddress: options?.ipAddress,
        userAgent: options?.userAgent,
      });
      await db.insert(auditLogs).values({
        actorUid: user.uid,
        actorEmail: user.email,
        actorType: 'system',
        action: 'user.email_verified',
        targetType: 'user',
        targetId: String(user.id),
        detailsJson: JSON.stringify({ provider }),
      });
    }

    let userBusinesses = await db
      .select()
      .from(businesses)
      .where(eq(businesses.userId, user.id))
      .orderBy(asc(businesses.createdAt));

    if (userBusinesses.length === 0) {
      const trialEndsAt = new Date(Date.now() + 14 * 86_400_000);
      const [created] = await db
        .insert(businesses)
        .values({
          userId: user.id,
          name: 'My Workspace',
          industry: 'General Business',
          currency: 'USD',
          country: providedCountry || 'United States',
          planTier: 'starter',
          subscriptionStatus: 'trial',
          trialEndsAt,
        })
        .returning();
      userBusinesses = [created];
      await db.update(users).set({ activeBusinessId: created.id }).where(eq(users.id, user.id));
    }

    return { user, businesses: userBusinesses };
  } catch (error) {
    wrapDbError('getOrCreateUser', error);
  }
}

export async function getOwnedBusiness(businessId: number, userId: number) {
  try {
    const [biz] = await db
      .select()
      .from(businesses)
      .where(and(eq(businesses.id, businessId), eq(businesses.userId, userId)))
      .limit(1);
    return biz ?? null;
  } catch (error) {
    wrapDbError('getOwnedBusiness', error);
  }
}

export async function deleteUserAccount(uid: string) {
  try {
    const [deleted] = await db.delete(users).where(eq(users.uid, uid)).returning({ id: users.id });
    return Boolean(deleted);
  } catch (error) {
    wrapDbError('deleteUserAccount', error);
  }
}

export async function getMonthlyAiUsageCount(businessId: number, monthKey: string): Promise<number> {
  try {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(aiUsageLogs)
      .where(and(eq(aiUsageLogs.businessId, businessId), eq(aiUsageLogs.monthKey, monthKey)));
    return row?.count ?? 0;
  } catch (error) {
    wrapDbError('getMonthlyAiUsageCount', error);
  }
}

export async function recordAiUsage(businessId: number, userId: number, feature: string, monthKey: string) {
  try {
    await db.insert(aiUsageLogs).values({
      businessId,
      userId,
      feature,
      monthKey,
    });
  } catch (error) {
    wrapDbError('recordAiUsage', error);
  }
}

export async function getBusinessOverview(businessId: number) {
  try {
    const monthKey = new Date().toISOString().slice(0, 7);
    const [bizCustomers, bizTx, bizTasks, bizTickets, bizCampaigns, aiUsed] = await Promise.all([
      db.select().from(customers).where(eq(customers.businessId, businessId)),
      db.select().from(transactions).where(eq(transactions.businessId, businessId)).orderBy(asc(transactions.occurredAt)),
      db.select().from(tasks).where(eq(tasks.businessId, businessId)),
      db.select().from(tickets).where(eq(tickets.businessId, businessId)),
      db.select().from(campaigns).where(eq(campaigns.businessId, businessId)),
      getMonthlyAiUsageCount(businessId, monthKey),
    ]);

    const totalRevenueCents = bizTx
      .filter((t) => t.type === 'revenue')
      .reduce((sum, t) => sum + t.amountCents, 0);
    const totalExpenseCents = bizTx
      .filter((t) => t.type === 'expense')
      .reduce((sum, t) => sum + t.amountCents, 0);
    const netProfitCents = totalRevenueCents - totalExpenseCents;
    const profitMargin = totalRevenueCents > 0 ? Math.round((netProfitCents / totalRevenueCents) * 100) : 0;

    const pipelineValueCents = bizCustomers
      .filter((c) => c.stage !== 'lost')
      .reduce((sum, c) => sum + c.estimatedValueCents, 0);
    const wonCount = bizCustomers.filter((c) => c.stage === 'won').length;
    const conversionRate = bizCustomers.length > 0 ? Math.round((wonCount / bizCustomers.length) * 100) : 0;

    const pendingTasks = bizTasks.filter((t) => t.status !== 'done').length;
    const completedTasks = bizTasks.filter((t) => t.status === 'done').length;
    const openTickets = bizTickets.filter((t) => t.status !== 'resolved').length;
    const escalatedTickets = bizTickets.filter((t) => t.status === 'escalated').length;

    // Group transactions by YYYY-MM
    const monthlyMap = new Map<string, { month: string; revenue: number; expenses: number }>();
    for (const tx of bizTx) {
      const m = tx.occurredAt.slice(0, 7);
      const current = monthlyMap.get(m) ?? { month: m, revenue: 0, expenses: 0 };
      if (tx.type === 'revenue') current.revenue += tx.amountCents / 100;
      else current.expenses += tx.amountCents / 100;
      monthlyMap.set(m, current);
    }

    // Expense breakdown by category
    const expenseCatMap = new Map<string, number>();
    for (const tx of bizTx.filter((t) => t.type === 'expense')) {
      expenseCatMap.set(tx.category, (expenseCatMap.get(tx.category) ?? 0) + tx.amountCents / 100);
    }

    // Stage breakdown for CRM funnel
    const stages = ['lead', 'contacted', 'proposal', 'won', 'lost'] as const;
    const pipelineByStage = stages.map((stage) => ({
      stage,
      count: bizCustomers.filter((c) => c.stage === stage).length,
      valueCents: bizCustomers
        .filter((c) => c.stage === stage)
        .reduce((sum, c) => sum + c.estimatedValueCents, 0),
    }));

    const hasSampleData =
      bizCustomers.some((r) => r.isSample) ||
      bizTx.some((r) => r.isSample) ||
      bizTasks.some((r) => r.isSample) ||
      bizTickets.some((r) => r.isSample) ||
      bizCampaigns.some((r) => r.isSample);

    return {
      metrics: {
        totalRevenueCents,
        totalExpenseCents,
        netProfitCents,
        profitMargin,
        customerCount: bizCustomers.length,
        wonCount,
        conversionRate,
        pipelineValueCents,
        pendingTasks,
        completedTasks,
        openTickets,
        escalatedTickets,
        campaignCount: bizCampaigns.length,
        aiUsedThisMonth: aiUsed,
        monthKey,
      },
      hasSampleData,
      monthlySeries: Array.from(monthlyMap.values()).sort((a, b) => a.month.localeCompare(b.month)),
      expenseBreakdown: Array.from(expenseCatMap.entries())
        .map(([category, amount]) => ({ category, amount }))
        .sort((a, b) => b.amount - a.amount),
      pipelineByStage,
      upcomingTasks: bizTasks
        .filter((t) => t.status !== 'done')
        .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'))
        .slice(0, 5),
      recentTickets: [...bizTickets].sort((a, b) => b.id - a.id).slice(0, 5),
    };
  } catch (error) {
    wrapDbError('getBusinessOverview', error);
  }
}

export async function seedSampleBusinessData(businessId: number) {
  try {
    const today = new Date();
    const monthsAgo = (n: number, day: number) => {
      const d = new Date(today.getFullYear(), today.getMonth() - n, day);
      return d.toISOString().slice(0, 10);
    };

    await db.insert(customers).values([
      {
        businessId,
        name: 'Elena Morales',
        company: 'Northside Roasters',
        email: 'elena@northsideroasters.example',
        phone: '+1 415 555 0142',
        stage: 'won',
        estimatedValueCents: 1850000,
        lastInteraction: 'Quarterly retainer renewed via call',
        followUpDate: monthsAgo(-1, 5),
        notes: 'Interested in expanding automated loyalty campaigns for two new locations.',
        isSample: true,
      },
      {
        businessId,
        name: 'David Chen',
        company: 'Alder Studio',
        email: 'david@alderstudio.example',
        phone: '+1 415 555 0188',
        stage: 'proposal',
        estimatedValueCents: 920000,
        lastInteraction: 'Sent updated scope & timeline proposal',
        followUpDate: monthsAgo(0, Math.min(today.getDate() + 3, 28)),
        notes: 'Decision expected after leadership review.',
        isSample: true,
      },
      {
        businessId,
        name: 'Priya Nair',
        company: 'Harbor Dental Care',
        email: 'priya@harbordental.example',
        phone: '+1 415 555 0129',
        stage: 'contacted',
        estimatedValueCents: 640000,
        lastInteraction: 'Initial intake completed',
        followUpDate: monthsAgo(0, Math.min(today.getDate() + 5, 28)),
        notes: 'Wants automated appointment reminders and monthly reporting.',
        isSample: true,
      },
      {
        businessId,
        name: 'Marcus Webb',
        company: 'Fieldwork Logistics',
        email: 'm.webb@fieldwork.example',
        phone: '+1 415 555 0194',
        stage: 'lead',
        estimatedValueCents: 1400000,
        lastInteraction: 'Inbound inquiry from website form',
        followUpDate: monthsAgo(0, Math.min(today.getDate() + 2, 28)),
        notes: 'Looking to consolidate CRM and support inbox across 12 reps.',
        isSample: true,
      },
      {
        businessId,
        name: 'Hannah Lindqvist',
        company: 'Solstice Home Goods',
        email: 'hannah@solsticehome.example',
        phone: '+1 415 555 0161',
        stage: 'won',
        estimatedValueCents: 1120000,
        lastInteraction: 'Onboarded finance & inventory tags',
        followUpDate: monthsAgo(-1, 12),
        notes: 'High repeat purchase rate; prime candidate for email win-back series.',
        isSample: true,
      },
    ]);

    await db.insert(transactions).values([
      { businessId, type: 'revenue', category: 'Retainers', description: 'Sample · Monthly client retainers', amountCents: 2450000, occurredAt: monthsAgo(4, 14), isSample: true },
      { businessId, type: 'expense', category: 'Software', description: 'Sample · Cloud & SaaS subscriptions', amountCents: 310000, occurredAt: monthsAgo(4, 18), isSample: true },
      { businessId, type: 'expense', category: 'Payroll', description: 'Sample · Operations payroll', amountCents: 1120000, occurredAt: monthsAgo(4, 25), isSample: true },

      { businessId, type: 'revenue', category: 'Retainers', description: 'Sample · Monthly client retainers', amountCents: 2780000, occurredAt: monthsAgo(3, 12), isSample: true },
      { businessId, type: 'expense', category: 'Marketing', description: 'Sample · Paid search & social ads', amountCents: 420000, occurredAt: monthsAgo(3, 16), isSample: true },
      { businessId, type: 'expense', category: 'Payroll', description: 'Sample · Operations payroll', amountCents: 1150000, occurredAt: monthsAgo(3, 25), isSample: true },

      { businessId, type: 'revenue', category: 'Projects', description: 'Sample · Q3 implementation milestone', amountCents: 3120000, occurredAt: monthsAgo(2, 10), isSample: true },
      { businessId, type: 'expense', category: 'Operations', description: 'Sample · Studio lease & utilities', amountCents: 540000, occurredAt: monthsAgo(2, 14), isSample: true },
      { businessId, type: 'expense', category: 'Payroll', description: 'Sample · Operations payroll', amountCents: 1180000, occurredAt: monthsAgo(2, 25), isSample: true },

      { businessId, type: 'revenue', category: 'Retainers', description: 'Sample · Recurring services revenue', amountCents: 3490000, occurredAt: monthsAgo(1, 11), isSample: true },
      { businessId, type: 'expense', category: 'Software', description: 'Sample · Annual tool renewals', amountCents: 690000, occurredAt: monthsAgo(1, 15), isSample: true },
      { businessId, type: 'expense', category: 'Marketing', description: 'Sample · Content production', amountCents: 360000, occurredAt: monthsAgo(1, 20), isSample: true },
      { businessId, type: 'expense', category: 'Payroll', description: 'Sample · Operations payroll', amountCents: 1210000, occurredAt: monthsAgo(1, 26), isSample: true },

      { businessId, type: 'revenue', category: 'Retainers', description: 'Sample · Core subscription invoices', amountCents: 3840000, occurredAt: monthsAgo(0, 6), isSample: true },
      { businessId, type: 'revenue', category: 'Projects', description: 'Sample · Onboarding setup fee', amountCents: 480000, occurredAt: monthsAgo(0, 9), isSample: true },
      { businessId, type: 'expense', category: 'Operations', description: 'Sample · Logistics & vendor fees', amountCents: 410000, occurredAt: monthsAgo(0, 7), isSample: true },
      { businessId, type: 'expense', category: 'Marketing', description: 'Sample · Launch campaign spend', amountCents: 510000, occurredAt: monthsAgo(0, 10), isSample: true },
    ]);

    await db.insert(tasks).values([
      {
        businessId,
        title: 'Follow up on Alder Studio proposal',
        description: 'Confirm project timeline and answer final billing questions.',
        assignee: 'Jordan',
        priority: 'high',
        status: 'in_progress',
        dueDate: monthsAgo(0, Math.min(today.getDate() + 2, 28)),
        recurrence: 'none',
        isSample: true,
      },
      {
        businessId,
        title: 'Reconcile monthly software renewals',
        description: 'Audit overlapping SaaS seats before the next billing cycle.',
        assignee: 'Sam',
        priority: 'medium',
        status: 'todo',
        dueDate: monthsAgo(0, Math.min(today.getDate() + 6, 28)),
        recurrence: 'monthly',
        isSample: true,
      },
      {
        businessId,
        title: 'Send weekly customer check-in digest',
        description: 'Summarize open support tickets and top conversion wins.',
        assignee: 'Elena',
        priority: 'low',
        status: 'todo',
        dueDate: monthsAgo(0, Math.min(today.getDate() + 4, 28)),
        recurrence: 'weekly',
        isSample: true,
      },
      {
        businessId,
        title: 'Launch Q4 referral offer email',
        description: 'Coordinate discount code setup and send to active accounts.',
        assignee: 'Jordan',
        priority: 'medium',
        status: 'done',
        dueDate: monthsAgo(0, Math.max(today.getDate() - 2, 1)),
        recurrence: 'none',
        isSample: true,
      },
    ]);

    await db.insert(tickets).values([
      {
        businessId,
        customerName: 'Nadia Patel',
        customerEmail: 'nadia@beaconretail.example',
        subject: 'Invoice copy needed for Q3 reconciliation',
        message: 'Hi team, could you resend the itemized receipt for our September payment so our bookkeeper can close the quarter?',
        aiDraftReply: '',
        status: 'open',
        priority: 'normal',
        isSample: true,
      },
      {
        businessId,
        customerName: 'Tomas Rivera',
        customerEmail: 'tomas@rivieracafe.example',
        subject: 'Order scheduling issue on Tuesday morning',
        message: 'We tried adjusting our recurring delivery window for next Tuesday but the confirmation page timed out. Can someone confirm?',
        aiDraftReply: '',
        status: 'escalated',
        priority: 'urgent',
        isSample: true,
      },
      {
        businessId,
        customerName: 'Claire Bennett',
        customerEmail: 'claire@brightpath.example',
        subject: 'Adding two new team members',
        message: 'We hired two coordinators and would like them added with task management access.',
        aiDraftReply: '',
        status: 'resolved',
        priority: 'low',
        isSample: true,
      },
    ]);

    await db.insert(campaigns).values([
      {
        businessId,
        channel: 'email',
        title: 'Customer Win-Back Check-In',
        goal: 'Re-engage quiet customers from the last 60 days',
        content: 'Subject: Quick check-in from our team\n\nHi there — we noticed it has been a while since your last order. If anything slowed you down, reply directly and we will help you pick right back up with a tailored setup.',
        status: 'draft',
        isSample: true,
      },
    ]);
  } catch (error) {
    wrapDbError('seedSampleBusinessData', error);
  }
}

export async function clearSampleBusinessData(businessId: number) {
  try {
    await Promise.all([
      db.delete(customers).where(and(eq(customers.businessId, businessId), eq(customers.isSample, true))),
      db.delete(transactions).where(and(eq(transactions.businessId, businessId), eq(transactions.isSample, true))),
      db.delete(tasks).where(and(eq(tasks.businessId, businessId), eq(tasks.isSample, true))),
      db.delete(tickets).where(and(eq(tickets.businessId, businessId), eq(tickets.isSample, true))),
      db.delete(campaigns).where(and(eq(campaigns.businessId, businessId), eq(campaigns.isSample, true))),
    ]);
  } catch (error) {
    wrapDbError('clearSampleBusinessData', error);
  }
}

export async function getBusinessAiHistory(businessId: number) {
  try {
    const rows = await db
      .select()
      .from(aiMessages)
      .where(eq(aiMessages.businessId, businessId))
      .orderBy(asc(aiMessages.createdAt))
      .limit(40);
    return rows.map((row) => {
      let citations: unknown[] = [];
      let researchMeta: Record<string, unknown> | null = null;
      try {
        const parsedC = JSON.parse(row.citationsJson || '[]');
        if (Array.isArray(parsedC)) citations = parsedC;
      } catch {
        citations = [];
      }
      try {
        const parsedM = JSON.parse(row.researchMetaJson || '{}');
        if (parsedM && typeof parsedM === 'object' && Object.keys(parsedM).length > 0) {
          researchMeta = parsedM as Record<string, unknown>;
        }
      } catch {
        researchMeta = null;
      }
      return {
        ...row,
        citations,
        researchMeta,
      };
    });
  } catch (error) {
    wrapDbError('getBusinessAiHistory', error);
  }
}

export async function getCustomerRows(businessId: number) {
  try {
    return await db
      .select()
      .from(customers)
      .where(eq(customers.businessId, businessId))
      .orderBy(desc(customers.id));
  } catch (error) {
    wrapDbError('getCustomerRows', error);
  }
}

export async function getTransactionRows(businessId: number) {
  try {
    return await db
      .select()
      .from(transactions)
      .where(eq(transactions.businessId, businessId))
      .orderBy(desc(transactions.occurredAt), desc(transactions.id));
  } catch (error) {
    wrapDbError('getTransactionRows', error);
  }
}

export async function getTaskRows(businessId: number) {
  try {
    return await db
      .select()
      .from(tasks)
      .where(eq(tasks.businessId, businessId))
      .orderBy(desc(tasks.id));
  } catch (error) {
    wrapDbError('getTaskRows', error);
  }
}

export async function getTicketRows(businessId: number) {
  try {
    return await db
      .select()
      .from(tickets)
      .where(eq(tickets.businessId, businessId))
      .orderBy(desc(tickets.id));
  } catch (error) {
    wrapDbError('getTicketRows', error);
  }
}

export async function getCampaignRows(businessId: number) {
  try {
    return await db
      .select()
      .from(campaigns)
      .where(eq(campaigns.businessId, businessId))
      .orderBy(desc(campaigns.id));
  } catch (error) {
    wrapDbError('getCampaignRows', error);
  }
}
