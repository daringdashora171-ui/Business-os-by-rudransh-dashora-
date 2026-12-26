import { GoogleGenAI } from '@google/genai';
import type { ResearchCitation, ResearchMeta } from '../types.ts';

const MODEL_NAME = 'gemini-helium';
const FAST_MODEL_NAME = 'gemini-3.5-flash-lite';

function safeParseJson<T>(raw: string): T {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned) as T;
}

let cachedClient: GoogleGenAI | null = null;
let cachedAudioClient: GoogleGenAI | null = null;

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

function getClient(): GoogleGenAI {
  if (!isGeminiConfigured()) {
    throw new Error('GEMINI_NOT_CONFIGURED');
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

function getAudioClient(): GoogleGenAI {
  if (!isGeminiConfigured()) {
    throw new Error('GEMINI_NOT_CONFIGURED');
  }
  if (!cachedAudioClient) {
    cachedAudioClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAudioClient;
}

export async function transcribeAudioBase64(params: {
  audioBase64: string;
  mimeType: string;
  language?: 'en-US' | 'hi-IN';
}): Promise<string> {
  const audioAi = getAudioClient();
  const langHint =
    params.language === 'hi-IN'
      ? 'The speaker is likely speaking Hindi, Hinglish, or English. Transcribe accurately in the spoken script (prefer Devanagari for Hindi, Latin for English). Output only the spoken transcript with no extra commentary.'
      : 'The speaker is likely speaking English (or possibly Hindi/Hinglish). Transcribe accurately. Output only the spoken transcript with no extra commentary.';

  const interaction = await audioAi.interactions.create({
    model: 'gemini-3.5-transcribe',
    input: [
      {
        type: 'audio',
        data: params.audioBase64,
        mime_type: params.mimeType,
      },
      {
        type: 'text',
        text: langHint,
      },
    ],
    store: false,
  });

  const transcript = interaction.output_text?.trim() ?? '';
  return transcript;
}

export type TtsVoiceName = 'Charon' | 'Puck' | 'Kore' | 'Fenrir' | 'Zephyr';

const ALLOWED_TTS_VOICES = new Set<string>(['Charon', 'Puck', 'Kore', 'Fenrir', 'Zephyr']);

export async function synthesizeSpeechWav(params: {
  text: string;
  language?: 'en-US' | 'hi-IN';
  voice?: string;
}): Promise<{ audioBase64: string; mimeType: string; voice: TtsVoiceName }> {
  const audioAi = getAudioClient();
  const cleanText = params.text.trim().slice(0, 1600);
  if (!cleanText) {
    throw new Error('EMPTY_TTS_TEXT');
  }
  const hasDevanagari = /[\u0900-\u097F]/.test(cleanText);
  const resolvedLang = params.language === 'hi-IN' || hasDevanagari ? 'hi-IN' : 'en-US';
  const voiceName: TtsVoiceName =
    params.voice && ALLOWED_TTS_VOICES.has(params.voice)
      ? (params.voice as TtsVoiceName)
      : 'Charon';

  const styleHint =
    resolvedLang === 'hi-IN'
      ? 'Warm, clear, natural human conversational tone in Hindi or Hinglish with steady pacing and smooth sentence endings.'
      : 'Warm, clear, calm, natural human conversational business companion tone with steady pacing and smooth sentence endings.';

  const interaction = await audioAi.interactions.create({
    model: 'gemini-3.8-flash-lite-tts',
    input: [
      {
        type: 'text',
        text: cleanText,
        annotations: [
          {
            type: 'speech_metadata',
            style: styleHint,
          },
        ],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [
        {
          language: resolvedLang,
          voice: voiceName,
        },
      ],
    },
    store: false,
  });

  const audio = interaction.output_audio;
  if (!audio?.data) {
    throw new Error('EMPTY_TTS_AUDIO');
  }
  return {
    audioBase64: audio.data,
    mimeType: audio.mime_type || 'audio/wav',
    voice: voiceName,
  };
}

export interface DemoAnalysisOutput {
  problemAnalysis: string;
  possibleCauses: string[];
  recommendedActions: string[];
  marketingIdeas: string[];
  metricsToMonitor: string[];
}

export async function analyzeBusinessProblem(problem: string): Promise<DemoAnalysisOutput> {
  const ai = getClient();
  const interaction = await ai.interactions.create({
    model: MODEL_NAME,
    system_instruction:
      'You are an experienced business operations advisor inside BusinessOS. Analyze the user business problem practically, concretely, and concisely without buzzwords or fluff. Return clean structured JSON matching the requested schema. Do not invent guarantees or financial certainties.',
    input: `Business problem to analyze:\n${problem}`,
    store: false,
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          problemAnalysis: {
            type: 'string',
            description: 'Clear 2-3 sentence diagnosis of the situation.',
          },
          possibleCauses: {
            type: 'array',
            items: { type: 'string' },
            description: '3 to 4 concrete root causes to verify first.',
          },
          recommendedActions: {
            type: 'array',
            items: { type: 'string' },
            description: '4 specific operational actions ranked by immediate impact.',
          },
          marketingIdeas: {
            type: 'array',
            items: { type: 'string' },
            description: '3 practical low-cost marketing or customer retention ideas.',
          },
          metricsToMonitor: {
            type: 'array',
            items: { type: 'string' },
            description: '3 to 4 measurable KPIs to track over the next 30 days.',
          },
        },
        required: [
          'problemAnalysis',
          'possibleCauses',
          'recommendedActions',
          'marketingIdeas',
          'metricsToMonitor',
        ],
      },
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('Empty response received from Gemini.');
  }
  return JSON.parse(raw) as DemoAnalysisOutput;
}

export async function runBusinessAssistantChat(params: {
  businessContext: string;
  history: Array<{ role: string; content: string }>;
  prompt: string;
  language?: 'en-US' | 'hi-IN';
}): Promise<string> {
  const ai = getClient();
  const formattedHistory = params.history
    .slice(-12)
    .map((m) => `${m.role === 'user' ? 'User' : 'OSCAR'}: ${m.content}`)
    .join('\n\n');

  const languageRule =
    params.language === 'hi-IN'
      ? 'LANGUAGE: Respond warmly and naturally in Hindi (Devanagari script), keeping numbers, currency codes, and common business terms easy to read. If the user writes in English, match English.'
      : 'LANGUAGE: Always match the user\'s language naturally—English, Hindi (Devanagari), or Hinglish.';

  const interaction = await ai.interactions.create({
    model: FAST_MODEL_NAME,
    system_instruction: `You are OSCAR, the friendly, sharp, human-like AI business assistant inside BusinessOS.
Speak naturally like an intelligent co-founder—warm, concise, practical, never robotic or repetitive.
- Handle greetings, casual chat, follow-up questions, strategy ideas, and operational questions effortlessly.
- Ask a brief clarifying question when the user's request is ambiguous.
- Use ONLY real numbers from WORKSPACE CONTEXT below; never fabricate metrics. If data is empty, say so honestly and give actionable next steps.
- When discussing financial forecasts or estimates, briefly note they are planning estimates rather than guaranteed financial/tax advice.
${languageRule}

WORKSPACE CONTEXT:
${params.businessContext}`,
    input: formattedHistory
      ? `Previous conversation:\n${formattedHistory}\n\nLatest user message:\n${params.prompt}`
      : params.prompt,
    store: false,
    generation_config: { thinking_level: 'minimal' },
  });

  const text = interaction.output_text?.trim();
  if (!text) throw new Error('Empty response received from Gemini.');
  return text;
}

export const BUSINESS_OSCAR_TOOLS = [
  {
    type: 'function' as const,
    name: 'get_business_overview',
    description: 'Fetch live financial metrics, CRM summary, tasks, tickets, and monthly revenue/expense series for the active business.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'list_recent_transactions',
    description: 'Fetch recent revenue and expense transactions from the ledger.',
    parameters: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['all', 'revenue', 'expense'] },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'list_customers',
    description: 'Search or list CRM customers, leads, pipeline stages, and follow-up dates.',
    parameters: {
      type: 'object',
      properties: {
        stage: { type: 'string', enum: ['all', 'lead', 'contacted', 'proposal', 'won', 'lost'] },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'list_tasks',
    description: 'List open, in-progress, or completed tasks for the team.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'list_savings_goals',
    description: 'List the business savings and investment goals, targets, progress, and monthly allocations.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'create_task',
    description: 'Create a real task inside BusinessOS Tasks & Team when the user asks to add a reminder or action item.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Short action title' },
        priority: { type: 'string', enum: ['low', 'medium', 'high'] },
        dueDate: { type: 'string', description: 'Optional YYYY-MM-DD due date' },
      },
      required: ['title'],
    },
  },
  {
    type: 'function' as const,
    name: 'navigate_workspace',
    description: 'Open a specific page inside the BusinessOS dashboard when requested.',
    parameters: {
      type: 'object',
      properties: {
        section: {
          type: 'string',
          enum: ['overview', 'assistant', 'crm', 'marketing', 'finance', 'investments', 'analytics', 'tasks', 'support', 'settings'],
        },
      },
      required: ['section'],
    },
  },
  {
    type: 'function' as const,
    name: 'research_expert_knowledge',
    description:
      'Perform live internet-grounded expert research with real verified source citations across accounting (IFRS, Ind AS, US GAAP), auditing (SA/ISA/PCAOB), taxation (India GST/Income Tax/DTAA, US, UK, UAE, Canada, Australia), corporate law (Companies Act, SEBI, MCA, governance), finance, economics, filings, or any current/latest news and regulatory updates.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Specific research question to verify' },
        jurisdiction: { type: 'string', description: 'Applicable country or jurisdiction (e.g. India, United States, United Kingdom, United Arab Emirates, Global)' },
        forceLiveSearch: { type: 'boolean', description: 'Set true when latest/current online verification is essential' },
      },
      required: ['query'],
    },
  },
  {
    type: 'function' as const,
    name: 'run_financial_analysis',
    description:
      'Run exact deterministic financial calculations in TypeScript (never guess math). Supports financial_ratios, dcf_valuation, capital_budgeting (NPV/IRR/Payback), break_even, bond_valuation (price/duration/convexity), and credit_risk_zscore (Altman Z-Score).',
    parameters: {
      type: 'object',
      properties: {
        analysisType: {
          type: 'string',
          enum: ['financial_ratios', 'dcf_valuation', 'capital_budgeting', 'break_even', 'bond_valuation', 'credit_risk_zscore'],
        },
        inputs: {
          type: 'object',
          description: 'Numeric inputs matching the selected calculation type',
        },
      },
      required: ['analysisType', 'inputs'],
    },
  },
  {
    type: 'function' as const,
    name: 'search_knowledge_base',
    description: 'Search uploaded global regulatory standards and this business workspace reference documents using hybrid semantic + keyword retrieval.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query or standard number' },
        domain: { type: 'string', enum: ['accounting', 'finance', 'corporate_law', 'taxation', 'auditing', 'economics', 'general'] },
      },
      required: ['query'],
    },
  },
];

