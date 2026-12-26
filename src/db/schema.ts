import {
  boolean,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    displayName: text('display_name').notNull().default(''),
    photoUrl: text('photo_url').notNull().default(''),
    role: text('role').notNull().default('user'), // 'user' | 'admin'
    emailVerified: boolean('email_verified').notNull().default(false),
    accountStatus: text('account_status').notNull().default('active'), // 'active' | 'suspended'
    country: text('country').notNull().default(''),
    authProvider: text('auth_provider').notNull().default('google.com'), // 'google.com' | 'password'
    onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
    activeBusinessId: integer('active_business_id'),
    lastLoginAt: timestamp('last_login_at').defaultNow(),
    lastActiveAt: timestamp('last_active_at').defaultNow(),
    mfaEnabled: boolean('mfa_enabled').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('users_email_idx').on(table.email),
    index('users_account_status_idx').on(table.accountStatus),
    index('users_created_at_idx').on(table.createdAt),
    index('users_country_idx').on(table.country),
  ],
);

export const userLoginHistory = pgTable(
  'user_login_history',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    provider: text('provider').notNull().default('google.com'),
    eventType: text('event_type').notNull().default('login'), // 'register' | 'login' | 'email_verified'
    ipAddress: text('ip_address').notNull().default(''),
    userAgent: text('user_agent').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('user_login_history_user_id_idx').on(table.userId),
    index('user_login_history_created_at_idx').on(table.createdAt),
  ],
);

