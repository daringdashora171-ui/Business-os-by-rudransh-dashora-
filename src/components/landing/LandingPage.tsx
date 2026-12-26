import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BarChart3,
  Bot,
  Check,
  ChevronDown,
  Headphones,
  Layers,
  ListChecks,
  Megaphone,
  Menu,
  Shield,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { Button, SafeImage } from '../ui/primitives';
import { HeroPreview } from './HeroPreview';
import { InteractiveAiDemo } from './InteractiveAiDemo';
import { FounderContactSection } from './FounderContactSection';
import { cn, formatCurrency } from '../../lib/utils';
import type { DashboardSection, FounderProfileCms, PricingPlan } from '../../types';

export interface PublicCmsPayload {
  sections: Record<string, Record<string, unknown>>;
  platform?: {
    platformName?: string;
    tagline?: string;
    maintenanceMode?: boolean;
    supportEmail?: string;
  };
}

function sanitizeHref(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s || /^(javascript|data|vbscript):/i.test(s)) return '#';
  return s;
}

const PROBLEMS = [
  'Too many disconnected software subscriptions',
  'Manual customer follow-ups and reminders',
  'Lost leads and missed sales opportunities',
  'Poor day-to-day financial visibility',
  'Repetitive administrative busywork',
  'Unorganized operations across teams',
  'Difficulty understanding what drives performance',
];

const MODULES: Array<{
  id: DashboardSection;
  title: string;
  eyebrow: string;
  description: string;
  highlights: string[];
  icon: React.ComponentType<{ className?: string }>;
  note?: string;
  wide?: boolean;
}> = [
  {
    id: 'assistant',
    eyebrow: '01. Intelligence',
    title: 'AI Business Assistant',
    description:
      'A context-aware assistant that reads your live workspace totals to help diagnose bottlenecks, draft replies, and plan practical next steps.',
    highlights: [
      'Analyze revenue and pipeline performance',
      'Draft customer responses & reports',
      'Plan marketing campaigns & workflows',
      'Identify operational bottlenecks early',
    ],
    icon: Bot,
    wide: true,
  },
  {
    id: 'crm',
    eyebrow: '02. Customers',
    title: 'CRM & Pipeline Management',
    description:
      'Keep every customer profile, lead stage, interaction note, and follow-up date organized in one searchable directory.',
    highlights: [
      'Lead tracking & stage visualization',
      'Contact profiles & interaction history',
      'Follow-up reminders & estimated deal value',
    ],
    icon: Users,
  },
  {
    id: 'marketing',
    eyebrow: '03. Acquisition',
    title: 'Smart Marketing Studio',
    description:
      'Generate crisp social captions, email drafts, ad copy, and promotional campaign plans tailored to your business and audience.',
    highlights: [
      'Social media captions & ad drafts',
      'Email marketing campaigns',
      'Saved campaign library with status tracking',
    ],
    icon: Megaphone,
  },
  {
    id: 'finance',
    eyebrow: '04. Cash Flow',
    title: 'Finance & Expense Management',
    description:
      'Log revenue and expenses, categorize spending, monitor profit margins, and review automated expense summaries.',
    highlights: [
      'Categorized ledger & P&L summaries',
      'Monthly cash flow visibility',
      'Expense anomaly pattern estimates',
    ],
    note: 'AI-generated financial insights are clearly labeled as estimates, not guaranteed financial or accounting advice.',
    icon: Wallet,
  },
  {
    id: 'analytics',
    eyebrow: '05. Performance',
    title: 'Business Analytics',
    description:
      'Track conversion rates, pipeline distribution, expense breakdowns, and monthly trends with downloadable CSV reports.',
    highlights: [
      'Revenue & expense trend charts',
      'Sales conversion & KPI tracking',
      'One-click CSV report exports',
    ],
    icon: BarChart3,
  },
  {
    id: 'tasks',
    eyebrow: '06. Execution',
    title: 'Task & Team Management',
    description:
      'Assign work, set priorities and deadlines, manage weekly or monthly recurring routines, and track progress clearly.',
    highlights: [
      'Task ownership & due date tracking',
      'Recurring weekly & monthly workflows',
      'Priority filtering & status progression',
    ],
    icon: ListChecks,
  },
  {
    id: 'support',
    eyebrow: '07. Retention',
    title: 'Customer Support Automation',
    description:
      'Manage incoming tickets, draft calm AI reply suggestions with selectable tone, and escalate urgent issues to your team.',
    highlights: [
      'Structured ticket queue & triage',
      'AI-drafted customer replies',
      'One-click escalation to human support',
    ],
    icon: Headphones,
  },
];

