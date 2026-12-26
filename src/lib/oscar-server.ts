import { GoogleGenAI } from '@google/genai';
import crypto from 'crypto';
import {
  getAdminOverviewMetrics,
  getTrialAndExpiringBusinesses,
  listAllBusinessesForAdmin,
  listBillingEvents,
  logAuditEvent,
  saveCmsDraft,
} from '../db/admin-queries.ts';
import { runFinancialAnalysis } from './financial-engine.ts';
import { runExpertResearchQuery, searchKnowledgeBase } from './research-engine.ts';
import type { AdminSection, OscarPendingAction, OscarToolEvent, ResearchCitation, ResearchMeta } from '../types.ts';

const MODEL_NAME = 'gemini-3.5-flash-lite';

function isConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

function getClient(): GoogleGenAI {
  if (!isConfigured()) {
    throw new Error('GEMINI_NOT_CONFIGURED');
  }
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const OSCAR_TOOLS = [
  {
    type: 'function' as const,
    name: 'get_platform_overview',
    description:
      'Fetch live BusinessOS platform metrics from PostgreSQL: users, businesses, registrations today/week/month, trials, MRR, ARR, collected revenue, failed payments, refunds, churn, conversion, AI requests, errors, and database latency.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'search_businesses',
    description:
      'Search and filter registered businesses from PostgreSQL by query text, country, subscription plan, or account/subscription status.',
    parameters: {
      type: 'object',
      properties: {
        search: { type: 'string', description: 'Optional name, email, or industry keyword' },
        country: { type: 'string', description: 'Optional country filter, e.g. United Kingdom, United States, India' },
        plan: { type: 'string', description: 'Optional plan slug: starter, growth, or business' },
        status: { type: 'string', description: 'Optional status: active, suspended, trial, expired_trial, cancelled, past_due' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'get_billing_summary',
    description: 'Fetch recent billing events including collected payments, failed payments, refunds, upgrades, and provider status.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'get_trial_and_expiring_businesses',
    description: 'List businesses currently on a free trial, expired trial, past due, or expiring within 10 days.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'create_announcement_draft',
    description:
      'Save a DRAFT announcement bar in the Website CMS (never auto-publishes). The platform owner can review and publish it in Website CMS.',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Announcement bar copy under 140 characters' },
        linkLabel: { type: 'string', description: 'Optional short link label' },
        linkHref: { type: 'string', description: 'Safe relative/https URL or anchor like #pricing' },
      },
      required: ['text'],
    },
  },
  {
    type: 'function' as const,
    name: 'navigate_admin_panel',
    description: 'Open a specific section inside the BusinessOS Super Admin dashboard.',
    parameters: {
      type: 'object',
      properties: {
        section: {
          type: 'string',
          enum: ['overview', 'users', 'oscar', 'research', 'founder_inbox', 'businesses', 'billing', 'cms', 'notifications', 'settings', 'security'],
          description: 'Target super admin panel tab',
        },
      },
      required: ['section'],
    },
  },
  {
    type: 'function' as const,
    name: 'research_expert_knowledge',
    description:
      'Perform live internet-grounded expert research with verified citations across accounting (IFRS, Ind AS, US GAAP), auditing, global taxation (India GST/Income Tax/DTAA, US, UK, UAE, Canada, Australia), corporate law (Companies Act, SEBI, MCA), economics, and latest regulatory news.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Specific research question to verify' },
        jurisdiction: { type: 'string', description: 'Country or jurisdiction (e.g. India, United States, Global)' },
        forceLiveSearch: { type: 'boolean', description: 'True when latest online verification is essential' },
      },
      required: ['query'],
    },
  },
  {
    type: 'function' as const,
    name: 'run_financial_analysis',
    description:
      'Execute deterministic financial calculations in TypeScript (ratios, DCF/WACC, NPV/IRR, break-even, bond valuation, Altman Z-Score).',
    parameters: {
      type: 'object',
      properties: {
        analysisType: {
          type: 'string',
          enum: ['financial_ratios', 'dcf_valuation', 'capital_budgeting', 'break_even', 'bond_valuation', 'credit_risk_zscore'],
        },
        inputs: { type: 'object' },
      },
      required: ['analysisType', 'inputs'],
    },
  },
  {
    type: 'function' as const,
    name: 'search_knowledge_base',
    description: 'Search the indexed global professional knowledge base for standards, laws, and official references.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        domain: { type: 'string', enum: ['accounting', 'finance', 'corporate_law', 'taxation', 'auditing', 'economics', 'general'] },
      },
      required: ['query'],
    },
  },
  {
    type: 'function' as const,
    name: 'propose_business_action',
    description:
      'Propose a sensitive administrative action (change plan, suspend, reactivate, or extend trial) for a business. Does NOT execute immediately—returns a confirmation card requiring explicit owner approval.',
    parameters: {
      type: 'object',
      properties: {
        actionType: {
          type: 'string',
          enum: ['change_business_plan', 'suspend_business', 'reactivate_business', 'extend_trial'],
        },
        businessId: { type: 'number', description: 'Numeric business ID from search_businesses' },
        businessName: { type: 'string', description: 'Human-readable business name' },
        planTier: { type: 'string', enum: ['starter', 'growth', 'business'] },
        trialDays: { type: 'number', description: 'Days to extend trial when actionType is extend_trial' },
        reason: { type: 'string', description: 'Brief rationale for audit trail' },
      },
      required: ['actionType', 'businessId', 'businessName'],
    },
  },
];