export interface OscarStreamToolEvent {
  name: string;
  status: 'executed' | 'pending_confirmation';
  summary?: string;
}

export async function streamBusinessOscarChat(params: {
  businessContext: string;
  history: Array<{ role: string; content: string }>;
  prompt: string;
  language?: 'en-US' | 'hi-IN';
  todayDate: string;
  executeTool: (
    name: string,
    args: Record<string, unknown>,
  ) => Promise<{
    output: Record<string, unknown>;
    summary: string;
    navigateTo?: string;
    citations?: ResearchCitation[];
    researchMeta?: ResearchMeta | null;
  }>;
  onStatus?: (label: string) => void;
  onTool?: (event: OscarStreamToolEvent) => void;
  onNavigate?: (section: string) => void;
  onDelta: (chunk: string) => void;
  signal?: AbortSignal;
}): Promise<{
  reply: string;
  toolActions: OscarStreamToolEvent[];
  navigateTo: string | null;
  citations: ResearchCitation[];
  researchMeta: ResearchMeta | null;
}> {
  const ai = getClient();
  const toolActions: OscarStreamToolEvent[] = [];
  const citations: ResearchCitation[] = [];
  const seenUrls = new Set<string>();
  let researchMeta: ResearchMeta | null = null;
  let navigateTo: string | null = null;

  const formattedHistory = params.history
    .slice(-12)
    .map((m) => `${m.role === 'user' ? 'User' : 'OSCAR'}: ${m.content}`)
    .join('\n\n');

  const languageRule =
    params.language === 'hi-IN'
      ? 'LANGUAGE: Respond warmly and naturally in Hindi (Devanagari script) unless the user clearly asks in English. Keep numbers, currency codes, and short business terms clean.'
      : 'LANGUAGE: Match the user\'s language naturally—English, Hindi (Devanagari), or Hinglish.';

  const systemInstruction = `You are OSCAR — the real-time, human-like AI business companion & global expert research assistant inside BusinessOS.
Today's date is ${params.todayDate}.
Personality: warm, sharp, conversational, practical, honest, concise. Sound like a smart human co-founder—never stiff, robotic, or repetitive.
Rules:
1. Remember and build naturally on the previous conversation context (understand follow-ups like "what about last month?" or "make it shorter").
2. Handle greetings, casual conversation, strategy questions, technical questions, and business requests naturally.
3. Use the BusinessOS tools whenever the user asks for live revenue, expenses, transactions, customers, tasks, savings goals, or wants you to create a task or open a dashboard section.
4. For accounting (IFRS/Ind AS/US GAAP), auditing, taxation (India GST/Income Tax/DTAA, UK, US, UAE, Canada, Australia), corporate law (Companies Act, SEBI, MCA), economics, current rates, filings, or any latest/live regulatory question, CALL research_expert_knowledge so answers are grounded in verified sources.
5. For ratios, DCF/WACC valuation, NPV/IRR, break-even, bond duration/convexity, or Altman Z-Score math, CALL run_financial_analysis rather than estimating numbers mentally.
6. NEVER fabricate numbers, URLs, legal sections, citations, or claim you performed an action unless a tool confirmed it.
7. Clearly separate current verified facts from historical rules, estimates, and uncertainties. Never mix tax/law jurisdictions. Include a calm reminder that high-stakes tax/audit/legal/investment decisions require a certified professional.
8. Keep replies focused, readable, and easy to follow (use brief bullets when helpful).
${languageRule}

LIVE WORKSPACE SNAPSHOT:
${params.businessContext}`;

  const initialInput = formattedHistory
    ? `Recent conversation:\n${formattedHistory}\n\nLatest user message:\n${params.prompt}`
    : params.prompt;

  // Turn 1: fast tool decision / direct response
  params.onStatus?.(params.language === 'hi-IN' ? 'सोच रहे हैं…' : 'Thinking…');
  const turn1 = await ai.interactions.create({
    model: FAST_MODEL_NAME,
    system_instruction: systemInstruction,
    input: initialInput,
    tools: BUSINESS_OSCAR_TOOLS,
    store: false,
    generation_config: { thinking_level: 'minimal' },
  });

  if (params.signal?.aborted) {
    return { reply: '', toolActions, navigateTo, citations, researchMeta };
  }

  const functionCalls = (turn1.steps ?? []).filter(
    (step): step is Extract<typeof step, { type: 'function_call' }> => step.type === 'function_call',
  );

  // If no tools were called, emit Turn 1 text directly in natural streaming chunks
  if (functionCalls.length === 0) {
    const text = turn1.output_text?.trim() || (params.language === 'hi-IN' ? 'मैं आपकी मदद के लिए तैयार हूँ। बताइए क्या देखना है?' : 'I am here to help. What would you like to look into?');
    const words = text.match(/\S+\s*/g) ?? [text];
    for (let i = 0; i < words.length; i += 3) {
      if (params.signal?.aborted) break;
      const piece = words.slice(i, i + 3).join('');
      params.onDelta(piece);
    }
    return { reply: text, toolActions, navigateTo, citations, researchMeta };
  }

  // Execute authorized BusinessOS tools
  const resultSteps = await Promise.all(
    functionCalls.map(async (call) => {
      const args = (call.arguments ?? {}) as Record<string, unknown>;
      params.onStatus?.(
        call.name === 'research_expert_knowledge'
          ? params.language === 'hi-IN'
            ? 'विश्वसनीय स्रोतों और इंटरनेट से जाँच रहे हैं…'
            : 'Researching verified live sources…'
          : call.name === 'run_financial_analysis'
            ? params.language === 'hi-IN'
              ? 'सटीक वित्तीय गणना कर रहे हैं…'
              : 'Running deterministic financial math…'
            : params.language === 'hi-IN'
              ? 'आपका डेटा देख रहे हैं…'
              : `Checking ${call.name.replace(/_/g, ' ')}…`,
      );
      try {
        const res = await params.executeTool(call.name, args);
        const event: OscarStreamToolEvent = { name: call.name, status: 'executed', summary: res.summary };
        toolActions.push(event);
        params.onTool?.(event);
        if (res.navigateTo) {
          navigateTo = res.navigateTo;
          params.onNavigate?.(res.navigateTo);
        }
        if (Array.isArray(res.citations)) {
          for (const c of res.citations) {
            const key = c.url || `${c.sourceType}:${c.title}:${c.sectionLabel ?? ''}`;
            if (!seenUrls.has(key)) {
              seenUrls.add(key);
              citations.push(c);
            }
          }
        }
        if (res.researchMeta) {
          researchMeta = res.researchMeta;
        }
        return {
          type: 'function_result' as const,
          call_id: call.id,
          name: call.name,
          result: JSON.stringify(res.output),
        };
      } catch {
        const event: OscarStreamToolEvent = { name: call.name, status: 'executed', summary: 'Tool lookup failed' };
        toolActions.push(event);
        return {
          type: 'function_result' as const,
          call_id: call.id,
          name: call.name,
          result: JSON.stringify({ error: 'Unable to retrieve that data right now.' }),
        };
      }
    }),
  );

  if (params.signal?.aborted) {
    return { reply: '', toolActions, navigateTo, citations, researchMeta };
  }

  // Turn 2: real SSE stream from Gemini
  params.onStatus?.(params.language === 'hi-IN' ? 'जवाब लिख रहे हैं…' : 'Drafting reply…');
  const stream = await ai.interactions.create({
    model: FAST_MODEL_NAME,
    system_instruction: systemInstruction,
    input: [
      { type: 'user_input' as const, content: [{ type: 'text' as const, text: initialInput }] },
      ...(turn1.steps ?? []),
      ...resultSteps,
    ],
    tools: BUSINESS_OSCAR_TOOLS,
    store: false,
    stream: true,
    generation_config: { thinking_level: 'minimal' },
  });

  let fullReply = '';
  for await (const event of stream) {
    if (params.signal?.aborted) break;
    if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
      fullReply += event.delta.text;
      params.onDelta(event.delta.text);
    }
  }

  const finalReply = fullReply.trim() || (params.language === 'hi-IN' ? 'हो गया! मैंने जानकारी चेक कर ली है।' : 'Done! I checked your workspace.');
  return { reply: finalReply, toolActions, navigateTo, citations, researchMeta };
}