const SECURITY_PILLARS = [
  {
    title: 'Verified authentication',
    description: 'Sign in with Google through Firebase Authentication using short-lived verified session tokens on every API call.',
  },
  {
    title: 'Workspace-scoped access',
    description: 'Every customer, transaction, task, ticket, and conversation query is strictly filtered to the authenticated owner.',
  },
  {
    title: 'Server-side AI keys',
    description: 'Gemini API requests run exclusively on the backend server. Provider credentials are never sent to browser bundles.',
  },
  {
    title: 'Account deletion control',
    description: 'Delete your workspace profile and cascading business records directly from Settings whenever you choose.',
  },
  {
    title: 'Transparent AI limits',
    description: 'AI usage counts are metered per billing tier, and financial observations are labeled as estimates rather than guaranteed advice.',
  },
  {
    title: 'No invented proof',
    description: 'We do not display fabricated customer logos, synthetic testimonials, or unverified security certifications.',
  },
];

const FAQS = [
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
    a: 'No. BusinessOS helps you track day-to-day revenue, expenses, and operational margins alongside AI-generated estimates. For formal tax filings, statutory audits, or payroll compliance, consult a certified accountant or dedicated accounting platform.',
  },
  {
    q: 'How does the AI assistant work?',
    a: 'Your requests are routed securely through our backend server to the Google Gemini API. Inside the dashboard, the assistant reads summarized workspace metrics (never sharing data across accounts) to provide grounded, practical suggestions.',
  },
  {
    q: 'Is my business data secure?',
    a: 'Protected routes require verified Firebase ID tokens, database queries are parameterized and scoped to your user ID, and sensitive API credentials remain strictly on the server.',
  },
  {
    q: 'Can I cancel my subscription?',
    a: 'Yes. You can switch back to the free Starter plan or delete your account at any time from Workspace Settings. There are no long-term lock-ins.',
  },
  {
    q: 'What features are included in the free plan?',
    a: 'The Starter plan includes one business workspace, core CRM contact tracking, the revenue and expense ledger, task and ticket tracking, essential KPI overview, and a clear monthly allowance of AI assistant requests.',
  },
];

