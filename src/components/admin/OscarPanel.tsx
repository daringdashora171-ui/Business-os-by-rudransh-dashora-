import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  RotateCcw,
  Send,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { readSseStream } from '../../lib/sse';
import { useVoiceEngine } from '../../lib/use-voice-engine';
import {
  getSavedContinuousMode,
  getSavedVoiceLang,
  saveContinuousMode,
  saveVoiceLang,
  speakText,
  startVoiceCapture,
  stopSpeaking,
  unlockVoiceAudio,
  voiceEngine,
  type VoiceCaptureController,
  type VoiceLang,
} from '../../lib/voice';
import { cn } from '../../lib/utils';
import { FormattedMessage } from '../ui/FormattedMessage';
import { CitationsList } from '../ui/CitationsList';
import { getVoiceStateLabel, VoiceLanguageToggle, VoiceWaveform } from '../ui/VoiceEffect';
import { OscarAvatar, type OscarState } from './OscarAvatar';
import type { AdminSection, OscarChatMessage, OscarPendingAction, OscarToolEvent } from '../../types';

const QUICK_PROMPTS = [
  'Give me a live platform overview with MRR and active users.',
  'Show billing summary and any failed payments or refunds.',
  'Which businesses are on trial or expiring soon?',
  'List all registered businesses on Growth or Business plans.',
  'Draft an announcement bar highlighting new AI workflows.',
];

interface OscarPanelProps {
  mode: 'docked' | 'fullscreen';
  initialPrompt?: string | null;
  onConsumeInitialPrompt?: () => void;
  onNavigate: (section: AdminSection) => void;
  onDataChanged?: () => void;
  onExpandToWorkspace?: () => void;
  onClose?: () => void;
}

