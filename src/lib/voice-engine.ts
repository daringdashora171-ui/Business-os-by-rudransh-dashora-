import { authFetch } from './firebase';

export type VoiceLang = 'en-US' | 'hi-IN';

export type NeuralVoiceName = 'Charon' | 'Puck' | 'Kore' | 'Fenrir' | 'Zephyr';

export type VoiceConversationState =
  | 'idle'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'completed'
  | 'reconnecting'
  | 'unavailable';

export interface VoiceDiagnosticEntry {
  at: string;
  event: string;
  sessionId: number;
  detail?: string;
}

export interface VoiceEngineSnapshot {
  state: VoiceConversationState;
  engine: 'neural' | 'browser' | null;
  activeSessionId: number;
  chunkIndex: number;
  chunkTotal: number;
  messageId: number | null;
  error: string | null;
  lastStopReason: string | null;
}

export interface SpeakOptions {
  messageId?: number | null;
  voiceName?: string;
  neuralVoice?: NeuralVoiceName;
  onStart?: () => void;
  onChunk?: (index: number, total: number) => void;
  onReconnecting?: (message: string) => void;
  onEnd?: () => void;
  onCancel?: () => void;
  onError?: (message: string) => void;
}

const NEURAL_VOICES = new Set<string>(['Charon', 'Puck', 'Kore', 'Fenrir', 'Zephyr']);

const DIAGNOSTIC_LIMIT = 80;
const CHUNK_TARGET_CHARS = 240;
const CHUNK_MAX_CHARS = 380;
const BROWSER_CHUNK_MAX_CHARS = 190;
const PREFETCH_AHEAD = 2;

const ABBREVIATIONS = new Set([
  'mr',
  'mrs',
  'ms',
  'dr',
  'prof',
  'sr',
  'jr',
  'rs',
  're',
  'no',
  'st',
  'ave',
  'rd',
  'co',
  'inc',
  'ltd',
  'pvt',
  'vs',
  'etc',
  'e.g',
  'i.e',
  'eg',
  'ie',
  'approx',
  'dept',
  'est',
  'fig',
  'jan',
  'feb',
  'mar',
  'apr',
  'jun',
  'jul',
  'aug',
  'sep',
  'sept',
  'oct',
  'nov',
  'dec',
]);

// ---------------------------------------------------------------------------
// Text Normalization & Sentence-Boundary Chunking (NO truncation!)
// ---------------------------------------------------------------------------

