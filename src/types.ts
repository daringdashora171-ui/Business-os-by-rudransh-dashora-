export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string;
  role: 'user' | 'admin';
  emailVerified?: boolean;
  accountStatus?: 'active' | 'suspended';
  country?: string;
  authProvider?: string;
  onboardingCompleted?: boolean;
  lastLoginAt?: string | null;
  lastActiveAt?: string | null;
  createdAt?: string;
  activeBusinessId: number | null;
}

export interface Business {
  id: number;
  userId: number;
  name: string;
  industry: string;
  currency: string;
  country: string;
  planTier: 'starter' | 'growth' | 'business';
  accountStatus: 'active' | 'suspended';
  subscriptionStatus: 'trial' | 'active' | 'expired_trial' | 'cancelled' | 'past_due';
  trialEndsAt: string | null;
  onboardingStep: number;
  createdAt: string;
}

export interface PricingPlan {
  id: number;
  slug: 'starter' | 'growth' | 'business';
  name: string;
  audience: string;
  description: string;
  monthlyPriceCents: number;
  annualPriceCents: number;
  aiMonthlyLimit: number;
  features: string[];
  highlighted: boolean;
  sortOrder: number;
}

export interface CustomerRecord {
  id: number;
  businessId: number;
  name: string;
  company: string;
  email: string;
  phone: string;
  stage: 'lead' | 'contacted' | 'proposal' | 'won' | 'lost';
  estimatedValueCents: number;
  lastInteraction: string;
  followUpDate: string;
  notes: string;
  isSample: boolean;
  createdAt: string;
}

export interface TransactionRecord {
  id: number;
  businessId: number;
  type: 'revenue' | 'expense';
  category: string;
  description: string;
  amountCents: number;
  occurredAt: string;
  isSample: boolean;
  createdAt: string;
}

export interface TaskRecord {
  id: number;
  businessId: number;
  title: string;
  description: string;
  assignee: string;
  priority: 'low' | 'medium' | 'high';
  status: 'todo' | 'in_progress' | 'done';
  dueDate: string;
  recurrence: 'none' | 'weekly' | 'monthly';
  isSample: boolean;
  createdAt: string;
}

export interface TicketRecord {
  id: number;
  businessId: number;
  customerName: string;
  customerEmail: string;
  subject: string;
  message: string;
  aiDraftReply: string;
  status: 'open' | 'pending' | 'escalated' | 'resolved';
  priority: 'low' | 'normal' | 'urgent';
  isSample: boolean;
  createdAt: string;
}

export interface CampaignRecord {
  id: number;
  businessId: number;
  channel: 'social' | 'email' | 'ad' | 'promo';
  title: string;
  goal: string;
  content: string;
  status: 'draft' | 'scheduled' | 'published';
  isSample: boolean;
  createdAt: string;
}

export interface AiChatMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  citations?: ResearchCitation[];
  researchMeta?: ResearchMeta | null;
  createdAt: string;
}

export interface OverviewPayload {
  metrics: {
    totalRevenueCents: number;
    totalExpenseCents: number;
    netProfitCents: number;
    profitMargin: number;
    customerCount: number;
    wonCount: number;
    conversionRate: number;
    pipelineValueCents: number;
    pendingTasks: number;
    completedTasks: number;
    openTickets: number;
    escalatedTickets: number;
    campaignCount: number;
    aiUsedThisMonth: number;
    monthKey: string;
  };
  hasSampleData: boolean;
  monthlySeries: Array<{ month: string; revenue: number; expenses: number }>;
  expenseBreakdown: Array<{ category: string; amount: number }>;
  pipelineByStage: Array<{ stage: string; count: number; valueCents: number }>;
  upcomingTasks: TaskRecord[];
  recentTickets: TicketRecord[];
}

export interface DemoAnalysisOutput {
  problemAnalysis: string;
  possibleCauses: string[];
  recommendedActions: string[];
  marketingIdeas: string[];
  metricsToMonitor: string[];
}

export type DashboardSection =
  | 'overview'
  | 'assistant'
  | 'crm'
  | 'marketing'
  | 'finance'
  | 'investments'
  | 'analytics'
  | 'tasks'
  | 'support'
  | 'settings';

export type SavingsGoalCategory =
  | 'emergency'
  | 'tax'
  | 'fixed_deposit'
  | 'sip_mutual_fund'
  | 'bonds'
  | 'equipment'
  | 'expansion'
  | 'other';

export interface SavingsGoalRecord {
  id: number;
  businessId: number;
  name: string;
  category: SavingsGoalCategory;
  targetAmountCents: number;
  currentAmountCents: number;
  monthlyContributionCents: number;
  expectedReturnBps: number;
  targetDate: string;
  notes: string;
  createdAt: string;
}