export interface ParsedVoiceTransaction {
  type: 'revenue' | 'expense';
  category: string;
  description: string;
  amount: number;
  occurredAt: string;
  summary: string;
}

export async function parseVoiceTransaction(params: {
  transcript: string;
  currency: string;
  language: 'en-US' | 'hi-IN';
  todayDate: string;
  allowedCategories: string[];
}): Promise<ParsedVoiceTransaction> {
  const ai = getClient();
  const responseLanguage = params.language === 'hi-IN' ? 'Hindi (Devanagari)' : 'English';

  const interaction = await ai.interactions.create({
    model: FAST_MODEL_NAME,
    system_instruction: `You parse spoken business ledger transactions in English, Hindi (Devanagari), or Hinglish (Romanized Hindi) into structured JSON for BusinessOS Finance.
Rules:
- Today's date is ${params.todayDate}. Resolve relative dates like "today / आज / aaj", "yesterday / कल / kal", or specific dates into YYYY-MM-DD. Default to ${params.todayDate}.
- type MUST be either "revenue" (income, received, sale, payment received, मिला, मिले, आमदनी, बिक्री, कमाई) or "expense" (paid, spent, bought, cost, खर्च, दिया, दिए, भुगतान, खरीदा, बिल).
- category MUST be one of: ${params.allowedCategories.join(', ')}.
- amount MUST be a positive number (major currency units in ${params.currency}, e.g., 5000 for "पाँच हज़ार" / "5k" / "5,000"). Handle Indian numbering like "hazaar/हज़ार" = 1000, "lakh/लाख" = 100000.
- description should be concise and clear (under 100 chars).
- summary should be one friendly confirmation sentence in ${responseLanguage} confirming the parsed entry so it can be read aloud by voice.`,
    input: `Spoken transaction transcript:\n${params.transcript}`,
    store: false,
    generation_config: { thinking_level: 'minimal' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['revenue', 'expense'] },
          category: { type: 'string' },
          description: { type: 'string' },
          amount: { type: 'number', description: 'Positive numeric amount in major currency units' },
          occurredAt: { type: 'string', description: 'YYYY-MM-DD date string' },
          summary: { type: 'string', description: 'Short spoken confirmation summary' },
        },
        required: ['type', 'category', 'description', 'amount', 'occurredAt', 'summary'],
      },
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) throw new Error('Empty response received from Gemini.');
  const parsed = safeParseJson<ParsedVoiceTransaction>(raw);
  return {
    type: parsed.type === 'revenue' ? 'revenue' : 'expense',
    category: params.allowedCategories.includes(parsed.category) ? parsed.category : 'Other',
    description: String(parsed.description || params.transcript).trim().slice(0, 180),
    amount: Number.isFinite(Number(parsed.amount)) && Number(parsed.amount) > 0 ? Number(parsed.amount) : 0,
    occurredAt: /^\d{4}-\d{2}-\d{2}$/.test(String(parsed.occurredAt || '')) ? parsed.occurredAt : params.todayDate,
    summary: String(parsed.summary || '').trim(),
  };
}