export function cleanTextForSpeech(rawText: string): string {
  return rawText
    // Replace fenced code blocks with a brief spoken marker rather than dumping syntax
    .replace(/```[\s\S]*?```/g, ' ')
    // Inline code backticks
    .replace(/`([^`]+)`/g, '$1')
    // Markdown links -> label only
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    // Raw URLs -> concise word
    .replace(/https?:\/\/\S+/gi, 'link')
    // Markdown headings / bold / italic / strikethrough markers
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, '')
    .replace(/[*_~]+/g, '')
    // Convert bullet lines into clean sentence endings if they lack punctuation
    .replace(/^[ \t]*[-•*][ \t]+/gm, '')
    // Convert numbered list prefixes nicely
    .replace(/^[ \t]*(\d+)\.[ \t]+/gm, '$1) ')
    // Remove box-drawing / decorative dividers
    .replace(/[-=─—]{3,}/g, ' ')
    // Clean common emojis/symbols that sound robotic while preserving Devanagari, Latin, digits, currency, punctuation
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
    // Keep sentence newlines readable as pauses
    .replace(/\r?\n{2,}/g, '. ')
    .replace(/\r?\n/g, '. ')
    // Normalize repeated punctuation & whitespace
    .replace(/\.{2,}/g, '…')
    .replace(/([.!?।॥])\s*\./g, '$1')
    .replace(/\s+([,.;:!?।॥])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitLongSegmentByClauses(segment: string, maxChars: number): string[] {
  const trimmed = segment.trim();
  if (trimmed.length <= maxChars) return trimmed ? [trimmed] : [];

  // Prefer natural clause delimiters first: semicolon, colon, em-dash, comma, Hindi conjunctions
  const parts: string[] = [];
  let remaining = trimmed;

  while (remaining.length > maxChars) {
    const windowSlice = remaining.slice(0, maxChars);
    let splitIdx = -1;

    // Look backward for strong clause boundaries inside the back half of the window
    const minSearch = Math.floor(maxChars * 0.4);
    for (let i = windowSlice.length - 1; i >= minSearch; i -= 1) {
      const ch = windowSlice[i];
      if (ch === ';' || ch === ':' || ch === '—' || ch === '–' || ch === ',') {
        splitIdx = i + 1;
        break;
      }
    }

    // Try Hindi/English conjunction boundary if no punctuation found
    if (splitIdx === -1) {
      const conjRegex = /\s+(?:and|but|or|because|which|while|however|और|लेकिन|पर|या|क्योंकि|जिससे|तो)\s+/gi;
      let match: RegExpExecArray | null;
      while ((match = conjRegex.exec(windowSlice)) !== null) {
        if (match.index >= minSearch) {
          splitIdx = match.index;
        }
      }
    }

    // Last resort: clean word boundary (never cut mid-word!)
    if (splitIdx === -1) {
      splitIdx = windowSlice.lastIndexOf(' ');
      if (splitIdx <= 0) splitIdx = maxChars;
    }

    const head = remaining.slice(0, splitIdx).trim();
    if (head) parts.push(head);
    remaining = remaining.slice(splitIdx).trim();
  }

  if (remaining) parts.push(remaining);
  return parts;
}

export function splitIntoSpeechChunks(
  rawText: string,
  options?: { targetChars?: number; maxChars?: number },
): string[] {
  const targetChars = options?.targetChars ?? CHUNK_TARGET_CHARS;
  const maxChars = options?.maxChars ?? CHUNK_MAX_CHARS;
  const cleaned = cleanTextForSpeech(rawText);
  if (!cleaned) return [];

  // Walk character-by-character so we respect decimals (12.5), abbreviations (Rs. / Mr. / e.g.), and Devanagari danda (। / ॥)
  const sentences: string[] = [];
  let buf = '';

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    buf += ch;

    const isDevanagariEnd = ch === '।' || ch === '॥';
    const isLatinEnd = ch === '.' || ch === '!' || ch === '?' || ch === '…';
    if (!isDevanagariEnd && !isLatinEnd) continue;

    const next = cleaned[i + 1] ?? '';
    const prev = cleaned[i - 1] ?? '';

    // Do not split inside decimal numbers or currency amounts like 1,250.50
    if (ch === '.' && /\d/.test(prev) && /\d/.test(next)) continue;

    // Require whitespace or end-of-string after punctuation
    if (next && !/\s|["'”’)\]]/.test(next)) continue;

    // Do not split after known abbreviations like "Mr.", "Dr.", "Rs.", "e.g."
    if (ch === '.') {
      const tokenMatch = buf.match(/([A-Za-z.]+)\.$/);
      const token = tokenMatch?.[1]?.toLowerCase().replace(/\.$/, '') ?? '';
      if (ABBREVIATIONS.has(token) || (token.length === 1 && /[a-z]/i.test(token))) {
        continue;
      }
    }

    // Include trailing closing quote/paren with the sentence
    while (i + 1 < cleaned.length && /["'”’)\]]/.test(cleaned[i + 1])) {
      i += 1;
      buf += cleaned[i];
    }

    const sentence = buf.trim();
    if (sentence) {
      sentences.push(...splitLongSegmentByClauses(sentence, maxChars));
    }
    buf = '';
  }

  const tail = buf.trim();
  if (tail) {
    sentences.push(...splitLongSegmentByClauses(tail, maxChars));
  }

  // Merge tiny consecutive sentences into natural rhythmic chunks without exceeding maxChars
  const merged: string[] = [];
  let current = '';
  for (const s of sentences) {
    if (!current) {
      current = s;
      continue;
    }
    const candidate = `${current} ${s}`;
    // Keep the FIRST chunk shorter for ultra-fast time-to-first-audio!
    const effectiveTarget = merged.length === 0 ? Math.min(targetChars, 170) : targetChars;
    if (candidate.length <= effectiveTarget || (current.length < 48 && candidate.length <= maxChars)) {
      current = candidate;
    } else {
      merged.push(current);
      current = s;
    }
  }
  if (current) merged.push(current);

  return merged;
}

// ---------------------------------------------------------------------------
// Base64 -> ArrayBuffer Helper
// ---------------------------------------------------------------------------

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

// ---------------------------------------------------------------------------
// Voice Preference Storage
// ---------------------------------------------------------------------------

const VOICE_LANG_KEY = 'businessos_voice_lang';
const VOICE_NAME_KEY = 'businessos_voice_name';
const CONTINUOUS_KEY = 'businessos_voice_continuous';

export function getSavedVoiceLang(): VoiceLang {
  try {
    return localStorage.getItem(VOICE_LANG_KEY) === 'hi-IN' ? 'hi-IN' : 'en-US';
  } catch {
    return 'en-US';
  }
}

export function saveVoiceLang(lang: VoiceLang): void {
  try {
    localStorage.setItem(VOICE_LANG_KEY, lang);
  } catch {
    // ignore
  }
}

export function getSavedVoiceName(): string {
  try {
    return localStorage.getItem(VOICE_NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveVoiceName(name: string): void {
  try {
    localStorage.setItem(VOICE_NAME_KEY, name);
  } catch {
    // ignore
  }
}

export function getSavedContinuousMode(): boolean {
  try {
    return localStorage.getItem(CONTINUOUS_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveContinuousMode(enabled: boolean): void {
  try {
    localStorage.setItem(CONTINUOUS_KEY, enabled ? '1' : '0');
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// Browser SpeechSynthesis Utilities (Hardened Fallback)
// ---------------------------------------------------------------------------

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

let voicesLoadedPromise: Promise<SpeechSynthesisVoice[]> | null = null;

function ensureVoicesLoaded(timeoutMs = 700): Promise<SpeechSynthesisVoice[]> {
  if (!isSpeechSynthesisSupported()) return Promise.resolve([]);
  const existing = window.speechSynthesis.getVoices();
  if (existing.length > 0) return Promise.resolve(existing);
  if (voicesLoadedPromise) return voicesLoadedPromise;

  voicesLoadedPromise = new Promise<SpeechSynthesisVoice[]>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.speechSynthesis.removeEventListener?.('voiceschanged', finish);
      resolve(window.speechSynthesis.getVoices());
    };
    window.speechSynthesis.addEventListener?.('voiceschanged', finish);
    window.setTimeout(finish, timeoutMs);
  });

  return voicesLoadedPromise;
}

export function getAvailableVoices(lang: VoiceLang): SpeechSynthesisVoice[] {
  if (!isSpeechSynthesisSupported()) return [];
  const voices = window.speechSynthesis.getVoices();
  const targetPrefix = lang === 'hi-IN' ? 'hi' : 'en';
  const filtered = voices.filter((v) => v.lang.toLowerCase().startsWith(targetPrefix));
  return filtered.length > 0 ? filtered : voices.slice(0, 12);
}

function pickBrowserVoice(
  voices: SpeechSynthesisVoice[],
  lang: VoiceLang,
  preferredName?: string,
): SpeechSynthesisVoice | null {
  if (!voices.length) return null;

  const saved = preferredName ?? getSavedVoiceName();
  if (saved && !NEURAL_VOICES.has(saved)) {
    const match = voices.find((v) => v.name === saved);
    if (match) return match;
  }

  if (lang === 'hi-IN') {
    return (
      voices.find((v) => v.lang.toLowerCase() === 'hi-in') ??
      voices.find((v) => v.lang.toLowerCase().startsWith('hi')) ??
      voices.find((v) => v.lang.toLowerCase() === 'en-in') ??
      null
    );
  }
  return (
    voices.find((v) => v.lang.toLowerCase() === 'en-in') ??
    voices.find((v) => v.lang.toLowerCase() === 'en-us') ??
    voices.find((v) => v.lang.toLowerCase().startsWith('en')) ??
    null
  );
}

// ---------------------------------------------------------------------------
// Singleton OscarVoiceEngine
// ---------------------------------------------------------------------------

type SnapshotListener = (snapshot: VoiceEngineSnapshot) => void;

class OscarVoiceEngine {
  private audioCtx: AudioContext | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private activeFallbackAudio: HTMLAudioElement | null = null;
  private activeAbortController: AbortController | null = null;
  // GC-safe references to live browser utterances (fixes Chrome mid-speech drop bug!)
  private heldUtterances = new Set<SpeechSynthesisUtterance>();
  private browserKeepAliveTimer: number | null = null;
  private completedResetTimer: number | null = null;

  private sessionId = 0;
  private currentOptions: SpeakOptions | null = null;
  private listeners = new Set<SnapshotListener>();
  private diagnostics: VoiceDiagnosticEntry[] = [];
  private neuralUnavailableUntil = 0;

  private snapshot: VoiceEngineSnapshot = {
    state: 'idle',
    engine: null,
    activeSessionId: 0,
    chunkIndex: 0,
    chunkTotal: 0,
    messageId: null,
    error: null,
    lastStopReason: null,
  };

  constructor() {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          void this.resumeAudioContextIfNeeded();
        }
      });
    }
  }

  private log(event: string, sessionId: number, detail?: string): void {
    const entry: VoiceDiagnosticEntry = {
      at: new Date().toISOString(),
      event,
      sessionId,
      detail,
    };
    this.diagnostics.push(entry);
    if (this.diagnostics.length > DIAGNOSTIC_LIMIT) {
      this.diagnostics.splice(0, this.diagnostics.length - DIAGNOSTIC_LIMIT);
    }
    if (typeof console !== 'undefined') {
      console.debug(`[OSCAR Voice #${sessionId}] ${event}${detail ? ` — ${detail}` : ''}`);
    }
  }

  public getDiagnostics(): VoiceDiagnosticEntry[] {
    return [...this.diagnostics];
  }

  public getSnapshot(): VoiceEngineSnapshot {
    return { ...this.snapshot };
  }

  public subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(patch: Partial<VoiceEngineSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    const copy = this.getSnapshot();
    for (const listener of this.listeners) {
      try {
        listener(copy);
      } catch {
        // never let a subscriber crash audio playback
      }
    }
  }

  public setConversationState(state: VoiceConversationState, error: string | null = null): void {
    // Never overwrite active speaking state with idle/completed accidentally
    if (
      (state === 'completed' || state === 'idle') &&
      this.snapshot.state === 'speaking' &&
      this.activeSources.size > 0
    ) {
      return;
    }
    if (this.completedResetTimer) {
      window.clearTimeout(this.completedResetTimer);
      this.completedResetTimer = null;
    }
    this.emit({ state, error });
  }

  private getOrCreateAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!this.audioCtx || this.audioCtx.state === 'closed') {
      this.audioCtx = new Ctor();
      this.audioCtx.onstatechange = () => {
        this.log('audio_context_state', this.sessionId, this.audioCtx?.state ?? 'unknown');
      };
    }
    return this.audioCtx;
  }

  public async unlockAudio(): Promise<void> {
    const ctx = this.getOrCreateAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
        this.log('audio_unlocked', this.sessionId, ctx.state);
      } catch {
        // browser may still require a subsequent gesture
      }
    }
    // Play a 1-sample silent buffer on iOS/Android to warm the audio session
    try {
      const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // ignore
    }
  }

  private async resumeAudioContextIfNeeded(): Promise<void> {
    if (!this.audioCtx || this.audioCtx.state !== 'suspended') return;
    try {
      await this.audioCtx.resume();
      this.log('audio_resumed', this.sessionId, 'visibilitychange');
    } catch {
      // ignore
    }
  }

  private stopBrowserKeepAlive(): void {
    if (this.browserKeepAliveTimer !== null) {
      window.clearInterval(this.browserKeepAliveTimer);
      this.browserKeepAliveTimer = null;
    }
  }

  private startBrowserKeepAlive(sid: number): void {
    this.stopBrowserKeepAlive();
    // Chrome/Chromium silently halts SpeechSynthesis after ~15s unless paused & resumed every ~10s
    this.browserKeepAliveTimer = window.setInterval(() => {
      if (sid !== this.sessionId || !isSpeechSynthesisSupported()) {
        this.stopBrowserKeepAlive();
        return;
      }
      if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
        try {
          window.speechSynthesis.pause();
          window.speechSynthesis.resume();
        } catch {
          // ignore
        }
      }
    }, 10_000);
  }

  public stop(reason: 'user_interrupt' | 'user_cancel' | 'new_turn' | 'error' = 'user_cancel'): void {
    const prevSession = this.sessionId;
    const prevOptions = this.currentOptions;
    this.sessionId += 1; // invalidates every pending async fetch/decode/onended callback
    this.currentOptions = null;

    if (this.completedResetTimer) {
      window.clearTimeout(this.completedResetTimer);
      this.completedResetTimer = null;
    }

    this.activeAbortController?.abort();
    this.activeAbortController = null;

    for (const src of this.activeSources) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // already stopped
      }
    }
    this.activeSources.clear();

    if (this.activeFallbackAudio) {
      try {
        this.activeFallbackAudio.pause();
        this.activeFallbackAudio.src = '';
      } catch {
        // ignore
      }
      this.activeFallbackAudio = null;
    }

    this.stopBrowserKeepAlive();
    this.heldUtterances.clear();
    if (isSpeechSynthesisSupported()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }

    const wasActive =
      this.snapshot.state === 'speaking' ||
      this.snapshot.state === 'reconnecting' ||
      this.snapshot.chunkTotal > 0;

    if (wasActive) {
      this.log('stopped', prevSession, reason);
      prevOptions?.onCancel?.();
    }

    this.emit({
      state: 'idle',
      engine: null,
      chunkIndex: 0,
      chunkTotal: 0,
      messageId: null,
      lastStopReason: reason,
    });
  }

  private async fetchNeuralChunkWav(
    text: string,
    lang: VoiceLang,
    voice: NeuralVoiceName,
    signal: AbortSignal,
    sid: number,
  ): Promise<ArrayBuffer> {
    const maxAttempts = 2;
    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      if (signal.aborted || sid !== this.sessionId) {
        throw new DOMException('Aborted', 'AbortError');
      }
      try {
        const res = await authFetch('/api/voice/tts', {
          method: 'POST',
          body: JSON.stringify({ text, language: lang, voice }),
          signal,
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          const err = new Error(data.error || `TTS HTTP ${res.status}`);
          // Don't retry permanent client errors or quota exhaustion
          if (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 429 || res.status === 503) {
            (err as Error & { nonRetryable?: boolean }).nonRetryable = true;
            throw err;
          }
          throw err;
        }
        const data = (await res.json()) as { audioBase64?: string; mimeType?: string; latencyMs?: number; cached?: boolean };
        if (!data.audioBase64) {
          throw new Error('Server returned empty TTS audio.');
        }
        this.log(
          'tts_chunk_ready',
          sid,
          `${text.length}ch ${data.cached ? 'cache' : `${data.latencyMs ?? '?'}ms`}`,
        );
        return base64ToArrayBuffer(data.audioBase64);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') throw err;
        lastError = err instanceof Error ? err : new Error(String(err));
        const nonRetryable = Boolean((err as { nonRetryable?: boolean })?.nonRetryable);
        if (nonRetryable || attempt >= maxAttempts) break;

        this.log('tts_chunk_retry', sid, `attempt ${attempt} failed: ${lastError.message}`);
        this.emit({ state: 'reconnecting', error: null });
        this.currentOptions?.onReconnecting?.(
          lang === 'hi-IN' ? 'पुनः कनेक्ट हो रहा है…' : 'Reconnecting voice…',
        );
        await new Promise((r) => window.setTimeout(r, 450 * attempt));
      }
    }

    throw lastError ?? new Error('Neural TTS unavailable.');
  }

  private async playBufferInContext(
    ctx: AudioContext,
    arrayBuffer: ArrayBuffer,
    sid: number,
    scheduledStartAt: number,
  ): Promise<{ endTime: number; done: Promise<void> }> {
    await this.resumeAudioContextIfNeeded();
    // Copy slice because decodeAudioData detaches the passed buffer
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    if (sid !== this.sessionId) {
      return { endTime: ctx.currentTime, done: Promise.resolve() };
    }

    const startAt = Math.max(ctx.currentTime + 0.015, scheduledStartAt);
    const source = ctx.createBufferSource();
    source.buffer = decoded;
    source.connect(ctx.destination);
    this.activeSources.add(source);

    const done = new Promise<void>((resolve) => {
      source.onended = () => {
        this.activeSources.delete(source);
        try {
          source.disconnect();
        } catch {
          // ignore
        }
        resolve();
      };
    });

    source.start(startAt);
    return { endTime: startAt + decoded.duration, done };
  }

  private async playWavViaHtmlAudio(arrayBuffer: ArrayBuffer, sid: number): Promise<void> {
    if (sid !== this.sessionId) return;
    const blob = new Blob([arrayBuffer], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    this.activeFallbackAudio = audio;

    await new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        if (this.activeFallbackAudio === audio) this.activeFallbackAudio = null;
        audio.onended = null;
        audio.onerror = null;
        URL.revokeObjectURL(url);
      };
      audio.onended = () => {
        cleanup();
        resolve();
      };
      audio.onerror = () => {
        cleanup();
        reject(new Error('HTML audio playback failed.'));
      };
      void audio.play().catch((err) => {
        cleanup();
        reject(err instanceof Error ? err : new Error('Audio playback blocked.'));
      });
    });
  }

  private async speakRemainingViaBrowserTts(
    chunks: string[],
    startIdx: number,
    totalCount: number,
    lang: VoiceLang,
    preferredVoiceName: string | undefined,
    sid: number,
    alreadyStarted: boolean,
  ): Promise<boolean> {
    if (!isSpeechSynthesisSupported()) {
      return false;
    }

    // Sub-split into shorter <=190 char sentences so Chrome NEVER hits its 15s cutoff!
    const browserChunks: string[] = [];
    for (let i = startIdx; i < chunks.length; i += 1) {
      browserChunks.push(...splitIntoSpeechChunks(chunks[i], { targetChars: 130, maxChars: BROWSER_CHUNK_MAX_CHARS }));
    }
    if (browserChunks.length === 0) return true;

    const voices = await ensureVoicesLoaded();
    if (sid !== this.sessionId) return false;
    const voice = pickBrowserVoice(voices, lang, preferredVoiceName);

    // Cancel any leftover queue and wait a tick so Chrome does not swallow the first utterance
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
    await new Promise((r) => window.setTimeout(r, 65));
    if (sid !== this.sessionId) return false;

    this.log('fallback_to_browser_tts', sid, `${browserChunks.length} chunks, voice=${voice?.name ?? 'default'}`);
    this.emit({ engine: 'browser', state: 'speaking', error: null });
    this.startBrowserKeepAlive(sid);

    let firedStart = alreadyStarted;

    for (let i = 0; i < browserChunks.length; i += 1) {
      if (sid !== this.sessionId) return false;
      const chunkText = browserChunks[i];
      const displayIdx = Math.min(totalCount, startIdx + i + 1);
      this.emit({ chunkIndex: displayIdx, chunkTotal: totalCount, state: 'speaking' });
      this.currentOptions?.onChunk?.(displayIdx, totalCount);

      const ok = await new Promise<boolean>((resolve) => {
        const utter = new SpeechSynthesisUtterance(chunkText);
        utter.lang = lang;
        utter.rate = lang === 'hi-IN' ? 0.96 : 1.0;
        utter.pitch = 1.0;
        if (voice) utter.voice = voice;

        // Keep strong ref to prevent Chrome GC mid-sentence cancellation!
        this.heldUtterances.add(utter);

        let settled = false;
        const finish = (success: boolean) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(safetyTimer);
          this.heldUtterances.delete(utter);
          resolve(success);
        };

        // Generous safety timeout based on chunk length (~65ms/char + 4s buffer) so slow Hindi voices never cut off
        const safetyMs = Math.max(8_000, chunkText.length * 140 + 4_000);
        const safetyTimer = window.setTimeout(() => {
          this.log('browser_chunk_timeout', sid, `chunk ${i + 1}`);
          finish(true);
        }, safetyMs);

        utter.onstart = () => {
          if (sid !== this.sessionId) {
            finish(false);
            return;
          }
          if (!firedStart) {
            firedStart = true;
            this.currentOptions?.onStart?.();
          }
        };

        utter.onend = () => finish(true);

        utter.onerror = (ev) => {
          const errCode = (ev as SpeechSynthesisErrorEvent)?.error ?? 'unknown';
          if (errCode === 'canceled' || errCode === 'interrupted') {
            this.log('browser_chunk_interrupted', sid, errCode);
            finish(false);
            return;
          }
          this.log('browser_chunk_error', sid, errCode);
          finish(false);
        };

        try {
          window.speechSynthesis.speak(utter);
          // Mobile Safari/Chrome occasionally starts paused
          if (window.speechSynthesis.paused) window.speechSynthesis.resume();
        } catch {
          finish(false);
        }
      });

      if (!ok) {
        this.stopBrowserKeepAlive();
        return false;
      }
    }

    this.stopBrowserKeepAlive();
    return true;
  }

  public speak(rawText: string, lang: VoiceLang, options?: SpeakOptions): boolean {
    const chunks = splitIntoSpeechChunks(rawText);
    if (chunks.length === 0) {
      this.log('speak_skipped_empty', this.sessionId);
      return false;
    }

    // Cancel any previous playback cleanly with a fresh session ID
    this.stop('new_turn');

    const sid = this.sessionId;
    this.currentOptions = options ?? null;
    const abortController = new AbortController();
    this.activeAbortController = abortController;

    const preferredNeuralVoice: NeuralVoiceName =
      options?.neuralVoice ??
      (options?.voiceName && NEURAL_VOICES.has(options.voiceName)
        ? (options.voiceName as NeuralVoiceName)
        : 'Charon');

    this.log('speak_started', sid, `chunks=${chunks.length}, chars=${rawText.length}, lang=${lang}`);
    this.emit({
      state: 'processing',
      engine: Date.now() > this.neuralUnavailableUntil ? 'neural' : 'browser',
      activeSessionId: sid,
      chunkIndex: 1,
      chunkTotal: chunks.length,
      messageId: options?.messageId ?? null,
      error: null,
      lastStopReason: null,
    });

    // Warm up AudioContext synchronously while still close to the user gesture
    void this.unlockAudio();

    void this.runPlaybackPipeline(chunks, lang, preferredNeuralVoice, options?.voiceName, sid, abortController.signal);
    return true;
  }

  private async runPlaybackPipeline(
    chunks: string[],
    lang: VoiceLang,
    neuralVoice: NeuralVoiceName,
    browserVoiceName: string | undefined,
    sid: number,
    signal: AbortSignal,
  ): Promise<void> {
    const total = chunks.length;
    let startedNotified = false;
    let completedCleanly = false;
    const useNeuralFirst = Date.now() > this.neuralUnavailableUntil;

    if (useNeuralFirst) {
      const fetchPromises = new Map<number, Promise<ArrayBuffer>>();
      const schedulePrefetch = (fromIdx: number) => {
        for (let i = fromIdx; i < Math.min(total, fromIdx + PREFETCH_AHEAD); i += 1) {
          if (!fetchPromises.has(i)) {
            fetchPromises.set(i, this.fetchNeuralChunkWav(chunks[i], lang, neuralVoice, signal, sid));
          }
        }
      };

      const ctx = this.getOrCreateAudioContext();
      let nextStartAt = 0;
      const playingDonePromises: Promise<void>[] = [];
      let fallbackFromIdx = -1;

      try {
        schedulePrefetch(0);

        for (let i = 0; i < total; i += 1) {
          if (sid !== this.sessionId || signal.aborted) return;

          // Keep lookahead pipeline full while audio plays
          schedulePrefetch(i + 1);

          let wavBuffer: ArrayBuffer;
          try {
            wavBuffer = await fetchPromises.get(i)!;
          } catch (err) {
            if (sid !== this.sessionId || signal.aborted) return;
            const msg = err instanceof Error ? err.message : 'TTS fetch failed';
            this.log('neural_tts_failed', sid, `chunk ${i + 1}/${total}: ${msg}`);
            // Brief backoff before falling back so transient spikes don't spam server
            this.neuralUnavailableUntil = Date.now() + 20_000;
            fallbackFromIdx = i;
            break;
          }

          if (sid !== this.sessionId || signal.aborted) return;

          if (!startedNotified) {
            startedNotified = true;
            this.emit({ state: 'speaking', engine: 'neural', error: null });
            this.currentOptions?.onStart?.();
          }
          this.emit({ state: 'speaking', engine: 'neural', chunkIndex: i + 1, chunkTotal: total, error: null });
          this.currentOptions?.onChunk?.(i + 1, total);

          if (ctx) {
            try {
              const { endTime, done } = await this.playBufferInContext(ctx, wavBuffer, sid, nextStartAt);
              nextStartAt = endTime;
              playingDonePromises.push(done);
              // Keep scheduling next chunk immediately without waiting if it's already prefetched;
              // wait only if we're far ahead so we don't queue huge memory buffers.
              if (playingDonePromises.length >= 2) {
                await playingDonePromises.shift();
              }
            } catch (decodeErr) {
              this.log(
                'audiocontext_decode_fallback',
                sid,
                decodeErr instanceof Error ? decodeErr.message : 'decode error',
              );
              await this.playWavViaHtmlAudio(wavBuffer, sid);
            }
          } else {
            await this.playWavViaHtmlAudio(wavBuffer, sid);
          }
        }

        // Wait for ALL scheduled AudioBufferSourceNodes to finish playing before transitioning!
        await Promise.all(playingDonePromises);
        if (sid !== this.sessionId || signal.aborted) return;

        if (fallbackFromIdx === -1) {
          completedCleanly = true;
        } else {
          // Seamlessly continue remaining undelivered chunks via hardened chunked browser TTS!
          completedCleanly = await this.speakRemainingViaBrowserTts(
            chunks,
            fallbackFromIdx,
            total,
            lang,
            browserVoiceName,
            sid,
            startedNotified,
          );
        }
      } catch (err) {
        if (sid !== this.sessionId || signal.aborted) return;
        this.log('pipeline_error', sid, err instanceof Error ? err.message : String(err));
        completedCleanly = false;
      }
    } else {
      completedCleanly = await this.speakRemainingViaBrowserTts(
        chunks,
        0,
        total,
        lang,
        browserVoiceName,
        sid,
        false,
      );
    }

    if (sid !== this.sessionId) return;

    const callbacks = this.currentOptions;
    this.currentOptions = null;
    this.activeAbortController = null;

    if (completedCleanly) {
      this.log('completed', sid, `all ${total} chunks finished`);
      this.emit({
        state: 'completed',
        chunkIndex: total,
        chunkTotal: total,
        messageId: null,
        error: null,
        lastStopReason: 'completed',
      });
      callbacks?.onEnd?.();
      // Gently return to idle after a short beat if no new turn started
      this.completedResetTimer = window.setTimeout(() => {
        if (this.sessionId === sid && this.snapshot.state === 'completed') {
          this.emit({ state: 'idle', engine: null, chunkIndex: 0, chunkTotal: 0 });
        }
      }, 1200);
    } else {
      const errMsg =
        lang === 'hi-IN'
          ? 'आवाज़ अभी अस्थायी रूप से उपलब्ध नहीं है। कृपया दोबारा सुनें या पढ़ें।'
          : 'Voice temporarily unavailable. You can still read the full reply or tap Listen to retry.';
      this.log('unavailable', sid, errMsg);
      this.emit({
        state: 'unavailable',
        engine: null,
        messageId: null,
        error: errMsg,
        lastStopReason: 'error',
      });
      callbacks?.onError?.(errMsg);
    }
  }
}

export const voiceEngine = new OscarVoiceEngine();