export interface InvestmentPlanAllocation {
  bucket: string;
  percentage: number;
  monthlyAmount: number;
  suggestedVehicles: string[];
  expectedAnnualReturnPct: number;
  riskLevel: 'Low' | 'Moderate' | 'High';
  rationale: string;
}

export interface InvestmentPlanData {
  title: string;
  summary: string;
  emergencyFundAdvice: string;
  allocations: InvestmentPlanAllocation[];
  actionSteps: string[];
  keyRisks: string[];
  disclaimer: string;
}

export interface InvestmentPlanRecord {
  id: number;
  businessId: number;
  monthlyAmountCents: number;
  riskProfile: 'conservative' | 'balanced' | 'growth';
  horizonMonths: number;
  goalSummary: string;
  language: 'en-US' | 'hi-IN';
  plan: InvestmentPlanData;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Super Admin & OSCAR Types
// ---------------------------------------------------------------------------

export type AdminSection =
  | 'overview'
  | 'users'
  | 'oscar'
  | 'research'
  | 'founder_inbox'
  | 'businesses'
  | 'billing'
  | 'cms'
  | 'notifications'
  | 'settings'
  | 'security';

export interface AdminUserSummary {
  totalUsers: number;
  newToday: number;
  newWeek: number;
  newMonth: number;
  activeUsers: number;
  verifiedUsers: number;
  unverifiedUsers: number;
  trialUsers: number;
  paidSubscribers: number;
  suspendedAccounts: number;
}

export interface AdminUserRow {
  id: number;
  uid: string;
  displayName: string;
  email: string;
  photoUrl: string;
  role: 'user' | 'admin';
  accountStatus: 'active' | 'suspended';
  emailVerified: boolean;
  authProvider: string;
  country: string;
  onboardingCompleted: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  lastActiveAt: string | null;
  primaryBusinessId: number | null;
  primaryBusinessName: string;
  organizationCount: number;
  planTier: 'starter' | 'growth' | 'business';
  subscriptionStatus: 'trial' | 'active' | 'expired_trial' | 'cancelled' | 'past_due';
  trialEndsAt: string | null;
}

export interface AdminUsersPayload {
  summary: AdminUserSummary;
  users: AdminUserRow[];
  countries: string[];
}

export interface AdminUserDetail {
  user: AdminUserRow;
  businesses: Array<{
    id: number;
    name: string;
    industry: string;
    country: string;
    currency: string;
    planTier: string;
    accountStatus: string;
    subscriptionStatus: string;
    trialEndsAt: string | null;
    onboardingStep: number;
    createdAt: string;
  }>;
  loginHistory: Array<{
    id: number;
    provider: string;
    eventType: string;
    ipAddress: string;
    userAgent: string;
    createdAt: string;
  }>;
  usage: {
    aiRequestsTotal: number;
    aiRequestsThisMonth: number;
    customersCount: number;
    transactionsCount: number;
    tasksCount: number;
    campaignsCount: number;
    ticketsCount: number;
  };
  supportHistory: Array<{
    id: number;
    businessId: number;
    businessName: string;
    customerName: string;
    subject: string;
    status: string;
    priority: string;
    createdAt: string;
  }>;
  auditRecords: Array<{
    id: number;
    actorEmail: string;
    actorType: string;
    action: string;
    detailsJson: string;
    createdAt: string;
  }>;
}

export interface AdminOverviewPayload {
  kpis: {
    totalUsers: number;
    totalBusinesses: number;
    activeBusinesses: number;
    suspendedBusinesses: number;
    registrationsToday: number;
    registrationsWeek: number;
    registrationsMonth: number;
    activeSubscriptions: number;
    trialUsers: number;
    expiredTrials: number;
    cancelledSubscriptions: number;
    pastDueSubscriptions: number;
    mrrCents: number;
    arrCents: number;
    collectedRevenueCents: number;
    collectedThisWeekCents: number;
    collectedThisMonthCents: number;
    pendingRevenueCents: number;
    failedPaymentsCount: number;
    failedPaymentsCents: number;
    refundsCount: number;
    refundsCents: number;
    conversionRate: number;
    churnRate: number;
    aiRequestsThisMonth: number;
    errorsLast24h: number;
    unreadNotifications: number;
    unreadFounderInquiries?: number;
  };
  registrationSeries: Array<{ date: string; users: number; businesses: number }>;
  planDistribution: Array<{ plan: string; count: number; mrrDollars: number }>;
  featureUsage: Array<{ feature: string; records: number }>;
  countryDistribution: Array<{ country: string; count: number }>;
  topBusinesses: Array<{
    id: number;
    name: string;
    industry: string;
    country: string;
    planTier: string;
    subscriptionStatus: string;
    activityCount: number;
  }>;
  recentActivity: AuditLogEntry[];
  recentBillingEvents: BillingEventRecord[];
  recentErrors: PlatformErrorRecord[];
  health: {
    status: 'healthy' | 'degraded';
    databaseLatencyMs: number;
    uptimeSeconds: number;
    memoryUsedMb: number;
    aiConfigured: boolean;
    stripeConfigured: boolean;
    razorpayConfigured: boolean;
    checkedAt: string;
  };
}

export interface AdminBusinessRow extends Business {
  ownerEmail: string;
  ownerName: string;
  customerCount: number;
  transactionCount: number;
  taskCount: number;
  ticketCount: number;
  campaignCount: number;
  aiUsedThisMonth: number;
}

export interface AdminBusinessDetail {
  business: AdminBusinessRow;
  recentAuditLogs: AuditLogEntry[];
  billingEvents: BillingEventRecord[];
  supportTickets: TicketRecord[];
  usageSummary: {
    customers: number;
    transactions: number;
    tasks: number;
    tickets: number;
    campaigns: number;
    aiUsedThisMonth: number;
  };
  teamMembers: Array<{ name: string; role: string; email: string }>;
}

export interface BillingEventRecord {
  id: number;
  businessId: number | null;
  businessName?: string | null;
  userId: number | null;
  provider: string;
  eventType: string;
  settlementStatus: 'collected' | 'pending' | 'failed' | 'refunded';
  planTier: string;
  amountCents: number;
  currency: string;
  externalRef: string;
  note: string;
  createdAt: string;
}

export interface CouponRecord {
  id: number;
  code: string;
  description: string;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  maxRedemptions: number | null;
  redemptionsCount: number;
  active: boolean;
  expiresAt: string;
  createdAt: string;
}

export interface CmsSectionRecord {
  id: number;
  sectionKey: string;
  title: string;
  draft: Record<string, unknown>;
  published: Record<string, unknown>;
  isPublished: boolean;
  updatedBy: string;
  updatedAt: string;
  publishedAt: string | null;
  hasUnpublishedChanges: boolean;
}

export interface CmsVersionRecord {
  id: number;
  sectionKey: string;
  versionNumber: number;
  snapshot: Record<string, unknown>;
  note: string;
  createdBy: string;
  createdAt: string;
}

export interface AdminNotificationRecord {
  id: number;
  severity: 'info' | 'warning' | 'critical';
  category: string;
  title: string;
  message: string;
  relatedEntityType: string;
  relatedEntityId: string;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLogEntry {
  id: number;
  actorUid: string;
  actorEmail: string;
  actorType: 'admin' | 'oscar_ai' | 'system';
  action: string;
  targetType: string;
  targetId: string;
  detailsJson: string;
  createdAt: string;
}

export interface PlatformErrorRecord {
  id: number;
  route: string;
  method: string;
  statusCode: number;
  message: string;
  createdAt: string;
}

export interface PlatformSettingsMap {
  platformName: string;
  tagline: string;
  defaultLanguage: string;
  supportedCurrencies: string[];
  defaultTheme: 'light' | 'dark';
  trialDurationDays: number;
  maintenanceMode: boolean;
  supportEmail: string;
  founderEmail?: string;
  emailFromName: string;
  emailNotificationsEnabled: boolean;
  founderEmailNotificationsEnabled?: boolean;
  billingAlertsEnabled: boolean;
  errorAlertsEnabled: boolean;
  securityAlertsEnabled: boolean;
  featureFlags: {
    aiAssistant: boolean;
    marketingStudio: boolean;
    financeModule: boolean;
    supportAutomation: boolean;
    publicDemo: boolean;
    signupsOpen: boolean;
  };
  aiDefaultModel: string;
  aiRateLimitPerHour: number;
}

export interface OscarPendingAction {
  id: string;
  type: 'change_business_plan' | 'suspend_business' | 'reactivate_business' | 'extend_trial';
  label: string;
  summary: string;
  payload: Record<string, unknown>;
}

export interface OscarToolEvent {
  name: string;
  status: 'executed' | 'pending_confirmation';
  summary?: string;
}

export interface OscarChatMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  toolActions: OscarToolEvent[];
  pendingAction?: OscarPendingAction | null;
  navigateTo?: AdminSection | null;
  citations?: ResearchCitation[];
  researchMeta?: ResearchMeta | null;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Founder Contact & Private Super Admin Inbox Types
// ---------------------------------------------------------------------------

export type FounderInquiryType =
  | 'general'
  | 'partnership'
  | 'enterprise'
  | 'feedback'
  | 'technical'
  | 'investment'
  | 'media'
  | 'other';

export type FounderInquiryStatus =
  | 'new'
  | 'in_progress'
  | 'replied'
  | 'resolved'
  | 'archived';

export interface FounderInquiryReplyRecord {
  id: number;
  inquiryId: number;
  adminEmail: string;
  subject: string;
  message: string;
  deliveryStatus: 'sent' | 'not_configured' | 'failed';
  deliveryNote: string;
  createdAt: string;
}

export interface FounderInquiryRecord {
  id: number;
  referenceCode: string;
  fullName: string;
  email: string;
  companyName: string;
  country: string;
  inquiryType: FounderInquiryType;
  subject: string;
  message: string;
  status: FounderInquiryStatus;
  isRead: boolean;
  isImportant: boolean;
  privateNotes: string;
  founderEmailStatus: 'sent' | 'not_configured' | 'failed';
  confirmationEmailStatus: 'sent' | 'not_configured' | 'failed';
  repliedAt: string | null;
  createdAt: string;
  updatedAt: string;
  replies?: FounderInquiryReplyRecord[];
}

export interface FounderInquiryStats {
  total: number;
  unread: number;
  important: number;
  newCount: number;
  inProgressCount: number;
  repliedCount: number;
  resolvedCount: number;
  archivedCount: number;
}

export interface FounderSocialLink {
  platform: string;
  label: string;
  url: string;
}

export interface FounderProfileCms {
  heading?: string;
  description?: string;
  founderName?: string;
  founderRole?: string;
  intro?: string;
  vision?: string;
  responseNote?: string;
  socialLinks?: FounderSocialLink[];
}

// ---------------------------------------------------------------------------
// Global Expert Knowledge & Live Internet Research Engine Types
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

export interface KnowledgeSourceRecord {
  id: number;
  name: string;
  domain: string;
  baseUrl: string;
  jurisdiction: string;
  category: string;
  authorityTier: string;
  description: string;
  enabled: boolean;
  checkFrequencyHours: number;
  lastCheckedAt: string | null;
  lastUpdateStatus: string;
  lastError: string;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeDocumentRecord {
  id: number;
  scope: 'global' | 'business';
  businessId: number | null;
  uploadedByUserId: number | null;
  title: string;
  domain: KnowledgeDomain;
  jurisdiction: string;
  sourceName: string;
  sourceUrl: string;
  publicationDate: string;
  effectiveDate: string;
  versionNumber: number;
  parentDocumentId: number | null;
  isLatest: boolean;
  status: string;
  mimeType: string;
  rawSizeBytes: number;
  summary: string;
  chunkCount: number;
  errorMessage: string;
  licenseNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeUpdateLogRecord {
  id: number;
  sourceId: number | null;
  sourceName: string;
  jurisdiction: string;
  status: 'checked_no_change' | 'update_detected' | 'failed';
  summary: string;
  detectedTitle: string;
  detectedUrl: string;
  publicationDate: string;
  createdAt: string;
}

export interface ResearchSessionRecord {
  id: number;
  scope: 'business' | 'admin';
  businessId: number | null;
  userId: number | null;
  query: string;
  domain: string;
  jurisdiction: string;
  modelUsed: string;
  searchProvider: string;
  usedLiveSearch: boolean;
  cacheHit: boolean;
  citationsCount: number;
  sources: ResearchCitation[];
  confidenceLevel: string;
  latencyMs: number;
  estimatedTokens: number;
  status: string;
  errorMessage: string;
  researchDate: string;
  createdAt: string;
}

export interface ResearchProviderStatus {
  geminiConfigured: boolean;
  googleSearchGrounding: boolean;
  embeddingsConfigured: boolean;
  tavilyConfigured: boolean;
  braveSearchConfigured: boolean;
}

export interface AdminResearchOverviewPayload {
  config: ResearchConfigMap;
  providers: ResearchProviderStatus;
  metrics: {
    totalQueries: number;
    successfulQueries: number;
    failedQueries: number;
    cacheHits: number;
    cacheHitRatePct: number;
    citationCoveragePct: number;
    avgLatencyMs: number;
    estimatedTokensTotal: number;
    estimatedCostUsd: number;
    approvedSourcesCount: number;
    enabledSourcesCount: number;
    documentsCount: number;
    globalDocumentsCount: number;
    businessDocumentsCount: number;
    chunksCount: number;
    activeCacheEntries: number;
    updatesDetectedCount: number;
    lastUpdateCheckAt: string | null;
  };
  domainBreakdown: Array<{ domain: string; count: number }>;
  recentErrors: Array<{ id: number; query: string; errorMessage: string; createdAt: string }>;
}

export interface FinancialCalcResult {
  analysisType: string;
  currency: string;
  results: Record<string, unknown>;
  formulas: Array<{ metric: string; formula: string }>;
  steps: string[];
  assumptions: string[];
  warnings: string[];
  disclaimer: string;
}