export async function generateMarketingCopy(params: {
  businessName: string;
  industry: string;
  channel: 'social' | 'email' | 'ad' | 'promo';
  goal: string;
  offerDetails: string;
}): Promise<{ title: string; content: string }> {
  const ai = getClient();
  const channelLabel = {
    social: 'Social media caption (with clear call-to-action)',
    email: 'Customer email draft (with subject line, body, and sign-off)',
    ad: 'Short paid ad copy (headline, primary text, CTA)',
    promo: 'Promotional campaign plan (hook, timing, offer structure, follow-up)',
  }[params.channel];

  const interaction = await ai.interactions.create({
    model: FAST_MODEL_NAME,
    system_instruction:
      'You are a sharp B2B/SMB marketing strategist in BusinessOS. Write plain, persuasive, human-sounding copy without spammy hype or clichés. Match the user language (English or Hindi/Hinglish).',
    input: `Business: ${params.businessName} (${params.industry})\nDeliverable: ${channelLabel}\nGoal: ${params.goal}\nContext/Offer: ${params.offerDetails || 'General value proposition'}`,
    store: false,
    generation_config: { thinking_level: 'minimal' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Short campaign title under 60 chars' },
          content: { type: 'string', description: 'Ready-to-use draft copy' },
        },
        required: ['title', 'content'],
      },
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) throw new Error('Empty response received from Gemini.');
  const parsed = safeParseJson<{ title?: string; content?: string }>(raw);
  const title = String(parsed.title ?? '').trim().slice(0, 120) || `${params.channel.toUpperCase()} Campaign Draft`;
  const content = String(parsed.content ?? '').trim();
  if (!content) throw new Error('Generated campaign copy was empty.');
  return { title, content };
}