export function LandingPage({
  plans,
  aiConfigured,
  onStartAuth,
  isAuthenticated,
  cms,
}: {
  plans: PricingPlan[];
  aiConfigured: boolean | null;
  onStartAuth: (targetSection?: DashboardSection) => void;
  isAuthenticated: boolean;
  cms?: PublicCmsPayload | null;
}) {
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [legalModal, setLegalModal] = useState<'privacy' | 'terms' | null>(null);

  const announcement = cms?.sections?.announcement as
    | { enabled?: boolean; text?: string; linkLabel?: string; linkHref?: string }
    | undefined;
  const hero = cms?.sections?.hero as
    | {
        headlineLine1?: string;
        headlineAccent?: string;
        subheadline?: string;
        primaryCta?: string;
        secondaryCta?: string;
        caption?: string;
      }
    | undefined;
  const featuresCms = cms?.sections?.features as
    | { eyebrow?: string; heading?: string; subheading?: string }
    | undefined;
  const faqsCms = cms?.sections?.faqs as { items?: Array<{ q: string; a: string }> } | undefined;
  const testimonialsCms = cms?.sections?.testimonials as
    | { enabled?: boolean; heading?: string; items?: Array<{ quote: string; author: string; role?: string }> }
    | undefined;
  const logosCms = cms?.sections?.logos as
    | { enabled?: boolean; label?: string; items?: Array<{ name: string }> }
    | undefined;
  const footerCms = cms?.sections?.footer as
    | {
        tagline?: string;
        copyright?: string;
        navLinks?: Array<{ label: string; href: string }>;
      }
    | undefined;
  const privacyCms = cms?.sections?.legal_privacy as { lastUpdated?: string; body?: string } | undefined;
  const termsCms = cms?.sections?.legal_terms as { lastUpdated?: string; body?: string } | undefined;
  const founderCms = cms?.sections?.founder_profile as FounderProfileCms | undefined;

  const activeFaqs =
    Array.isArray(faqsCms?.items) && faqsCms.items.length > 0 ? faqsCms.items : FAQS;
  const activeNavLinks =
    Array.isArray(footerCms?.navLinks) && footerCms.navLinks.length > 0
      ? [
          ...footerCms.navLinks,
          ...(footerCms.navLinks.some((l) => l.href === '#founder')
            ? []
            : [{ label: 'Founder', href: '#founder' }]),
        ]
      : [
          { label: 'Product', href: '#modules' },
          { label: 'Pricing', href: '#pricing' },
          { label: 'Security', href: '#security' },
          { label: 'FAQ', href: '#faq' },
          { label: 'Founder', href: '#founder' },
        ];
  const brandName = cms?.platform?.platformName || 'BusinessOS';

  return (
    <div className="min-h-screen bg-white text-[#0B0F19]">
      {cms?.platform?.maintenanceMode ? (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-center text-xs font-medium text-amber-900">
          Scheduled maintenance is currently in progress. Some workspace actions may be temporarily slower.
        </div>
      ) : null}

      {announcement?.enabled && announcement?.text ? (
        <div className="bg-[#0B0F19] text-white px-4 py-2 text-center text-xs">
          <span>{announcement.text}</span>
          {announcement.linkLabel ? (
            <a
              href={sanitizeHref(announcement.linkHref)}
              className="ml-2 underline underline-offset-2 text-blue-300 hover:text-white font-medium"
            >
              {announcement.linkLabel}
            </a>
          ) : null}
        </div>
      ) : null}
      {/* Top Bar Contract: [Brand wordmark] — [4–5 concise links] — [1 primary action] */}
      <header className="sticky top-0 z-40 glass-surface border-b border-[#ECEFF4]">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-[#0B0F19] whitespace-nowrap shrink-0"
          >
            {brandName}
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#525D6D]">
            <a href="#modules" className="hover:text-[#0B0F19] transition-colors whitespace-nowrap shrink-0">
              Product
            </a>
            <a href="#pricing" className="hover:text-[#0B0F19] transition-colors whitespace-nowrap shrink-0">
              Pricing
            </a>
            <a href="#security" className="hover:text-[#0B0F19] transition-colors whitespace-nowrap shrink-0">
              Security
            </a>
            <a href="#faq" className="hover:text-[#0B0F19] transition-colors whitespace-nowrap shrink-0">
              FAQ
            </a>
            <a href="#founder" className="hover:text-[#0B0F19] transition-colors whitespace-nowrap shrink-0">
              Founder
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <Button size="sm" onClick={() => onStartAuth('overview')}>
              {isAuthenticated ? 'Open Workspace' : 'Start for Free'}
            </Button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="md:hidden h-9 w-9 inline-flex items-center justify-center rounded-lg border border-[#DCE1EA] text-[#0B0F19]"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-[#ECEFF4] bg-white px-6 py-4 flex flex-col gap-3 text-sm font-medium text-[#374151]">
            {[
              { href: '#modules', label: 'Product' },
              { href: '#pricing', label: 'Pricing' },
              { href: '#security', label: 'Security' },
              { href: '#faq', label: 'FAQ' },
              { href: '#founder', label: 'Founder' },
            ].map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className="py-1 hover:text-[#0B0F19]"
              >
                {item.label}
              </a>
            ))}
          </div>
        )}
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="relative overflow-hidden hero-aura pt-16 pb-20 md:pt-24 md:pb-28">
          <div className="absolute inset-0 bg-fine-grid opacity-60 pointer-events-none" />
          <div className="relative max-w-6xl mx-auto px-6">
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="max-w-3xl mx-auto text-center"
            >
              <h1 className="text-4xl sm:text-5xl md:text-[3.75rem] font-bold tracking-[-0.03em] leading-[1.08] text-[#0B0F19]">
                {hero?.headlineLine1 || 'Your Entire Business.'}
                <br />
                <span className="bg-gradient-to-r from-[#2563EB] to-[#6D28D9] bg-clip-text text-transparent">
                  {hero?.headlineAccent || 'One Intelligent Platform.'}
                </span>
              </h1>
              <p className="mt-6 text-base md:text-lg text-[#525D6D] max-w-2xl mx-auto leading-relaxed">
                {hero?.subheadline ||
                  'Manage customers, automate operations, track performance, and grow your business with one powerful AI-driven workspace.'}
              </p>

              <div className="mt-9 flex flex-wrap items-center justify-center gap-3.5">
                <Button size="lg" onClick={() => onStartAuth('overview')}>
                  {isAuthenticated ? 'Go to Dashboard' : hero?.primaryCta || 'Start for Free'}
                  <ArrowRight className="w-4 h-4" />
                </Button>
                <a
                  href="#modules"
                  className="inline-flex items-center justify-center h-12 px-6 rounded-lg text-sm font-medium text-[#0B0F19] border border-[#DCE1EA] bg-white/90 hover:bg-[#F7F8FA] transition-colors whitespace-nowrap shrink-0"
                >
                  {hero?.secondaryCta || 'Explore BusinessOS'}
                </a>
              </div>

              <p className="mt-5 text-xs text-[#647082]">
                {hero?.caption || 'One platform. Less complexity. Smarter growth.'}
              </p>
            </motion.div>

            {/* Interactive Dashboard Preview */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
              className="mt-14"
            >
              <HeroPreview onLaunch={() => onStartAuth('overview')} />
            </motion.div>
          </div>
        </section>

        {/* Problem & Solution Section */}
        <section className="py-24 md:py-28 border-t border-[#ECEFF4]">
          <div className="max-w-6xl mx-auto px-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-between">
                <div>
                  <p className="text-xs font-medium text-[#2563EB] mb-3">Why BusinessOS</p>
                  <h2 className="text-3xl md:text-4xl font-bold tracking-tight text-[#0B0F19] leading-[1.15]">
                    Running a Business Shouldn't Feel Like Running Ten Different Apps.
                  </h2>
                  <p className="mt-4 text-base text-[#525D6D] leading-relaxed">
                    Disconnected spreadsheets, scattered inboxes, and overlapping SaaS subscriptions quietly drain time and margin every week.
                  </p>

                  <ul className="mt-8 divide-y divide-[#ECEFF4] border-t border-b border-[#ECEFF4]">
                    {PROBLEMS.map((item, idx) => (
                      <li key={item} className="py-3 flex items-baseline gap-4 text-sm text-[#374151]">
                        <span className="font-mono text-xs text-[#8A94A3] tabular-nums">0{idx + 1}</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-8 pt-6">
                  <div className="flex items-start gap-3">
                    <Layers className="w-5 h-5 text-[#2563EB] shrink-0 mt-0.5" />
                    <div>
                      <h3 className="text-base font-semibold text-[#0B0F19]">One unified operating system</h3>
                      <p className="text-sm text-[#525D6D] mt-1 leading-relaxed">
                        BusinessOS brings customer history, financial ledgers, team workflows, support replies, and AI context together so decisions rely on the same source of truth.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-6 flex flex-col gap-6">
                <div className="relative rounded-2xl overflow-hidden border border-[#E6E9EF] bg-[#F7F8FA] flex-1 min-h-[300px]">
                  <SafeImage
                    src="/src/assets/images/operations_grid_arch_1797929831145.jpg"
                    alt="Minimalist architectural interior representing structured business operations"
                    fallbackTitle="Unified Business Operations"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="relative rounded-2xl overflow-hidden border border-[#E6E9EF] bg-[#F7F8FA] h-[220px]">
                  <SafeImage
                    src="/src/assets/images/sculptural_glass_ai_1797929831545.jpg"
                    alt="Precision translucent frosted glass layers representing intelligent automation"
                    fallbackTitle="Context-Aware Intelligence"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Core Product Modules */}
        <section id="modules" className="py-24 md:py-28 border-t border-[#ECEFF4] bg-white">
          <div className="max-w-6xl mx-auto px-6">
            <div className="max-w-2xl mb-14">
              <p className="text-xs font-medium text-[#2563EB] mb-3">
                {featuresCms?.eyebrow || 'Core Modules'}
              </p>
              <h2 className="text-3xl md:text-4xl font-bold tracking-tight text-[#0B0F19]">
                {featuresCms?.heading || 'Everything Your Business Needs, Working Together.'}
              </h2>
              <p className="mt-4 text-base text-[#525D6D] leading-relaxed">
                {featuresCms?.subheading ||
                  'Select any module to launch directly into its workspace once signed in.'}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {MODULES.map((mod) => {
                const Icon = mod.icon;
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => onStartAuth(mod.id)}
                    className={cn(
                      'group text-left rounded-2xl border border-[#E6E9EF] bg-white p-7 hover:border-[#C5CDD9] transition-all duration-200 hover:-translate-y-0.5 flex flex-col justify-between elevation-card',
                      mod.wide && 'md:col-span-2 lg:col-span-2 bg-[#FAFBFD]',
                    )}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-4 mb-5">
                        <span className="text-xs font-medium text-[#647082]">{mod.eyebrow}</span>
                        <Icon className="w-5 h-5 text-[#2563EB]" />
                      </div>
                      <h3 className="text-xl font-semibold text-[#0B0F19] tracking-tight">
                        {mod.title}
                      </h3>
                      <p className="mt-2.5 text-sm text-[#525D6D] leading-relaxed max-w-xl">
                        {mod.description}
                      </p>

                      <ul
                        className={cn(
                          'mt-5 grid gap-2 text-xs text-[#374151]',
                          mod.wide ? 'sm:grid-cols-2' : 'grid-cols-1',
                        )}
                      >
                        {mod.highlights.map((h) => (
                          <li key={h} className="flex items-center gap-2">
                            <Check className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                            <span>{h}</span>
                          </li>
                        ))}
                      </ul>

                      {mod.note ? (
                        <p className="mt-4 text-[11px] text-[#647082] leading-relaxed">{mod.note}</p>
                      ) : null}
                    </div>

                    <div className="mt-6 pt-4 border-t border-[#ECEFF4] flex items-center justify-between text-xs font-medium text-[#0B0F19] group-hover:text-[#2563EB] transition-colors">
                      <span>Open {mod.title}</span>
                      <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Interactive AI Demo */}
        <InteractiveAiDemo aiConfigured={aiConfigured} />

        {/* Pricing Section */}
        <section id="pricing" className="py-24 md:py-28 border-t border-[#ECEFF4] bg-white">
          <div className="max-w-6xl mx-auto px-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-14">
              <div className="max-w-2xl">
                <p className="text-xs font-medium text-[#2563EB] mb-3">Pricing</p>
                <h2 className="text-3xl md:text-4xl font-bold tracking-tight text-[#0B0F19]">
                  Predictable Plans With Clear AI Allowances.
                </h2>
                <p className="mt-4 text-base text-[#525D6D] leading-relaxed">
                  Pricing and monthly AI request limits are stored in PostgreSQL and configurable by workspace administrators.
                </p>
              </div>

              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F1F3F7] w-fit shrink-0">
                <button
                  type="button"
                  onClick={() => setBillingCycle('monthly')}
                  className={cn(
                    'px-4 py-1.5 text-xs font-medium rounded-md transition-all whitespace-nowrap',
                    billingCycle === 'monthly'
                      ? 'bg-white text-[#0B0F19] shadow-[0_1px_2px_rgba(11,15,25,0.08)]'
                      : 'text-[#525D6D] hover:text-[#0B0F19]',
                  )}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle('annual')}
                  className={cn(
                    'px-4 py-1.5 text-xs font-medium rounded-md transition-all whitespace-nowrap',
                    billingCycle === 'annual'
                      ? 'bg-white text-[#0B0F19] shadow-[0_1px_2px_rgba(11,15,25,0.08)]'
                      : 'text-[#525D6D] hover:text-[#0B0F19]',
                  )}
                >
                  Annual (save ~20%)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
              {plans.map((plan) => {
                const priceCents =
                  billingCycle === 'monthly' ? plan.monthlyPriceCents : plan.annualPriceCents;
                return (
                  <div
                    key={plan.slug}
                    className={cn(
                      'rounded-2xl border p-7 flex flex-col justify-between transition-colors',
                      plan.highlighted
                        ? 'border-[#2563EB] bg-[#FAFBFD] elevation-soft'
                        : 'border-[#E6E9EF] bg-white elevation-card',
                    )}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xl font-semibold text-[#0B0F19]">{plan.name}</h3>
                        {plan.highlighted ? (
                          <span className="text-xs font-medium text-[#2563EB]">Recommended</span>
                        ) : null}
                      </div>
                      <p className="text-xs text-[#647082] mt-1">{plan.audience}</p>

                      <div className="mt-6 pb-6 border-b border-[#ECEFF4]">
                        <div className="flex items-baseline gap-1.5">
                          <span className="font-mono text-4xl font-semibold tracking-tight text-[#0B0F19] tabular-nums">
                            {priceCents === 0 ? 'Free' : formatCurrency(priceCents)}
                          </span>
                          {priceCents > 0 ? (
                            <span className="text-xs text-[#647082]">
                              / month{billingCycle === 'annual' ? ' billed annually' : ''}
                            </span>
                          ) : null}
                        </div>
                        <p className="text-xs text-[#525D6D] mt-2 tabular-nums">
                          {plan.aiMonthlyLimit.toLocaleString()} AI assistant requests per month
                        </p>
                      </div>

                      <p className="text-sm text-[#525D6D] mt-5 leading-relaxed">{plan.description}</p>

                      <ul className="mt-5 space-y-2.5 text-sm text-[#374151]">
                        {plan.features.map((feat) => (
                          <li key={feat} className="flex items-start gap-2.5">
                            <Check className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="mt-8">
                      <Button
                        variant={plan.highlighted ? 'accent' : 'secondary'}
                        className="w-full"
                        onClick={() => onStartAuth('settings')}
                      >
                        {plan.monthlyPriceCents === 0 ? 'Start Free' : `Choose ${plan.name}`}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Trust & Security */}
        <section id="security" className="py-24 md:py-28 border-t border-[#ECEFF4] bg-[#F7F8FA]">
          <div className="max-w-6xl mx-auto px-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
              <div className="lg:col-span-5">
                <div className="flex items-center gap-2 text-[#2563EB] text-xs font-medium mb-3">
                  <Shield className="w-4 h-4" />
                  <span>Trust & Security</span>
                </div>
                <h2 className="text-3xl md:text-4xl font-bold tracking-tight text-[#0B0F19]">
                  Built With Practical Privacy and Honest Guardrails.
                </h2>
                <p className="mt-4 text-base text-[#525D6D] leading-relaxed">
                  Your business records stay isolated inside your authenticated workspace, and provider API keys never reach the browser.
                </p>
                <div className="mt-8 rounded-2xl overflow-hidden border border-[#E6E9EF] h-[210px]">
                  <SafeImage
                    src="/src/assets/images/hero_studio_atmosphere_1797929831415.jpg"
                    alt="Sunlit minimalist executive workspace"
                    fallbackTitle="Calm, Secure Workspace"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>

              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-8">
                {SECURITY_PILLARS.map((item, i) => (
                  <div key={item.title} className="pt-4 border-t border-[#DCE1EA]">
                    <p className="font-mono text-xs text-[#647082] tabular-nums mb-1.5">0{i + 1}</p>
                    <h3 className="text-base font-semibold text-[#0B0F19]">{item.title}</h3>
                    <p className="mt-2 text-sm text-[#525D6D] leading-relaxed">{item.description}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="py-24 md:py-28 border-t border-[#ECEFF4] bg-white">
          <div className="max-w-3xl mx-auto px-6">
            <div className="text-center mb-14">
              <p className="text-xs font-medium text-[#2563EB] mb-3">Frequently Asked Questions</p>
              <h2 className="text-3xl md:text-4xl font-bold tracking-tight text-[#0B0F19]">
                Clear Answers Before You Start.
              </h2>
            </div>

            {logosCms?.enabled && Array.isArray(logosCms.items) && logosCms.items.length > 0 ? (
              <div className="mb-16 text-center">
                <p className="text-xs font-medium text-[#647082] mb-4">{logosCms.label || 'Trusted by teams'}</p>
                <div className="flex flex-wrap items-center justify-center gap-8 text-sm font-semibold text-[#525D6D]">
                  {logosCms.items.map((item) => (
                    <span key={item.name}>{item.name}</span>
                  ))}
                </div>
              </div>
            ) : null}

            {testimonialsCms?.enabled && Array.isArray(testimonialsCms.items) && testimonialsCms.items.length > 0 ? (
              <div className="mb-16">
                <h3 className="text-xl font-bold text-[#0B0F19] text-center mb-6">
                  {testimonialsCms.heading || 'What Operators Say'}
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {testimonialsCms.items.map((t, i) => (
                    <blockquote key={i} className="rounded-xl border border-[#ECEFF4] p-5 text-sm text-[#374151]">
                      <p className="leading-relaxed">"{t.quote}"</p>
                      <footer className="mt-3 text-xs text-[#647082]">
                        {t.author}
                        {t.role ? ` · ${t.role}` : ''}
                      </footer>
                    </blockquote>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="divide-y divide-[#ECEFF4] border-t border-b border-[#ECEFF4]">
              {activeFaqs.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="w-full py-5 flex items-center justify-between gap-4 text-left"
                    >
                      <span className="text-base font-medium text-[#0B0F19]">{item.q}</span>
                      <ChevronDown
                        className={cn(
                          'w-4 h-4 text-[#647082] shrink-0 transition-transform duration-200',
                          isOpen && 'rotate-180',
                        )}
                      />
                    </button>
                    {isOpen && (
                      <div className="pb-5 pr-8 text-sm text-[#525D6D] leading-relaxed">{item.a}</div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Contact the Founder & Profile */}
        <FounderContactSection founderCms={founderCms} />

        {/* Final CTA */}
        <section className="py-24 md:py-28 border-t border-[#ECEFF4] hero-aura">
          <div className="max-w-4xl mx-auto px-6 text-center">
            <h2 className="text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight text-[#0B0F19] leading-[1.1]">
              Your Business Has Enough Problems.
              <br />
              Your Software Shouldn't Be One.
            </h2>
            <p className="mt-5 text-base md:text-lg text-[#525D6D] max-w-xl mx-auto leading-relaxed">
              Bring your business operations, customers, and insights together in one intelligent workspace.
            </p>
            <div className="mt-9 flex justify-center">
              <Button size="lg" onClick={() => onStartAuth('overview')}>
                Start Building a Smarter Business
                <ArrowRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#ECEFF4] bg-white py-10">
        <div className="max-w-6xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#647082]">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3">
            <span className="font-display font-semibold text-[#0B0F19] text-sm">{brandName}</span>
            <span aria-hidden="true">·</span>
            <span>{footerCms?.tagline || 'Everything Your Business Needs.'}</span>
            {footerCms?.copyright ? <span className="hidden md:inline text-[#8A94A3]">{footerCms.copyright}</span> : null}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-5">
            {activeNavLinks.map((link) => (
              <a
                key={`${link.label}-${link.href}`}
                href={sanitizeHref(link.href)}
                className="hover:text-[#0B0F19] transition-colors"
              >
                {link.label}
              </a>
            ))}
            <button
              type="button"
              onClick={() => setLegalModal('privacy')}
              className="hover:text-[#0B0F19] transition-colors"
            >
              Privacy
            </button>
            <button
              type="button"
              onClick={() => setLegalModal('terms')}
              className="hover:text-[#0B0F19] transition-colors"
            >
              Terms
            </button>
          </div>
        </div>
      </footer>

      {legalModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B0F19]/45 backdrop-blur-[2px]"
          onClick={() => setLegalModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-2xl bg-white border border-[#DCE1EA] p-6 space-y-3 max-h-[80vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-semibold text-base text-[#0B0F19]">
                {legalModal === 'privacy' ? 'Privacy Policy' : 'Terms & Conditions'}
              </h3>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                aria-label="Close legal dialog"
                className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-[#525D6D] hover:bg-[#F1F3F7]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[11px] text-[#647082]">
              Last updated:{' '}
              {legalModal === 'privacy'
                ? privacyCms?.lastUpdated || '2026-12-23'
                : termsCms?.lastUpdated || '2026-12-23'}
            </p>
            <p className="text-sm text-[#374151] leading-relaxed whitespace-pre-wrap">
              {legalModal === 'privacy'
                ? privacyCms?.body ||
                  'BusinessOS stores only the account and workspace records you explicitly submit. Protected routes require verified authentication, sensitive provider credentials stay on the server, and you can delete your account anytime from Settings.'
                : termsCms?.body ||
                  'BusinessOS provides operational software and AI-assisted drafting tools. AI-generated financial insights are estimates only and do not constitute tax, legal, or certified accounting advice.'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
