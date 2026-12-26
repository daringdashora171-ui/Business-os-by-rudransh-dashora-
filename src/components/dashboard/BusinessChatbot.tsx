import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Loader2,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Square,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { FormattedMessage } from '../ui/FormattedMessage';
import { getVoiceStateLabel, VoiceLanguageToggle, VoiceWaveform } from '../ui/VoiceEffect';
import { authFetch } from '../../lib/firebase';
import { readSseStream } from '../../lib/sse';
import { useVoiceEngine } from '../../lib/use-voice-engine';
import {
  getSavedContinuousMode,
  getSavedVoiceLang,
  matchVoiceNavigationCommand,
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
import type { AiChatMessage, Business, DashboardSection } from '../../types';

const QUICK_CHIPS: Record<VoiceLang, Array<{ label: string; text: string }>> = {
  'en-US': [
    { label: 'Profit summary', text: 'Summarize my revenue, expenses, and net profit.' },
    { label: 'Grow revenue', text: 'How can I grow my revenue this week?' },
    { label: 'Open Finance', text: 'Open Finance' },
    { label: 'Open Investments', text: 'Open Savings & Investments' },
  ],
  'hi-IN': [
    { label: 'मुनाफे का हाल', text: 'मेरे राजस्व, खर्च और शुद्ध लाभ का सारांश दें।' },
    { label: 'कमाई बढ़ाएं', text: 'इस हफ्ते मेरी कमाई बढ़ाने के व्यावहारिक सुझाव दो।' },
    { label: 'फाइनेंस खोलें', text: 'फाइनेंस खोलो' },
    { label: 'निवेश खोलें', text: 'बचत और निवेश खोलो' },
  ],
};

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function BusinessChatbot({
  business,
  onNavigate,
  onQuotaChange,
}: {
  business: Business;
  onNavigate: (section: DashboardSection) => void;
  onQuotaChange: (used: number, limit: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [loadedForBizId, setLoadedForBizId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [statusLabel, setStatusLabel] = useState('');
  const [streamingTools, setStreamingTools] = useState<Array<{ name: string; summary?: string }>>([]);
  const [error, setError] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const [voiceLang, setVoiceLang] = useState<VoiceLang>(() => getSavedVoiceLang());
  const [voiceStatus, setVoiceStatus] = useState<'idle' | 'listening' | 'transcribing'>('idle');
  const [voiceMode, setVoiceMode] = useState<'speech' | 'recorder'>('speech');
  const [interimText, setInterimText] = useState('');
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [continuousMode, setContinuousMode] = useState<boolean>(() => getSavedContinuousMode());
  const [speakingMsgId, setSpeakingMsgId] = useState<number | null>(null);

  const engineSnap = useVoiceEngine();
  const captureRef = useRef<VoiceCaptureController | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const continuousModeRef = useRef(continuousMode);
  const toggleVoiceRef = useRef<() => void>(() => {});
  const autoListenTimerRef = useRef<number | null>(null);

  useEffect(() => {
    continuousModeRef.current = continuousMode;
  }, [continuousMode]);

  useEffect(() => {
    if (engineSnap.state === 'speaking' || engineSnap.state === 'reconnecting' || engineSnap.state === 'processing') {
      if (engineSnap.messageId !== null) setSpeakingMsgId(engineSnap.messageId);
    } else {
      setSpeakingMsgId(null);
    }
  }, [engineSnap.state, engineSnap.messageId]);

  useEffect(() => {
    return () => {
      captureRef.current?.cancel();
      streamAbortRef.current?.abort();
      if (autoListenTimerRef.current !== null) window.clearTimeout(autoListenTimerRef.current);
      // Do NOT stop speaking on unmount so voice continues seamlessly across page navigation
    };
  }, []);

  useEffect(() => {
    if (!open || loadedForBizId === business.id) return;
    let active = true;
    setLoading(true);
    setError(null);
    authFetch(`/api/businesses/${business.id}/ai/messages`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Unable to load chat history.');
        if (!active) return;
        setMessages((data.messages ?? []).slice(-20));
        setLoadedForBizId(business.id);
        if (data.quota) onQuotaChange(data.quota.used, data.quota.limit);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load chat.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, business.id, loadedForBizId, onQuotaChange]);

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, messages, streaming, streamingText, voiceStatus]);

  function changeLang(next: VoiceLang) {
    setVoiceLang(next);
    saveVoiceLang(next);
    if (voiceStatus !== 'idle') {
      captureRef.current?.cancel();
      captureRef.current = null;
      setVoiceStatus('idle');
      setInterimText('');
    }
  }

  function stopStream() {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    setStreaming(false);
    setStatusLabel('');
    if (streamingText.trim()) {
      setMessages((prev) => [
        ...prev,
        { id: -Date.now(), role: 'assistant', content: streamingText.trim(), createdAt: new Date().toISOString() },
      ]);
    }
    setStreamingText('');
    setStreamingTools([]);
  }

  async function handleSend(textOverride?: string, fromVoice = false) {
    const content = (textOverride ?? input).trim();
    if (!content || streaming) return;
    if (autoListenTimerRef.current !== null) {
      window.clearTimeout(autoListenTimerRef.current);
      autoListenTimerRef.current = null;
    }
    void unlockVoiceAudio();
    stopSpeaking('user_interrupt');
    setSpeakingMsgId(null);
    setError(null);
    setLastFailedPrompt(null);
    setInput('');

    // Instant direct navigation command shortcut
    const navMatch = matchVoiceNavigationCommand(content);
    if (navMatch) {
      const nowIso = new Date().toISOString();
      const replyText =
        voiceLang === 'hi-IN'
          ? `ठीक है, ${navMatch.labelHi} खोल रहे हैं।`
          : `Opening ${navMatch.labelEn} for you.`;
      const localUserId = -Date.now();
      const localBotId = localUserId - 1;
      setMessages((prev) => [
        ...prev,
        { id: localUserId, role: 'user', content, createdAt: nowIso },
        { id: localBotId, role: 'assistant', content: replyText, createdAt: nowIso },
      ]);
      onNavigate(navMatch.section);
      if (autoSpeak || fromVoice) {
        speakText(replyText, voiceLang, {
          messageId: localBotId,
          onStart: () => setSpeakingMsgId(localBotId),
          onEnd: () => {
            setSpeakingMsgId(null);
            if (continuousModeRef.current) {
              autoListenTimerRef.current = window.setTimeout(() => toggleVoiceRef.current(), 350);
            }
          },
          onError: () => setSpeakingMsgId(null),
        });
      }
      return;
    }

    const tempUserId = -Date.now();
    setMessages((prev) => [
      ...prev,
      { id: tempUserId, role: 'user', content, createdAt: new Date().toISOString() },
    ]);

    setStreaming(true);
    setStreamingText('');
    setStreamingTools([]);
    setStatusLabel(voiceLang === 'hi-IN' ? 'सोच रहे हैं…' : 'Thinking…');

    const abortController = new AbortController();
    streamAbortRef.current = abortController;
    const timeoutId = window.setTimeout(() => abortController.abort(), 45_000);
    let accumulated = '';

    try {
      const res = await authFetch(`/api/businesses/${business.id}/ai/chat/stream`, {
        method: 'POST',
        body: JSON.stringify({ prompt: content, language: voiceLang }),
        signal: abortController.signal,
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Unable to get a reply.');
      }

      await readSseStream(res, (ev) => {
        const type = String(ev.type || '');
        if (type === 'user_saved' && ev.userMessage) {
          const saved = ev.userMessage as AiChatMessage;
          setMessages((prev) => prev.map((m) => (m.id === tempUserId ? saved : m)));
        } else if (type === 'status' && typeof ev.label === 'string') {
          setStatusLabel(ev.label);
        } else if (type === 'tool' && ev.tool) {
          const t = ev.tool as { name: string; summary?: string };
          setStreamingTools((prev) => [...prev, t]);
        } else if (type === 'navigate' && typeof ev.section === 'string') {
          onNavigate(ev.section as DashboardSection);
        } else if (type === 'delta' && typeof ev.text === 'string') {
          accumulated += ev.text;
          setStreamingText(accumulated);
          setStatusLabel('');
        } else if (type === 'done') {
          if (ev.assistantMessage) {
            const savedBot = ev.assistantMessage as AiChatMessage;
            setMessages((prev) => [...prev, savedBot]);
            if (autoSpeak && (fromVoice || continuousModeRef.current) && savedBot.content) {
              const started = speakText(savedBot.content, voiceLang, {
                messageId: savedBot.id,
                onStart: () => setSpeakingMsgId(savedBot.id),
                onEnd: () => {
                  setSpeakingMsgId(null);
                  if (continuousModeRef.current) {
                    autoListenTimerRef.current = window.setTimeout(() => {
                      autoListenTimerRef.current = null;
                      if (continuousModeRef.current) toggleVoiceRef.current();
                    }, 350);
                  }
                },
                onError: (msg) => {
                  setSpeakingMsgId(null);
                  setError(msg);
                },
              });
              if (!started) voiceEngine.setConversationState('completed');
            } else {
              voiceEngine.setConversationState('completed');
            }
          }
          if (ev.quota && typeof ev.quota === 'object') {
            const q = ev.quota as { used: number; limit: number };
            onQuotaChange(q.used, q.limit);
          }
        } else if (type === 'error' && typeof ev.error === 'string') {
          throw new Error(ev.error);
        }
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        if (!accumulated.trim()) {
          setError(voiceLang === 'hi-IN' ? 'जवाब रोक दिया गया या समय समाप्त हुआ।' : 'Reply stopped or timed out.');
          setLastFailedPrompt(content);
        }
      } else {
        setMessages((prev) => prev.filter((m) => m.id !== tempUserId));
        setError(
          err instanceof Error
            ? err.message
            : voiceLang === 'hi-IN'
              ? 'OSCAR से संपर्क नहीं हो सका।'
              : 'Could not reach OSCAR. Please try again.',
        );
        setLastFailedPrompt(content);
      }
    } finally {
      window.clearTimeout(timeoutId);
      streamAbortRef.current = null;
      setStreaming(false);
      setStreamingText('');
      setStreamingTools([]);
      setStatusLabel('');
    }
  }

  function toggleVoice() {
    if (autoListenTimerRef.current !== null) {
      window.clearTimeout(autoListenTimerRef.current);
      autoListenTimerRef.current = null;
    }
    if (voiceStatus === 'listening') {
      captureRef.current?.stop();
      return;
    }
    if (voiceStatus === 'transcribing') {
      captureRef.current?.cancel();
      captureRef.current = null;
      setVoiceStatus('idle');
      voiceEngine.setConversationState('idle');
      return;
    }
    void unlockVoiceAudio();
    stopSpeaking('user_interrupt');
    setSpeakingMsgId(null);
    setError(null);
    setInterimText('');
    setVoiceStatus('listening');
    voiceEngine.setConversationState('listening');

    captureRef.current = startVoiceCapture({
      lang: voiceLang,
      onModeChange: (m) => setVoiceMode(m),
      onInterim: (t) => setInterimText(t),
      onTranscribing: () => {
        setVoiceStatus('transcribing');
        voiceEngine.setConversationState('processing');
      },
      onFinal: (transcript) => {
        captureRef.current = null;
        setVoiceStatus('idle');
        setInterimText('');
        if (transcript) {
          void handleSend(transcript, true);
        } else {
          voiceEngine.setConversationState('idle');
        }
      },
      onError: (msg) => {
        captureRef.current = null;
        setVoiceStatus('idle');
        setInterimText('');
        setError(msg);
        voiceEngine.setConversationState('idle');
      },
    });
  }

  toggleVoiceRef.current = toggleVoice;

  function toggleSpeakMsg(msg: AiChatMessage) {
    if (speakingMsgId === msg.id) {
      stopSpeaking('user_cancel');
      setSpeakingMsgId(null);
      return;
    }
    void unlockVoiceAudio();
    setError(null);
    speakText(msg.content, voiceLang, {
      messageId: msg.id,
      onStart: () => setSpeakingMsgId(msg.id),
      onEnd: () => setSpeakingMsgId(null),
      onError: (errMsg) => {
        setSpeakingMsgId(null);
        setError(errMsg);
      },
    });
  }

  function handleCopy(msg: AiChatMessage) {
    navigator.clipboard.writeText(msg.content).catch(() => {});
    setCopiedId(msg.id);
    window.setTimeout(() => setCopiedId(null), 1500);
  }

  return (
    <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-3">
      {open && (
        <div className="w-[380px] max-w-[calc(100vw-2rem)] h-[560px] max-h-[calc(100vh-6rem)] rounded-xl border border-[#343C4E] bg-[#14171E] shadow-[0_24px_60px_rgba(0,0,0,0.55)] flex flex-col overflow-hidden">
          {/* Header */}
          <div className="px-4 py-3 border-b border-[#222733] bg-[#0D0F12] text-white flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-md bg-[#2563EB] flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4 text-white" />
              </div>
              <div className="min-w-0">
                <p className="font-mono text-sm font-bold leading-tight truncate">OSCAR</p>
                <p className="font-mono text-[10.5px] text-[#7E8696] truncate">
                  {voiceLang === 'hi-IN' ? 'रियल-टाइम वॉइस और चैट · हिंदी/EN' : 'Real-time voice & chat · EN/हिंदी'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onNavigate('assistant');
                }}
                title="Expand to full OSCAR workspace"
                aria-label="Open full assistant view"
                className="h-7 w-7 rounded-md inline-flex items-center justify-center text-[#7E8696] hover:text-white hover:bg-[#1B202B]"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  captureRef.current?.cancel();
                  streamAbortRef.current?.abort();
                  stopSpeaking();
                  setVoiceStatus('idle');
                  setOpen(false);
                }}
                aria-label="Close chatbot"
                className="h-7 w-7 rounded-md inline-flex items-center justify-center text-[#7E8696] hover:text-white hover:bg-[#1B202B]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Language & Voice Bar */}
          <div className="px-3.5 py-2 border-b border-[#222733] bg-[#14171E] flex items-center justify-between gap-2">
            <VoiceLanguageToggle value={voiceLang} onChange={changeLang} />
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const next = !continuousMode;
                  setContinuousMode(next);
                  saveContinuousMode(next);
                  if (next) void unlockVoiceAudio();
                }}
                title="Hands-free continuous voice conversation"
                className={cn(
                  'h-7 px-2 inline-flex items-center gap-1 rounded-md border font-mono text-[10px] font-medium transition-colors',
                  continuousMode
                    ? 'border-emerald-500/40 bg-emerald-950/60 text-emerald-300'
                    : 'border-[#222733] bg-[#0D0F12] text-[#7E8696]',
                )}
              >
                <Mic className="w-2.5 h-2.5" />
                {continuousMode ? 'Auto' : 'Manual'}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (autoSpeak) {
                    stopSpeaking('user_cancel');
                    setSpeakingMsgId(null);
                  }
                  setAutoSpeak((v) => !v);
                }}
                className={cn(
                  'h-7 px-2 inline-flex items-center gap-1 rounded-md border font-mono text-[10px] font-medium transition-colors',
                  autoSpeak
                    ? 'border-[#2563EB]/50 bg-[#2563EB]/15 text-blue-300'
                    : 'border-[#222733] bg-[#0D0F12] text-[#7E8696]',
                )}
              >
                {autoSpeak ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
                {autoSpeak ? 'Speak' : 'Muted'}
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-[#0D0F12]">
            {loading ? (
              <div className="py-10 text-center font-mono text-xs text-[#7E8696]">Connecting to OSCAR…</div>
            ) : messages.length === 0 && !streaming ? (
              <div className="space-y-4 py-3">
                <p className="text-xs text-[#7E8696] leading-relaxed">
                  {voiceLang === 'hi-IN'
                    ? 'माइक दबाकर बोलें या टाइप करें। आप "फाइनेंस खोलो" या "कमाई बढ़ाएं" जैसे सवाल भी पूछ सकते हैं।'
                    : 'Tap the mic to speak in English or Hindi, ask about your live data, or say “Open Finance” / “Open Investments”.'}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_CHIPS[voiceLang].map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => void handleSend(chip.text)}
                      className="text-left text-[11px] px-2.5 py-1.5 rounded-md border border-[#222733] bg-[#14171E] hover:border-[#2563EB]/60 hover:bg-[#1B202B] text-[#EDEFF5] transition-colors"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={cn(
                      'max-w-[90%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed',
                      isUser
                        ? 'ml-auto bg-[#2563EB] text-white'
                        : 'mr-auto bg-[#14171E] text-[#EDEFF5] border border-[#222733]',
                    )}
                  >
                    <FormattedMessage content={msg.content} />
                    <div className="mt-1.5 flex items-center justify-between gap-3">
                      <span className={cn('font-mono text-[10px] tabular-nums', isUser ? 'text-white/65' : 'text-[#7E8696]')}>
                        {formatTime(msg.createdAt)}
                      </span>
                      {!isUser && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleCopy(msg)}
                            className="inline-flex items-center gap-1 text-[10px] font-medium text-[#7E8696] hover:text-white"
                          >
                            {copiedId === msg.id ? <Check className="w-3 h-3 text-[#10B981]" /> : <Copy className="w-3 h-3" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleSpeakMsg(msg)}
                            className={cn(
                              'inline-flex items-center gap-1 text-[10px] font-medium',
                              speakingMsgId === msg.id ? 'text-blue-400' : 'text-[#7E8696] hover:text-white',
                            )}
                          >
                            <Volume2 className="w-3 h-3" />
                            {speakingMsgId === msg.id ? 'Stop' : voiceLang === 'hi-IN' ? 'सुनें' : 'Listen'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {streaming && (
              <div className="mr-auto max-w-[90%] rounded-xl px-3.5 py-2.5 bg-[#14171E] border border-[#222733] text-xs text-[#EDEFF5] space-y-1.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-mono text-[10px] font-medium text-blue-400 inline-flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    {statusLabel || 'OSCAR'}
                  </span>
                  <button
                    type="button"
                    onClick={stopStream}
                    className="inline-flex items-center gap-1 font-mono text-[10px] text-[#7E8696] hover:text-red-400"
                  >
                    <Square className="w-2.5 h-2.5 fill-current" />
                    Stop
                  </button>
                </div>
                {streamingTools.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {streamingTools.map((t, i) => (
                      <span
                        key={`${t.name}-${i}`}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#1B202B] border border-[#343C4E] text-[10px] text-[#EDEFF5]"
                      >
                        <Wrench className="w-2.5 h-2.5 text-blue-400" />
                        {t.summary || t.name}
                      </span>
                    ))}
                  </div>
                )}
                {streamingText ? (
                  <FormattedMessage content={streamingText} />
                ) : (
                  <div className="flex items-center gap-1 py-0.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#7E8696] animate-bounce" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#7E8696] animate-bounce [animation-delay:0.15s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#7E8696] animate-bounce [animation-delay:0.3s]" />
                  </div>
                )}
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Live Voice State Bar */}
          {(voiceStatus !== 'idle' ||
            engineSnap.state === 'speaking' ||
            engineSnap.state === 'reconnecting' ||
            engineSnap.state === 'completed' ||
            engineSnap.state === 'unavailable') && (
            <div
              className={cn(
                'mx-3 mb-2 px-3 py-2 rounded-lg border flex items-center justify-between gap-2',
                voiceStatus === 'listening'
                  ? 'bg-emerald-950/60 border-emerald-800/70'
                  : voiceStatus === 'transcribing'
                    ? 'bg-violet-950/60 border-violet-800/70'
                    : engineSnap.state === 'speaking'
                      ? 'bg-blue-950/60 border-blue-800/70'
                      : engineSnap.state === 'reconnecting'
                        ? 'bg-amber-950/60 border-amber-800/70'
                        : engineSnap.state === 'unavailable'
                          ? 'bg-red-950/60 border-red-800/70'
                          : 'bg-[#1B202B] border-[#343C4E]',
              )}
            >
              <div className="flex items-center gap-2 min-w-0">
                {(voiceStatus !== 'idle' || engineSnap.state === 'speaking') && (
                  <VoiceWaveform
                    active
                    tone={voiceStatus === 'listening' ? 'emerald' : voiceStatus === 'transcribing' ? 'violet' : 'blue'}
                    bars={4}
                    className="h-4"
                  />
                )}
                <div className="min-w-0">
                  <p
                    className={cn(
                      'font-mono text-[11px] font-semibold',
                      voiceStatus === 'listening'
                        ? 'text-emerald-300'
                        : voiceStatus === 'transcribing'
                          ? 'text-violet-300'
                          : engineSnap.state === 'speaking'
                            ? 'text-blue-300'
                            : engineSnap.state === 'reconnecting'
                              ? 'text-amber-300'
                              : engineSnap.state === 'unavailable'
                                ? 'text-red-300'
                                : 'text-[#EDEFF5]',
                    )}
                  >
                    {voiceStatus === 'transcribing'
                      ? getVoiceStateLabel('processing', voiceLang)
                      : voiceStatus === 'listening'
                        ? voiceMode === 'recorder'
                          ? voiceLang === 'hi-IN'
                            ? 'OSCAR सुन रहा है… बोलकर रोकें'
                            : 'Recording… tap Done when finished'
                          : getVoiceStateLabel('listening', voiceLang)
                        : getVoiceStateLabel(engineSnap.state, voiceLang, {
                            index: engineSnap.chunkIndex,
                            total: engineSnap.chunkTotal,
                          })}
                  </p>
                  {interimText && <p className="text-[11px] text-emerald-100 truncate">{interimText}</p>}
                </div>
              </div>
              {voiceStatus === 'listening' ? (
                <button
                  type="button"
                  onClick={toggleVoice}
                  className="h-6 px-2.5 rounded-md bg-emerald-600 text-white text-[11px] font-medium shrink-0"
                >
                  {voiceLang === 'hi-IN' ? 'भेजें' : 'Done'}
                </button>
              ) : engineSnap.state === 'speaking' || engineSnap.state === 'reconnecting' ? (
                <button
                  type="button"
                  onClick={() => stopSpeaking('user_interrupt')}
                  className="h-6 px-2 rounded-md border border-[#343C4E] bg-[#1B202B] text-white text-[10px] font-medium shrink-0"
                >
                  {voiceLang === 'hi-IN' ? 'रोकें' : 'Stop'}
                </button>
              ) : null}
            </div>
          )}

          {/* Error Banner */}
          {error ? (
            <div className="mx-3 mb-2 rounded-md bg-red-950/60 border border-red-900/70 px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] text-red-200">
              <span className="truncate">{error}</span>
              {lastFailedPrompt && (
                <button
                  type="button"
                  onClick={() => void handleSend(lastFailedPrompt)}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-900/50 border border-red-800 font-medium shrink-0 text-white"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  Retry
                </button>
              )}
            </div>
          ) : null}

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="border-t border-[#222733] p-3 bg-[#14171E] flex items-center gap-2"
          >
            <button
              type="button"
              onClick={toggleVoice}
              disabled={streaming}
              aria-label={voiceStatus === 'listening' ? 'Stop voice capture' : 'Start voice command'}
              title={voiceLang === 'hi-IN' ? 'वॉइस कमांड बोलें' : 'Speak a command or question'}
              className={cn(
                'h-9 w-9 shrink-0 rounded-md border inline-flex items-center justify-center transition-colors disabled:opacity-50',
                voiceStatus === 'listening'
                  ? 'border-emerald-500 bg-emerald-600 text-white'
                  : voiceStatus === 'transcribing'
                    ? 'border-violet-500 bg-violet-600 text-white'
                    : 'border-[#222733] bg-[#0D0F12] text-[#EDEFF5] hover:border-[#2563EB]',
              )}
            >
              {voiceStatus === 'listening' ? (
                <MicOff className="w-4 h-4" />
              ) : voiceStatus === 'transcribing' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Mic className="w-4 h-4" />
              )}
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={voiceLang === 'hi-IN' ? 'लिखें या माइक दबाकर बोलें…' : 'Type or tap mic to speak…'}
              className="flex-1 h-9 rounded-md border border-[#222733] bg-[#0D0F12] px-3 text-xs text-[#EDEFF5] placeholder:text-[#7E8696] focus-visible:outline-none focus-visible:border-[#2563EB] focus-visible:ring-2 focus-visible:ring-[#2563EB]/20"
            />
            {streaming ? (
              <button
                type="button"
                onClick={stopStream}
                aria-label="Stop response"
                className="h-9 w-9 shrink-0 rounded-md border border-[#343C4E] bg-[#1B202B] text-white inline-flex items-center justify-center hover:bg-[#222733]"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                aria-label="Send message"
                className="h-9 w-9 shrink-0 rounded-md bg-[#2563EB] text-white inline-flex items-center justify-center hover:bg-[#1D4ED8] disabled:opacity-40 transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            )}
          </form>
        </div>
      )}

      {/* Floating Toggle Button (Variation 2 cobalt action trigger) */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? 'Minimize OSCAR' : 'Chat with OSCAR'}
        className="h-12 px-[22px] rounded-full bg-[#2563EB] text-white border border-white/25 shadow-[0_8px_30px_rgba(37,99,235,0.45)] hover:bg-[#1D4ED8] active:scale-[0.98] transition-all inline-flex items-center gap-2.5 font-mono text-[13px] font-bold tracking-[0.05em]"
      >
        {open ? (
          <>
            <X className="w-4 h-4" />
            <span>Close</span>
          </>
        ) : (
          <>
            <MessageSquare className="w-4 h-4" />
            <span>Ask OSCAR</span>
          </>
        )}
      </button>
    </div>
  );
}