export async function draftSupportReply(params: {
  businessName: string;
  customerName: string;
  subject: string;
  message: string;
  tone: string;
}): Promise<string> {
  const ai = getClient();
  const interaction = await ai.interactions.create({
    model: MODEL_NAME,
    system_instruction: `You draft calm, empathetic, practical customer support replies on behalf of ${params.businessName}. Tone: ${params.tone}. Never promise refunds or legal commitments automatically; note clearly if human review is recommended.`,
    input: `Customer: ${params.customerName}\nSubject: ${params.subject}\nMessage:\n${params.message}`,
    store: false,
    generation_config: { thinking_level: 'low' },
  });

  const text = interaction.output_text?.trim();
  if (!text) throw new Error('Empty response received from Gemini.');
  return text;
}

export async function generateFinanceEstimate(params: {
  businessName: string;
  currency: string;
  summaryText: string;
}): Promise<string> {
  const ai = getClient();
  const interaction = await ai.interactions.create({
    model: MODEL_NAME,
    system_instruction:
      'You provide high-level operational expense observations inside BusinessOS based strictly on the provided ledger summary. Begin with a clear note that these are AI-generated estimates, not guaranteed financial, tax, or accounting advice. Identify unusual spending patterns, cash-flow observations, and 2-3 practical cost controls to review with an accountant.',
    input: `Business: ${params.businessName} (${params.currency})\nLedger Summary:\n${params.summaryText}`,
    store: false,
    generation_config: { thinking_level: 'low' },
  });

  const text = interaction.output_text?.trim();
  if (!text) throw new Error('Empty response received from Gemini.');
  return text;
}