export function OscarPanel({
  mode,
  initialPrompt,
  onConsumeInitialPrompt,
  onNavigate,
  onDataChanged,
  onExpandToWorkspace,
  onClose,
}: OscarPanelProps) {
  const [messages, setMessages] = useState<OscarChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [input, setInput] = useState('');
  const [state, setState] = useState<OscarState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [voiceLang, setVoiceLang] = useState<VoiceLang>(() => getSavedVoiceLang());
  const [interimText, setInterimText] = useState('');
  const [voiceOutput, setVoiceOutput] = useState(true);
  const [continuousMode, setContinuousMode] = useState<boolean>(() => getSavedContinuousMode());
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [resolvedActions, setResolvedActions] = useState<Record<string, 'confirmed' | 'cancelled'>>({});
  const [streamingText, setStreamingText] = useState('');
  const [streamingTools, setStreamingTools] = useState<OscarToolEvent[]>([]);
  const [statusLabel, setStatusLabel] = useState('');
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const engineSnap = useVoiceEngine();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const captureRef = useRef<VoiceCaptureController | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const continuousModeRef = useRef(continuousMode);
  const toggleListeningRef = useRef<() => void>(() => {});
  const autoListenTimerRef = useRef<number | null>(null);

  useEffect(() => {
    continuousModeRef.current = continuousMode;
  }, [continuousMode]);

  useEffect(() => {
    return () => {
      captureRef.current?.cancel();
      streamAbortRef.current?.abort();
      if (autoListenTimerRef.current !== null) window.clearTimeout(autoListenTimerRef.current);
      // Do NOT stop speaking on unmount so navigation does not chop OSCAR off mid-sentence
    };
  }, []);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/admin/oscar/messages');
      const data = await res.json();
      if (res.ok && Array.isArray(data.messages)) {
        setMessages(data.messages);
      }
    } catch {
      setError('Could not load OSCAR conversation history.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, state]);

  const speak = useCallback(
    (text: string, messageId?: number) => {
      if (!voiceOutput) {
        voiceEngine.setConversationState('completed');
        setState('idle');
        return;
      }
      const started = speakText(text, voiceLang, {
        messageId: messageId ?? null,
        onStart: () => setState('responding'),
        onEnd: () => {
          setState('idle');
          if (continuousModeRef.current) {
            autoListenTimerRef.current = window.setTimeout(() => {
              autoListenTimerRef.current = null;
              if (continuousModeRef.current) toggleListeningRef.current();
            }, 350);
          }
        },
        onCancel: () => setState('idle'),
        onError: (msg) => {
          setState('idle');
          setError(msg);
        },
      });
      if (!started) {
        voiceEngine.setConversationState('completed');
        setState('idle');
      }
    },
    [voiceLang, voiceOutput],
  );

  const stopGeneration = useCallback(() => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    setState('idle');
    setStatusLabel('');
    if (streamingText.trim()) {
      setMessages((prev) => [
        ...prev,
        {
          id: -Date.now(),
          role: 'assistant',
          content: streamingText.trim(),
          toolActions: streamingTools,
          createdAt: new Date().toISOString(),
        },
      ]);
    }
    setStreamingText('');
    setStreamingTools([]);
  }, [streamingText, streamingTools]);

  const sendPrompt = useCallback(
    async (rawPrompt: string) => {
      const prompt = rawPrompt.trim();
      if (!prompt || state === 'thinking') return;
      if (autoListenTimerRef.current !== null) {
        window.clearTimeout(autoListenTimerRef.current);
        autoListenTimerRef.current = null;
      }
      void unlockVoiceAudio();
      stopSpeaking('user_interrupt');
      setError(null);
      setLastFailedPrompt(null);
      setInput('');
      setState('thinking');
      voiceEngine.setConversationState('processing');
      setStreamingText('');
      setStreamingTools([]);
      setStatusLabel(voiceLang === 'hi-IN' ? 'OSCAR सोच रहा है…' : 'OSCAR is thinking…');

      const tempId = -Date.now();
      setMessages((prev) => [
        ...prev,
        {
          id: tempId,
          role: 'user',
          content: prompt,
          toolActions: [],
          createdAt: new Date().toISOString(),
        },
      ]);

      const abortController = new AbortController();
      streamAbortRef.current = abortController;
      const timer = window.setTimeout(() => abortController.abort(), 45_000);
      let accumulated = '';

      try {
        const res = await authFetch('/api/admin/oscar/chat/stream', {
          method: 'POST',
          body: JSON.stringify({ prompt, language: voiceLang }),
          signal: abortController.signal,
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'OSCAR could not complete that request.');
        }

        await readSseStream(res, (ev) => {
          const type = String(ev.type || '');
          if (type === 'user_saved' && ev.userMessage) {
            const saved = ev.userMessage as OscarChatMessage;
            setMessages((prev) => prev.map((m) => (m.id === tempId ? saved : m)));
          } else if (type === 'status' && typeof ev.label === 'string') {
            setStatusLabel(ev.label);
          } else if (type === 'tool' && ev.tool) {
            setStreamingTools((prev) => [...prev, ev.tool as OscarToolEvent]);
          } else if (type === 'delta' && typeof ev.text === 'string') {
            accumulated += ev.text;
            setStreamingText(accumulated);
            setStatusLabel('');
          } else if (type === 'done' && ev.assistantMessage) {
            const assistant = ev.assistantMessage as OscarChatMessage;
            setMessages((prev) => [...prev, assistant]);
            if (assistant.navigateTo) onNavigate(assistant.navigateTo);
            if (assistant.toolActions?.some((t) => t.name === 'create_announcement_draft')) {
              onDataChanged?.();
            }
            if (voiceOutput) {
              speak(assistant.content, assistant.id);
            } else {
              voiceEngine.setConversationState('completed');
              setState('idle');
            }
          } else if (type === 'error' && typeof ev.error === 'string') {
            throw new Error(ev.error);
          }
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          if (!accumulated.trim()) {
            setError('Response stopped or timed out. Tap Retry to ask again.');
            setLastFailedPrompt(prompt);
          }
          setState('idle');
        } else {
          setMessages((prev) => prev.filter((m) => m.id !== tempId));
          setError(err instanceof Error ? err.message : 'Unable to reach OSCAR.');
          setLastFailedPrompt(prompt);
          setState('idle');
        }
      } finally {
        window.clearTimeout(timer);
        streamAbortRef.current = null;
        setStreamingText('');
        setStreamingTools([]);
        setStatusLabel('');
      }
    },
    [onDataChanged, onNavigate, speak, state, voiceLang, voiceOutput],
  );

  useEffect(() => {
    if (initialPrompt && !loading) {
      sendPrompt(initialPrompt);
      onConsumeInitialPrompt?.();
    }
  }, [initialPrompt, loading, onConsumeInitialPrompt, sendPrompt]);

  function toggleListening() {
    if (autoListenTimerRef.current !== null) {
      window.clearTimeout(autoListenTimerRef.current);
      autoListenTimerRef.current = null;
    }
    if (state === 'listening') {
      captureRef.current?.stop();
      return;
    }
    void unlockVoiceAudio();
    stopSpeaking('user_interrupt');
    setInterimText('');
    setError(null);
    setState('listening');
    voiceEngine.setConversationState('listening');

    captureRef.current = startVoiceCapture({
      lang: voiceLang,
      onInterim: (t) => setInterimText(t),
      onTranscribing: () => {
        setState('thinking');
        voiceEngine.setConversationState('processing');
        setInterimText('');
      },
      onFinal: (spoken) => {
        captureRef.current = null;
        setInterimText('');
        if (spoken) {
          setInput(spoken);
          void sendPrompt(spoken);
        } else {
          setState('idle');
          voiceEngine.setConversationState('idle');
        }
      },
      onError: (msg) => {
        captureRef.current = null;
        setError(msg);
        setState('idle');
        voiceEngine.setConversationState('idle');
        setInterimText('');
      },
    });
  }

  toggleListeningRef.current = toggleListening;

  async function handleClearHistory() {
    try {
      const res = await authFetch('/api/admin/oscar/messages', { method: 'DELETE' });
      if (res.ok) {
        setMessages([]);
        setResolvedActions({});
      }
    } catch {
      setError('Could not clear history.');
    }
  }

  async function handleConfirmAction(action: OscarPendingAction) {
    setConfirmingId(action.id);
    setError(null);
    try {
      const res = await authFetch('/api/admin/oscar/confirm-action', {
        method: 'POST',
        body: JSON.stringify({ type: action.type, payload: action.payload }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Action failed.');
      setResolvedActions((prev) => ({ ...prev, [action.id]: 'confirmed' }));
      setMessages((prev) => [
        ...prev,
        {
          id: -Date.now(),
          role: 'assistant',
          content: `Confirmed and executed: ${data.summary}`,
          toolActions: [{ name: action.type, status: 'executed', summary: data.summary }],
          createdAt: new Date().toISOString(),
        },
      ]);
      onDataChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to execute action.');
    } finally {
      setConfirmingId(null);
    }
  }

  const effectiveVoiceState =
    state === 'listening'
      ? 'listening'
      : state === 'thinking'
        ? 'processing'
        : engineSnap.state;
  const avatarState: OscarState =
    effectiveVoiceState === 'listening'
      ? 'listening'
      : effectiveVoiceState === 'processing' || effectiveVoiceState === 'reconnecting'
        ? 'thinking'
        : effectiveVoiceState === 'speaking'
          ? 'responding'
          : 'idle';
  const liveStatusText = getVoiceStateLabel(effectiveVoiceState, voiceLang, {
    index: engineSnap.chunkIndex,
    total: engineSnap.chunkTotal,
  });

  return (
    <div
      className={cn(
        'flex flex-col bg-white dark:bg-[#0F172A] text-[#0B0F19] dark:text-[#F1F5F9]',
        mode === 'docked'
          ? 'h-[580px] max-h-[82vh] w-[390px] max-w-[94vw] rounded-2xl border border-[#DCE1EA] dark:border-slate-700/80 shadow-[0_24px_64px_-16px_rgba(11,15,25,0.28)] overflow-hidden'
          : 'min-h-[calc(100vh-10rem)] rounded-2xl border border-[#E6E9EF] dark:border-slate-800 overflow-hidden',
      )}
    >
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-[#ECEFF4] dark:border-slate-800 bg-[#FAFBFD] dark:bg-[#0B1220] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <OscarAvatar state={avatarState} size={mode === 'docked' ? 'sm' : 'md'} />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="font-display font-semibold text-sm text-[#0B0F19] dark:text-white tracking-tight">
                OSCAR
              </h3>
              <span className="text-[11px] text-[#647082] dark:text-slate-400">·</span>
              <span
                className={cn(
                  'text-[11px] font-medium truncate',
                  effectiveVoiceState === 'listening'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : effectiveVoiceState === 'reconnecting'
                      ? 'text-amber-600 dark:text-amber-400'
                      : effectiveVoiceState === 'unavailable'
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-[#2563EB] dark:text-blue-400',
                )}
              >
                {liveStatusText}
              </span>
            </div>
            <p className="text-[11px] text-[#647082] dark:text-slate-400 truncate">
              Executive Platform Control Assistant
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <VoiceLanguageToggle
            value={voiceLang}
            darkAware
            onChange={(next) => {
              setVoiceLang(next);
              saveVoiceLang(next);
            }}
          />
          <button
            type="button"
            onClick={() => {
              const next = !continuousMode;
              setContinuousMode(next);
              saveContinuousMode(next);
              if (next) void unlockVoiceAudio();
            }}
            title={continuousMode ? 'Disable hands-free continuous mode' : 'Enable hands-free continuous mode'}
            className={cn(
              'h-8 px-2 rounded-lg text-[10px] font-medium transition-colors hidden sm:inline-flex items-center gap-1',
              continuousMode
                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                : 'text-[#647082] dark:text-slate-400 hover:bg-[#ECEFF4] dark:hover:bg-slate-800',
            )}
          >
            {continuousMode ? 'Auto' : 'Manual'}
          </button>
          <button
            type="button"
            onClick={() => {
              if (voiceOutput) stopSpeaking('user_cancel');
              setVoiceOutput((v) => !v);
            }}
            title={voiceOutput ? 'Mute voice output' : 'Enable voice output'}
            className={cn(
              'h-8 w-8 rounded-lg inline-flex items-center justify-center transition-colors',
              voiceOutput
                ? 'text-[#2563EB] dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60'
                : 'text-[#647082] dark:text-slate-400 hover:bg-[#ECEFF4] dark:hover:bg-slate-800',
            )}
          >
            {voiceOutput ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClearHistory}
              title="Clear conversation history"
              className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-[#647082] dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-[#ECEFF4] dark:hover:bg-slate-800 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          {mode === 'docked' && onExpandToWorkspace && (
            <button
              type="button"
              onClick={onExpandToWorkspace}
              title="Expand to full workspace"
              className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-[#647082] dark:text-slate-400 hover:bg-[#ECEFF4] dark:hover:bg-slate-800 transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          )}

          {mode === 'fullscreen' && onClose && (
            <button
              type="button"
              onClick={onClose}
              title="Return to overview"
              className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-[#647082] dark:text-slate-400 hover:bg-[#ECEFF4] dark:hover:bg-slate-800 transition-colors"
            >
              <Minimize2 className="w-3.5 h-3.5" />
            </button>
          )}

          {mode === 'docked' && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close OSCAR"
              className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-[#647082] dark:text-slate-400 hover:bg-[#ECEFF4] dark:hover:bg-slate-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Messages area */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-5 space-y-4">
        {loading ? (
          <div className="h-full flex items-center justify-center text-xs text-[#647082] dark:text-slate-400">
            Initializing OSCAR command link…
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center text-center py-6 px-2">
            <OscarAvatar state={state} size={mode === 'fullscreen' ? 'xl' : 'lg'} className="mb-4" />
            <h4 className="font-display font-semibold text-base text-[#0B0F19] dark:text-white">
              Ready to brief you, owner.
            </h4>
            <p className="text-xs text-[#525D6D] dark:text-slate-400 max-w-sm mt-1.5 leading-relaxed">
              Query live revenue, inspect businesses, draft announcements, or jump anywhere inside BusinessOS. Sensitive mutations always require your explicit confirmation.
            </p>
            <div className={cn('mt-6 w-full grid gap-2', mode === 'fullscreen' ? 'max-w-2xl sm:grid-cols-2' : 'grid-cols-1')}>
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => sendPrompt(q)}
                  className="text-left px-3.5 py-2.5 rounded-xl border border-[#E6E9EF] dark:border-slate-700/80 bg-[#FAFBFD] dark:bg-slate-900/70 hover:border-[#2563EB]/50 dark:hover:border-blue-500/60 text-xs text-[#374151] dark:text-slate-200 transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            const status = msg.pendingAction ? resolvedActions[msg.pendingAction.id] : undefined;
            return (
              <div key={msg.id} className={cn('flex gap-2.5', isUser ? 'justify-end' : 'justify-start')}>
                {!isUser && <OscarAvatar state="idle" size="xs" className="mt-0.5" />}
                <div className={cn('max-w-[85%] space-y-2', isUser && 'flex flex-col items-end')}>
                  <div
                    className={cn(
                      'rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed',
                      isUser
                        ? 'bg-[#0B0F19] dark:bg-blue-600 text-white rounded-br-md'
                        : 'bg-[#F4F6FA] dark:bg-slate-800/90 text-[#1F2937] dark:text-slate-100 rounded-bl-md border border-[#E6E9EF] dark:border-slate-700/70',
                    )}
                  >
                    <FormattedMessage content={msg.content} />
                    {!isUser && (msg.citations?.length || msg.researchMeta) ? (
                      <CitationsList
                        citations={msg.citations}
                        researchMeta={msg.researchMeta}
                        variant="auto"
                      />
                    ) : null}
                    {!isUser && (
                      <div className="mt-1.5 flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(msg.content).catch(() => {});
                            setCopiedId(msg.id);
                            window.setTimeout(() => setCopiedId(null), 1500);
                          }}
                          className="inline-flex items-center gap-1 text-[10px] text-[#647082] dark:text-slate-400 hover:text-[#0B0F19] dark:hover:text-white"
                        >
                          {copiedId === msg.id ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                          {copiedId === msg.id ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    )}
                  </div>

                  {msg.toolActions && msg.toolActions.length > 0 && (
                    <div className="flex flex-wrap gap-x-3 gap-y-1 px-1 text-[11px] font-mono text-[#647082] dark:text-slate-400">
                      {msg.toolActions.map((t, idx) => (
                        <span key={`${t.name}-${idx}`}>
                          {t.status === 'executed' ? '✓' : '·'} {t.name.replace(/_/g, ' ')}
                        </span>
                      ))}
                    </div>
                  )}

                  {msg.pendingAction && (
                    <div className="rounded-xl border border-amber-300 dark:border-amber-700/70 bg-amber-50/90 dark:bg-amber-950/40 p-3.5 space-y-2.5">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                        <div className="text-xs">
                          <p className="font-semibold text-amber-950 dark:text-amber-200">
                            {msg.pendingAction.label}
                          </p>
                          <p className="text-amber-800 dark:text-amber-300/90 mt-0.5">
                            {msg.pendingAction.summary}
                          </p>
                        </div>
                      </div>
                      {status ? (
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#374151] dark:text-slate-300">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          {status === 'confirmed' ? 'Executed and audit-logged' : 'Action cancelled'}
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={confirmingId === msg.pendingAction.id}
                            onClick={() => handleConfirmAction(msg.pendingAction!)}
                            className="h-8 px-3 rounded-lg bg-[#0B0F19] dark:bg-white text-white dark:text-[#0B0F19] text-xs font-medium hover:opacity-90 disabled:opacity-50"
                          >
                            {confirmingId === msg.pendingAction.id ? 'Executing…' : 'Confirm & Execute'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setResolvedActions((prev) => ({
                                ...prev,
                                [msg.pendingAction!.id]: 'cancelled',
                              }))
                            }
                            className="h-8 px-3 rounded-lg border border-amber-300 dark:border-amber-700 text-xs font-medium text-amber-900 dark:text-amber-200 hover:bg-amber-100/70 dark:hover:bg-amber-900/40"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}

        {state === 'thinking' && (
          <div className="flex items-start gap-2.5 text-xs">
            <OscarAvatar state="thinking" size="xs" className="mt-0.5" />
            <div className="max-w-[85%] rounded-2xl rounded-bl-md px-3.5 py-2.5 bg-[#F4F6FA] dark:bg-slate-800/90 border border-[#E6E9EF] dark:border-slate-700/70 space-y-1.5">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] font-medium text-[#2563EB] dark:text-blue-400">
                  {statusLabel || 'Analyzing authorized platform data…'}
                </span>
                <button
                  type="button"
                  onClick={stopGeneration}
                  className="inline-flex items-center gap-1 text-[10px] text-[#647082] dark:text-slate-300 hover:text-red-500"
                >
                  <Square className="w-2.5 h-2.5 fill-current" />
                  Stop
                </button>
              </div>
              {streamingTools.length > 0 && (
                <div className="flex flex-wrap gap-2 text-[10px] font-mono text-[#647082] dark:text-slate-400">
                  {streamingTools.map((t, idx) => (
                    <span key={`${t.name}-${idx}`}>✓ {t.summary || t.name.replace(/_/g, ' ')}</span>
                  ))}
                </div>
              )}
              {streamingText ? <FormattedMessage content={streamingText} /> : null}
            </div>
          </div>
        )}
      </div>

      {(state === 'listening' ||
        engineSnap.state === 'speaking' ||
        engineSnap.state === 'reconnecting' ||
        engineSnap.state === 'unavailable') && (
        <div
          className={cn(
            'mx-4 mb-2 rounded-xl border px-3 py-2 flex items-center justify-between gap-2.5 text-xs',
            state === 'listening'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-200'
              : engineSnap.state === 'speaking'
                ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800/70 text-blue-800 dark:text-blue-200'
                : engineSnap.state === 'reconnecting'
                  ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-200'
                  : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800/70 text-red-800 dark:text-red-200',
          )}
        >
          <div className="flex items-center gap-2 min-w-0">
            {(state === 'listening' || engineSnap.state === 'speaking') && (
              <VoiceWaveform active tone={state === 'listening' ? 'emerald' : 'blue'} bars={4} className="h-4" />
            )}
            <span className="truncate">
              {state === 'listening'
                ? interimText || (voiceLang === 'hi-IN' ? 'OSCAR सुन रहा है… हिंदी में बोलें' : 'OSCAR is listening… speak your command')
                : liveStatusText}
            </span>
          </div>
          {(engineSnap.state === 'speaking' || engineSnap.state === 'reconnecting') && (
            <button
              type="button"
              onClick={() => stopSpeaking('user_interrupt')}
              className="h-6 px-2 rounded-md border border-current/25 text-[10px] font-medium shrink-0"
            >
              {voiceLang === 'hi-IN' ? 'रोकें' : 'Stop'}
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="mx-4 mb-2 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 px-3 py-2 flex items-center justify-between gap-2 text-[11px] text-red-700 dark:text-red-300">
          <span className="truncate">{error}</span>
          {lastFailedPrompt && (
            <button
              type="button"
              onClick={() => void sendPrompt(lastFailedPrompt)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-red-200 dark:border-red-700 font-medium shrink-0"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              Retry
            </button>
          )}
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendPrompt(input);
        }}
        className="p-3 border-t border-[#ECEFF4] dark:border-slate-800 bg-[#FAFBFD] dark:bg-[#0B1220] flex items-center gap-2"
      >
        <button
          type="button"
          onClick={toggleListening}
          title="Voice command"
          aria-label="Toggle voice input"
          className={cn(
            'h-9 w-9 shrink-0 rounded-lg inline-flex items-center justify-center border transition-colors',
            state === 'listening'
              ? 'border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
              : 'border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#525D6D] dark:text-slate-300 hover:text-[#0B0F19] dark:hover:text-white',
          )}
        >
          {state === 'listening' ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>

        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask OSCAR or give a command…"
          className="flex-1 h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs text-[#0B0F19] dark:text-white placeholder:text-[#8A94A3] dark:placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30"
        />

        <button
          type="submit"
          disabled={!input.trim() || state === 'thinking'}
          aria-label="Send command"
          className="h-9 px-3 shrink-0 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white inline-flex items-center justify-center disabled:opacity-45 transition-colors"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
}