export interface OscarTurnResult {
  reply: string;
  toolActions: OscarToolEvent[];
  pendingAction: OscarPendingAction | null;
  navigateTo: AdminSection | null;
  citations: ResearchCitation[];
  researchMeta: ResearchMeta | null;
}

export async function runOscarTurn(params: {
  adminUid: string;
  adminEmail: string;
  prompt: string;
  history: Array<{ role: string; content: string }>;
  language?: 'en-US' | 'hi-IN';
}): Promise<OscarTurnResult> {
  const ai = getClient();
  const toolActions: OscarToolEvent[] = [];
  const citations: ResearchCitation[] = [];
  const seenUrls = new Set<string>();
  let researchMeta: ResearchMeta | null = null;
  let pendingAction: OscarPendingAction | null = null;
  let navigateTo: AdminSection | null = null;

  const langDirective =
    params.language === 'hi-IN'
      ? '6. Respond naturally in Hindi (Devanagari script), keeping numbers, currency symbols, and technical identifiers clear.'
      : '6. Respond in crisp English (or Hindi/Hinglish if the owner writes in Hindi).';

  const systemInstruction = `You are OSCAR — BusinessOS Intelligent Control Assistant, an executive-grade, human-like AI platform operations co-pilot inside the Super Admin Control Center.
Tone: warm, calm, sharp, conversational, precise, concise, zero hype.
Rules:
1. Remember the conversation context and handle follow-ups, greetings, strategy questions, and operational commands naturally.
2. ALWAYS call the real database tools to answer questions about registrations, revenue, MRR, ARR, trials, failed payments, countries, errors, or platform activity.
3. NEVER invent metrics or claim an action succeeded unless the tool returned confirmation.
4. For revenue figures, always distinguish "collected revenue" (settled) from MRR estimates or pending/failed payments.
5. For sensitive business mutations (plan change, suspend, reactivate, extend trial), ALWAYS use propose_business_action so the owner confirms explicitly first.
6. Keep responses crisp, natural, and easy to read with short bullets when helpful.
${langDirective}`;

  const historyText = params.history
    .slice(-10)
    .map((m) => `${m.role === 'user' ? 'Owner' : 'OSCAR'}: ${m.content}`)
    .join('\n\n');

  const initialInput = historyText
    ? `Recent admin session:\n${historyText}\n\nOwner request:\n${params.prompt}`
    : params.prompt;

  // Turn 1 (store: false with explicit step replay preserves zero server retention)
  const turn1 = await ai.interactions.create({
    model: MODEL_NAME,
    system_instruction: systemInstruction,
    input: initialInput,
    tools: OSCAR_TOOLS,
    store: false,
    generation_config: { thinking_level: 'minimal' },
  });

  const functionCalls = (turn1.steps ?? []).filter(
    (step): step is Extract<typeof step, { type: 'function_call' }> => step.type === 'function_call',
  );

  if (functionCalls.length === 0) {
    return {
      reply: turn1.output_text?.trim() || 'I am ready to inspect platform metrics or prepare a draft action.',
      toolActions,
      pendingAction,
      navigateTo,
      citations,
      researchMeta,
    };
  }

  const resultSteps = await Promise.all(
    functionCalls.map(async (call) => {
      const args = (call.arguments ?? {}) as Record<string, unknown>;
      let output: Record<string, unknown> = { ok: false };

      try {
        if (call.name === 'get_platform_overview') {
          const overview = await getAdminOverviewMetrics();
          output = {
            kpis: overview.kpis,
            planDistribution: overview.planDistribution,
            featureUsage: overview.featureUsage,
            countryDistribution: overview.countryDistribution,
            health: overview.health,
            recentErrors: overview.recentErrors.slice(0, 5),
            recentActivity: overview.recentActivity.slice(0, 8),
          };
          toolActions.push({ name: 'get_platform_overview', status: 'executed', summary: 'Queried live platform KPIs & DB health' });
        } else if (call.name === 'search_businesses') {
          const rows = await listAllBusinessesForAdmin({
            search: typeof args.search === 'string' ? args.search : undefined,
            country: typeof args.country === 'string' ? args.country : undefined,
            plan: typeof args.plan === 'string' ? args.plan : undefined,
            status: typeof args.status === 'string' ? args.status : undefined,
          });
          output = { count: rows.length, businesses: rows.slice(0, 15) };
          toolActions.push({ name: 'search_businesses', status: 'executed', summary: `Matched ${rows.length} businesses` });
        } else if (call.name === 'get_billing_summary') {
          const [overview, events] = await Promise.all([getAdminOverviewMetrics(), listBillingEvents(20)]);
          output = {
            mrrCents: overview.kpis.mrrCents,
            arrCents: overview.kpis.arrCents,
            collectedRevenueCents: overview.kpis.collectedRevenueCents,
            collectedThisWeekCents: overview.kpis.collectedThisWeekCents,
            collectedThisMonthCents: overview.kpis.collectedThisMonthCents,
            pendingRevenueCents: overview.kpis.pendingRevenueCents,
            failedPaymentsCount: overview.kpis.failedPaymentsCount,
            failedPaymentsCents: overview.kpis.failedPaymentsCents,
            refundsCount: overview.kpis.refundsCount,
            refundsCents: overview.kpis.refundsCents,
            providers: {
              stripeConfigured: overview.health.stripeConfigured,
              razorpayConfigured: overview.health.razorpayConfigured,
            },
            recentEvents: events,
          };
          toolActions.push({ name: 'get_billing_summary', status: 'executed', summary: `Inspected ${events.length} billing events` });
        } else if (call.name === 'get_trial_and_expiring_businesses') {
          const rows = await getTrialAndExpiringBusinesses();
          output = { count: rows.length, businesses: rows.slice(0, 20) };
          toolActions.push({ name: 'get_trial_and_expiring_businesses', status: 'executed', summary: `Found ${rows.length} trial/expiring accounts` });
        } else if (call.name === 'create_announcement_draft') {
          const text = String(args.text ?? '').trim().slice(0, 180);
          const linkLabel = typeof args.linkLabel === 'string' ? args.linkLabel.trim().slice(0, 40) : 'Learn more';
          const rawHref = typeof args.linkHref === 'string' ? args.linkHref.trim() : '#pricing';
          const safeHref = /^(https?:\/\/|\/|#)/.test(rawHref) ? rawHref : '#pricing';
          await saveCmsDraft(
            'announcement',
            { enabled: true, text, linkLabel, linkHref: safeHref },
            params.adminEmail,
          );
          await logAuditEvent({
            actorUid: params.adminUid,
            actorEmail: params.adminEmail,
            actorType: 'oscar_ai',
            action: 'cms.announcement_draft_created',
            targetType: 'cms_section',
            targetId: 'announcement',
            details: { text, linkLabel, linkHref: safeHref },
          });
          output = { saved: true, published: false, note: 'Saved as draft in Website CMS -> Announcement Bar. Not published live.' };
          toolActions.push({ name: 'create_announcement_draft', status: 'executed', summary: 'Saved announcement draft in CMS' });
        } else if (call.name === 'navigate_admin_panel') {
          const valid: AdminSection[] = ['overview', 'users', 'oscar', 'research', 'founder_inbox', 'businesses', 'billing', 'cms', 'notifications', 'settings', 'security'];
          const sec = String(args.section ?? 'overview') as AdminSection;
          if (valid.includes(sec)) {
            navigateTo = sec;
            output = { navigatedTo: sec };
            toolActions.push({ name: 'navigate_admin_panel', status: 'executed', summary: `Opened ${sec} section` });
          } else {
            output = { error: 'Unknown admin section' };
          }
        } else if (call.name === 'research_expert_knowledge') {
          const researchQuery = String(args.query ?? params.prompt).trim();
          const res = await runExpertResearchQuery({
            scope: 'admin',
            query: researchQuery,
            language: params.language,
            jurisdictionOverride: typeof args.jurisdiction === 'string' ? args.jurisdiction : undefined,
            forceLiveSearch: typeof args.forceLiveSearch === 'boolean' ? args.forceLiveSearch : undefined,
          });
          researchMeta = res.meta;
          for (const c of res.citations) {
            const key = c.url || `${c.sourceType}:${c.title}:${c.sectionLabel ?? ''}`;
            if (!seenUrls.has(key)) {
              seenUrls.add(key);
              citations.push(c);
            }
          }
          output = {
            answer: res.answer,
            meta: res.meta,
            citationsCount: res.citations.length,
            topSources: res.citations.slice(0, 5).map((c) => ({ title: c.title, domain: c.domain, url: c.url, authorityTier: c.authorityTier })),
          };
          toolActions.push({
            name: 'research_expert_knowledge',
            status: 'executed',
            summary: `Verified via ${res.citations.length} source${res.citations.length === 1 ? '' : 's'} (${res.meta.jurisdiction})`,
          });
        } else if (call.name === 'run_financial_analysis') {
          const analysisType = String(args.analysisType ?? 'financial_ratios');
          const inputs = args.inputs && typeof args.inputs === 'object' ? (args.inputs as Record<string, unknown>) : {};
          const calc = runFinancialAnalysis(analysisType, inputs);
          output = { calculation: calc };
          toolActions.push({
            name: 'run_financial_analysis',
            status: 'executed',
            summary: `Calculated ${analysisType.replace(/_/g, ' ')}`,
          });
        } else if (call.name === 'search_knowledge_base') {
          const hits = await searchKnowledgeBase({
            query: String(args.query ?? params.prompt),
            businessId: null,
            domain: typeof args.domain === 'string' ? args.domain : undefined,
            limit: 5,
          });
          for (const h of hits.slice(0, 3)) {
            const key = h.sourceUrl || `kb:${h.documentId}:${h.sectionLabel}`;
            if (!seenUrls.has(key)) {
              seenUrls.add(key);
              citations.push({
                title: `${h.title} (v${h.versionNumber})`,
                url: h.sourceUrl || '',
                domain: h.sourceName,
                sourceType: 'knowledge_base',
                authorityTier: 'internal_knowledge_base',
                jurisdictionMatch: true,
                publicationDate: h.publicationDate || undefined,
                effectiveDate: h.effectiveDate || undefined,
                sectionLabel: h.sectionLabel,
                retrievedAt: new Date().toISOString().slice(0, 10),
                snippet: h.content.slice(0, 180),
              });
            }
          }
          output = { count: hits.length, hits: hits.map((h) => ({ title: h.title, section: h.sectionLabel, jurisdiction: h.jurisdiction, excerpt: h.content.slice(0, 500) })) };
          toolActions.push({ name: 'search_knowledge_base', status: 'executed', summary: `Matched ${hits.length} KB excerpts` });
        } else if (call.name === 'propose_business_action') {
          const actionType = String(args.actionType ?? '') as OscarPendingAction['type'];
          const businessId = Number(args.businessId);
          const businessName = String(args.businessName ?? `Business #${businessId}`);
          const reason = typeof args.reason === 'string' ? args.reason : 'Requested via OSCAR';
          if (Number.isSafeInteger(businessId) && businessId > 0) {
            const labelMap: Record<OscarPendingAction['type'], string> = {
              change_business_plan: `Change ${businessName} to ${String(args.planTier ?? 'growth').toUpperCase()}`,
              suspend_business: `Suspend ${businessName}`,
              reactivate_business: `Reactivate ${businessName}`,
              extend_trial: `Extend trial for ${businessName} (+${Number(args.trialDays ?? 14)} days)`,
            };
            pendingAction = {
              id: crypto.randomUUID(),
              type: actionType,
              label: labelMap[actionType] ?? `Update ${businessName}`,
              summary: reason,
              payload: {
                businessId,
                businessName,
                planTier: args.planTier,
                trialDays: Number(args.trialDays ?? 14),
                reason,
              },
            };
            output = { queuedForOwnerConfirmation: true, action: pendingAction.label };
            toolActions.push({
              name: 'propose_business_action',
              status: 'pending_confirmation',
              summary: `Awaiting confirmation: ${pendingAction.label}`,
            });
          } else {
            output = { error: 'Valid numeric businessId required.' };
          }
        } else {
          output = { error: `Tool ${call.name} is not authorized.` };
        }
      } catch (err) {
        console.error(`OSCAR tool ${call.name} failed:`, err);
        output = { error: 'Tool execution failed on the server.' };
      }

      // Log read/query tool usage cleanly
      if (['get_platform_overview', 'search_businesses', 'get_billing_summary', 'get_trial_and_expiring_businesses'].includes(call.name)) {
        await logAuditEvent({
          actorUid: params.adminUid,
          actorEmail: params.adminEmail,
          actorType: 'oscar_ai',
          action: `oscar.tool.${call.name}`,
          targetType: 'platform',
          details: { args },
        });
      }

      return {
        type: 'function_result' as const,
        call_id: call.id,
        name: call.name,
        result: JSON.stringify(output),
      };
    }),
  );

  // Turn 2: pass full turn1 steps + function_result steps with store: false
  const turn2 = await ai.interactions.create({
    model: MODEL_NAME,
    system_instruction: systemInstruction,
    input: [
      { type: 'user_input' as const, content: [{ type: 'text' as const, text: initialInput }] },
      ...(turn1.steps ?? []),
      ...resultSteps,
    ],
    tools: OSCAR_TOOLS,
    store: false,
    generation_config: { thinking_level: 'minimal' },
  });

  return {
    reply: turn2.output_text?.trim() || 'Completed tool execution.',
    toolActions,
    pendingAction,
    navigateTo,
    citations,
    researchMeta,
  };
}

export async function runOscarStreamTurn(params: {
  adminUid: string;
  adminEmail: string;
  prompt: string;
  history: Array<{ role: string; content: string }>;
  language?: 'en-US' | 'hi-IN';
  onStatus?: (label: string) => void;
  onTool?: (event: OscarToolEvent) => void;
  onDelta: (chunk: string) => void;
  signal?: AbortSignal;
}): Promise<OscarTurnResult> {
  params.onStatus?.(params.language === 'hi-IN' ? 'प्लेटफ़ॉर्म डेटा देख रहे हैं…' : 'Checking platform data…');
  const result = await runOscarTurn({
    adminUid: params.adminUid,
    adminEmail: params.adminEmail,
    prompt: params.prompt,
    history: params.history,
    language: params.language,
  });
  if (params.signal?.aborted) {
    return {
      reply: '',
      toolActions: result.toolActions,
      pendingAction: result.pendingAction,
      navigateTo: result.navigateTo,
      citations: result.citations,
      researchMeta: result.researchMeta,
    };
  }
  for (const t of result.toolActions) {
    params.onTool?.(t);
  }
  params.onStatus?.(params.language === 'hi-IN' ? 'जवाब लिख रहे हैं…' : 'Responding…');
  const words = result.reply.match(/\S+\s*/g) ?? [result.reply];
  for (let i = 0; i < words.length; i += 3) {
    if (params.signal?.aborted) break;
    params.onDelta(words.slice(i, i + 3).join(''));
    await new Promise((resolve) => setTimeout(resolve, 16));
  }
  return result;
}