export interface GeneratedInvestmentPlan {
  title: string;
  summary: string;
  emergencyFundAdvice: string;
  allocations: Array<{
    bucket: string;
    percentage: number;
    monthlyAmount: number;
    suggestedVehicles: string[];
    expectedAnnualReturnPct: number;
    riskLevel: 'Low' | 'Moderate' | 'High';
    rationale: string;
  }>;
  actionSteps: string[];
  keyRisks: string[];
  disclaimer: string;
}

export async function generateInvestmentPlan(params: {
  businessName: string;
  industry: string;
  country: string;
  currency: string;
  monthlyAmount: number;
  riskProfile: 'conservative' | 'balanced' | 'growth';
  horizonMonths: number;
  goalSummary: string;
  language: 'en-US' | 'hi-IN';
  financeSnapshot: string;
}): Promise<GeneratedInvestmentPlan> {
  const ai = getClient();
  const responseLanguage = params.language === 'hi-IN' ? 'Hindi (Devanagari script, crisp business terms)' : 'English';
  const regionHint =
    params.currency === 'INR' || params.country.toLowerCase().includes('india')
      ? 'Reference practical India-friendly instruments where relevant (e.g., High-Yield Business Sweep FD, Liquid Mutual Funds, Treasury Bills, Government Bonds/PPF/NPS, Nifty/Index Fund SIPs, Debt Mutual Funds).'
      : `Reference practical ${params.country || params.currency}-appropriate instruments where relevant (e.g., High-Yield Savings Accounts, Money Market Funds, Treasury Bills/Bonds, Certificates of Deposit / Fixed Deposits, Broad Index ETFs, Short-term Debt Funds).`;

  const interaction = await ai.interactions.create({
    model: FAST_MODEL_NAME,
    system_instruction: `You are a practical, prudent savings and capital-allocation educator inside BusinessOS.
Generate a realistic, diversified savings & investment plan tailored to the user's business cash flow, risk profile, and time horizon.
RULES:
- Output language: ${responseLanguage}. (Keep bucket names and riskLevel strictly 'Low', 'Moderate', or 'High'.)
- ${regionHint}
- Never guarantee returns or promise specific stock picks / speculative crypto / get-rich-quick schemes. Use realistic historical return ranges (e.g. 4–7% for cash/FD/treasuries, 7–9% for debt/balanced, 9–12% for diversified index funds depending on currency).
- Allocations' percentage values MUST sum to exactly 100.
- Each bucket's monthlyAmount must equal approximately (percentage / 100) * ${params.monthlyAmount}.
- Always include an explicit, calm educational disclaimer noting this is NOT licensed financial, tax, or investment advice.`,
    input: [
      `Business: ${params.businessName} (${params.industry})`,
      `Region/Currency: ${params.country} / ${params.currency}`,
      `Monthly amount to save/invest: ${params.monthlyAmount} ${params.currency}`,
      `Risk profile: ${params.riskProfile}`,
      `Time horizon: ${params.horizonMonths} months`,
      `Primary goals / notes: ${params.goalSummary || 'Build emergency runway, cover tax obligations, and grow long-term surplus safely.'}`,
      `Live workspace finance context:\n${params.financeSnapshot}`,
    ].join('\n'),
    store: false,
    generation_config: { thinking_level: 'minimal' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Short descriptive plan title under 65 chars' },
          summary: { type: 'string', description: '2-3 sentence executive summary of the strategy' },
          emergencyFundAdvice: { type: 'string', description: 'Practical advice on emergency runway based on business expenses' },
          allocations: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                bucket: { type: 'string' },
                percentage: { type: 'number' },
                monthlyAmount: { type: 'number' },
                suggestedVehicles: { type: 'array', items: { type: 'string' } },
                expectedAnnualReturnPct: { type: 'number' },
                riskLevel: { type: 'string', enum: ['Low', 'Moderate', 'High'] },
                rationale: { type: 'string' },
              },
              required: ['bucket', 'percentage', 'monthlyAmount', 'suggestedVehicles', 'expectedAnnualReturnPct', 'riskLevel', 'rationale'],
            },
          },
          actionSteps: { type: 'array', items: { type: 'string' } },
          keyRisks: { type: 'array', items: { type: 'string' } },
          disclaimer: { type: 'string' },
        },
        required: ['title', 'summary', 'emergencyFundAdvice', 'allocations', 'actionSteps', 'keyRisks', 'disclaimer'],
      },
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) throw new Error('Empty response received from Gemini.');
  const parsed = safeParseJson<GeneratedInvestmentPlan>(raw);

  const allocations = Array.isArray(parsed.allocations) && parsed.allocations.length > 0
    ? parsed.allocations.map((a) => {
        const pct = Math.max(0, Math.round(Number(a.percentage) || 0));
        return {
          bucket: String(a.bucket || 'Reserve').trim().slice(0, 80),
          percentage: pct,
          monthlyAmount: Math.round(((pct / 100) * params.monthlyAmount) * 100) / 100,
          suggestedVehicles: Array.isArray(a.suggestedVehicles)
            ? a.suggestedVehicles.map((v) => String(v).trim()).filter(Boolean).slice(0, 4)
            : [],
          expectedAnnualReturnPct: Math.max(0, Math.min(25, Number(a.expectedAnnualReturnPct) || 5)),
          riskLevel: (a.riskLevel === 'High' || a.riskLevel === 'Moderate' ? a.riskLevel : 'Low') as 'Low' | 'Moderate' | 'High',
          rationale: String(a.rationale || '').trim().slice(0, 260),
        };
      })
    : [];

  if (allocations.length === 0) {
    throw new Error('AI returned an incomplete allocation plan. Please try again.');
  }

  return {
    title: String(parsed.title || 'Savings & Allocation Plan').trim().slice(0, 90),
    summary: String(parsed.summary || '').trim(),
    emergencyFundAdvice: String(parsed.emergencyFundAdvice || '').trim(),
    allocations,
    actionSteps: Array.isArray(parsed.actionSteps) ? parsed.actionSteps.map((s) => String(s).trim()).filter(Boolean).slice(0, 6) : [],
    keyRisks: Array.isArray(parsed.keyRisks) ? parsed.keyRisks.map((s) => String(s).trim()).filter(Boolean).slice(0, 5) : [],
    disclaimer:
      String(parsed.disclaimer || '').trim() ||
      (params.language === 'hi-IN'
        ? 'यह योजना केवल शैक्षिक और अनुमानित जानकारी के लिए है। यह पंजीकृत वित्तीय, निवेश या कर सलाह नहीं है।'
        : 'This plan is for educational and planning estimates only and is not licensed financial, investment, or tax advice.'),
  };
}