export const businesses = pgTable('businesses', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  industry: text('industry').notNull().default('General Business'),
  currency: text('currency').notNull().default('USD'),
  country: text('country').notNull().default('United States'),
  planTier: text('plan_tier').notNull().default('starter'), // 'starter' | 'growth' | 'business'
  accountStatus: text('account_status').notNull().default('active'), // 'active' | 'suspended'
  subscriptionStatus: text('subscription_status').notNull().default('trial'), // 'trial' | 'active' | 'expired_trial' | 'cancelled' | 'past_due'
  trialEndsAt: timestamp('trial_ends_at'),
  onboardingStep: integer('onboarding_step').notNull().default(1),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const customers = pgTable('customers', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  company: text('company').notNull().default(''),
  email: text('email').notNull().default(''),
  phone: text('phone').notNull().default(''),
  stage: text('stage').notNull().default('lead'), // 'lead' | 'contacted' | 'proposal' | 'won' | 'lost'
  estimatedValueCents: integer('estimated_value_cents').notNull().default(0),
  lastInteraction: text('last_interaction').notNull().default(''),
  followUpDate: text('follow_up_date').notNull().default(''),
  notes: text('notes').notNull().default(''),
  isSample: boolean('is_sample').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const transactions = pgTable('transactions', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  type: text('type').notNull(), // 'revenue' | 'expense'
  category: text('category').notNull(),
  description: text('description').notNull(),
  amountCents: integer('amount_cents').notNull(),
  occurredAt: text('occurred_at').notNull(), // YYYY-MM-DD
  isSample: boolean('is_sample').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const tasks = pgTable('tasks', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  assignee: text('assignee').notNull().default('Unassigned'),
  priority: text('priority').notNull().default('medium'), // 'low' | 'medium' | 'high'
  status: text('status').notNull().default('todo'), // 'todo' | 'in_progress' | 'done'
  dueDate: text('due_date').notNull().default(''),
  recurrence: text('recurrence').notNull().default('none'), // 'none' | 'weekly' | 'monthly'
  isSample: boolean('is_sample').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const tickets = pgTable('tickets', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  customerName: text('customer_name').notNull(),
  customerEmail: text('customer_email').notNull().default(''),
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  aiDraftReply: text('ai_draft_reply').notNull().default(''),
  status: text('status').notNull().default('open'), // 'open' | 'pending' | 'escalated' | 'resolved'
  priority: text('priority').notNull().default('normal'), // 'low' | 'normal' | 'urgent'
  isSample: boolean('is_sample').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const campaigns = pgTable('campaigns', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  channel: text('channel').notNull(), // 'social' | 'email' | 'ad' | 'promo'
  title: text('title').notNull(),
  goal: text('goal').notNull().default(''),
  content: text('content').notNull(),
  status: text('status').notNull().default('draft'), // 'draft' | 'scheduled' | 'published'
  isSample: boolean('is_sample').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const aiMessages = pgTable('ai_messages', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  role: text('role').notNull(), // 'user' | 'assistant'
  content: text('content').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const aiUsageLogs = pgTable('ai_usage_logs', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  feature: text('feature').notNull(), // 'assistant' | 'marketing' | 'support' | 'finance'
  monthKey: text('month_key').notNull(), // YYYY-MM
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const pricingPlans = pgTable('pricing_plans', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(), // 'starter' | 'growth' | 'business'
  name: text('name').notNull(),
  audience: text('audience').notNull(),
  description: text('description').notNull(),
  monthlyPriceCents: integer('monthly_price_cents').notNull(),
  annualPriceCents: integer('annual_price_cents').notNull(),
  aiMonthlyLimit: integer('ai_monthly_limit').notNull(),
  featuresJson: text('features_json').notNull(),
  highlighted: boolean('highlighted').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ---------------------------------------------------------------------------
// Enterprise Super Admin Tables
// ---------------------------------------------------------------------------

export const billingEvents = pgTable('billing_events', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id').references(() => businesses.id, { onDelete: 'set null' }),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  provider: text('provider').notNull().default('manual'), // 'stripe' | 'razorpay' | 'manual'
  eventType: text('event_type').notNull(), // 'payment_succeeded' | 'payment_failed' | 'refund' | 'upgrade' | 'downgrade' | 'cancellation' | 'trial_started' | 'trial_expired'
  settlementStatus: text('settlement_status').notNull().default('pending'), // 'collected' | 'pending' | 'failed' | 'refunded'
  planTier: text('plan_tier').notNull().default('starter'),
  amountCents: integer('amount_cents').notNull().default(0),
  currency: text('currency').notNull().default('USD'),
  externalRef: text('external_ref').notNull().default(''),
  note: text('note').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const coupons = pgTable('coupons', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  description: text('description').notNull().default(''),
  discountType: text('discount_type').notNull().default('percent'), // 'percent' | 'fixed'
  discountValue: integer('discount_value').notNull(), // percent (1-100) or cents
  maxRedemptions: integer('max_redemptions'),
  redemptionsCount: integer('redemptions_count').notNull().default(0),
  active: boolean('active').notNull().default(true),
  expiresAt: text('expires_at').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const cmsSections = pgTable('cms_sections', {
  id: serial('id').primaryKey(),
  sectionKey: text('section_key').notNull().unique(),
  title: text('title').notNull(),
  draftJson: text('draft_json').notNull(),
  publishedJson: text('published_json').notNull(),
  isPublished: boolean('is_published').notNull().default(true),
  updatedBy: text('updated_by').notNull().default('system'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  publishedAt: timestamp('published_at'),
});

export const cmsVersions = pgTable('cms_versions', {
  id: serial('id').primaryKey(),
  sectionKey: text('section_key').notNull(),
  versionNumber: integer('version_number').notNull(),
  snapshotJson: text('snapshot_json').notNull(),
  note: text('note').notNull().default(''),
  createdBy: text('created_by').notNull().default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const platformSettings = pgTable('platform_settings', {
  id: serial('id').primaryKey(),
  settingKey: text('setting_key').notNull().unique(),
  valueJson: text('value_json').notNull(),
  updatedBy: text('updated_by').notNull().default('system'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const adminNotifications = pgTable('admin_notifications', {
  id: serial('id').primaryKey(),
  severity: text('severity').notNull().default('info'), // 'info' | 'warning' | 'critical'
  category: text('category').notNull().default('system'), // 'registration' | 'billing' | 'trial' | 'error' | 'security' | 'support' | 'system'
  title: text('title').notNull(),
  message: text('message').notNull(),
  relatedEntityType: text('related_entity_type').notNull().default(''),
  relatedEntityId: text('related_entity_id').notNull().default(''),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorUid: text('actor_uid').notNull().default('system'),
  actorEmail: text('actor_email').notNull().default('system'),
  actorType: text('actor_type').notNull().default('admin'), // 'admin' | 'oscar_ai' | 'system'
  action: text('action').notNull(),
  targetType: text('target_type').notNull().default(''),
  targetId: text('target_id').notNull().default(''),
  detailsJson: text('details_json').notNull().default('{}'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const platformErrors = pgTable('platform_errors', {
  id: serial('id').primaryKey(),
  route: text('route').notNull(),
  method: text('method').notNull().default('GET'),
  statusCode: integer('status_code').notNull().default(500),
  message: text('message').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const oscarMessages = pgTable('oscar_messages', {
  id: serial('id').primaryKey(),
  adminUserId: integer('admin_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  role: text('role').notNull(), // 'user' | 'assistant'
  content: text('content').notNull(),
  toolActionsJson: text('tool_actions_json').notNull().default('[]'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ---------------------------------------------------------------------------
// Savings & Investments Tables
// ---------------------------------------------------------------------------

export const savingsGoals = pgTable('savings_goals', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  category: text('category').notNull().default('emergency'), // 'emergency' | 'tax' | 'fixed_deposit' | 'sip_mutual_fund' | 'bonds' | 'equipment' | 'expansion' | 'other'
  targetAmountCents: integer('target_amount_cents').notNull(),
  currentAmountCents: integer('current_amount_cents').notNull().default(0),
  monthlyContributionCents: integer('monthly_contribution_cents').notNull().default(0),
  expectedReturnBps: integer('expected_return_bps').notNull().default(600), // 600 = 6.00% annual return
  targetDate: text('target_date').notNull().default(''),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const investmentPlans = pgTable('investment_plans', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  monthlyAmountCents: integer('monthly_amount_cents').notNull(),
  riskProfile: text('risk_profile').notNull().default('balanced'), // 'conservative' | 'balanced' | 'growth'
  horizonMonths: integer('horizon_months').notNull().default(36),
  goalSummary: text('goal_summary').notNull().default(''),
  language: text('language').notNull().default('en-US'),
  planJson: text('plan_json').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ---------------------------------------------------------------------------
// Founder Contact & Private Super Admin Inbox Tables
// ---------------------------------------------------------------------------

export const founderInquiries = pgTable('founder_inquiries', {
  id: serial('id').primaryKey(),
  referenceCode: text('reference_code').notNull().unique(),
  fullName: text('full_name').notNull(),
  email: text('email').notNull(),
  companyName: text('company_name').notNull().default(''),
  country: text('country').notNull(),
  inquiryType: text('inquiry_type').notNull(), // 'general' | 'partnership' | 'enterprise' | 'feedback' | 'technical' | 'investment' | 'media' | 'other'
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  status: text('status').notNull().default('new'), // 'new' | 'in_progress' | 'replied' | 'resolved' | 'archived'
  isRead: boolean('is_read').notNull().default(false),
  isImportant: boolean('is_important').notNull().default(false),
  privateNotes: text('private_notes').notNull().default(''),
  founderEmailStatus: text('founder_email_status').notNull().default('not_configured'), // 'sent' | 'not_configured' | 'failed'
  confirmationEmailStatus: text('confirmation_email_status').notNull().default('not_configured'), // 'sent' | 'not_configured' | 'failed'
  repliedAt: timestamp('replied_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const founderInquiryReplies = pgTable('founder_inquiry_replies', {
  id: serial('id').primaryKey(),
  inquiryId: integer('inquiry_id')
    .references(() => founderInquiries.id, { onDelete: 'cascade' })
    .notNull(),
  adminEmail: text('admin_email').notNull(),
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  deliveryStatus: text('delivery_status').notNull().default('not_configured'), // 'sent' | 'not_configured' | 'failed'
  deliveryNote: text('delivery_note').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
