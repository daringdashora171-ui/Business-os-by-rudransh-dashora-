import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Calculator,
  Check,
  Copy,
  Globe,
  Loader2,
  Mic,
  MicOff,
  Plus,
  RotateCcw,
  Search,
  Send,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { Button, Textarea } from '../ui/primitives';
import { FormattedMessage } from '../ui/FormattedMessage';
import { CitationsList } from '../ui/CitationsList';
import { getVoiceStateLabel, VoiceLanguageToggle, VoiceWaveform } from '../ui/VoiceEffect';
import { ResearchToolsModal, type ResearchToolTab } from './ResearchToolsModal';
import { authFetch } from '../../lib/firebase';
import { readSseStream } from '../../lib/sse';
import { useVoiceEngine } from '../../lib/use-voice-engine';
import {
  getAvailableVoices,
  getSavedContinuousMode,
  getSavedVoiceLang,
  getSavedVoiceName,
  saveContinuousMode,
  saveVoiceLang,
  saveVoiceName,
  speakText,
  startVoiceCapture,
  stopSpeaking,
  unlockVoiceAudio,
  voiceEngine,
  type NeuralVoiceName,
  type VoiceCaptureController,
  type VoiceLang,
} from '../../lib/voice';
import { cn } from '../../lib/utils';
import type { AiChatMessage, Business, DashboardSection } from '../../types';

const NEURAL_VOICE_OPTIONS: Array<{ value: NeuralVoiceName; label: string }> = [
  { value: 'Charon', label: 'OSCAR (Charon)' },
  { value: 'Puck', label: 'Warm (Puck)' },
  { value: 'Zephyr', label: 'Calm (Zephyr)' },
  { value: 'Kore', label: 'Clear (Kore)' },
  { value: 'Fenrir', label: 'Deep (Fenrir)' },
];

interface ToolPill {
  name: string;
  status: 'executed' | 'pending_confirmation';
  summary?: string;
}

const SUGGESTIONS: Record<VoiceLang, string[]> = {
  'en-US': [
    'Hi OSCAR! How is my business performing right now?',
    'Show my recent transactions and highlight my biggest expense.',
    'How can I grow my revenue this week based on my current CRM leads?',
    'Create a high-priority task to follow up with top customers tomorrow.',
  ],
  'hi-IN': [
    'हाय OSCAR! मेरा बिज़नेस अभी कैसा चल रहा है?',
    'इस हफ्ते मेरी कमाई बढ़ाने के लिए मेरे डेटा के हिसाब से व्यावहारिक सुझाव दो।',
    'मेरे खर्च और बचत का हाल बताओ और बताओ कहाँ बचत कर सकता हूँ।',
    'कल टॉप ग्राहकों को फॉलो-अप करने के लिए एक नया टास्क बनाओ।',
  ],
};

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function AiAssistantView({
  business,
  onQuotaChange,
  onNavigate,
}: {
  business: Business;
  onQuotaChange: (used: number, limit: number) => void;
  onNavigate?: (section: DashboardSection) => void;
}) {
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [toolMap, setToolMap] = useState<Record<number, ToolPill[]>>({});
  const [quota, setQuota] = useState<{ used: number; limit: number }>({ used: 0, limit: 25 });
  const [prompt, setPrompt] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [researchModalTab, setResearchModalTab] = useState<ResearchToolTab | null>(null);

  const [loading, setLoading] = useState(true);
  const [streaming, setStreaming] = useState(false);
  const [statusLabel, setStatusLabel] = useState<string>('');
  const [streamingText, setStreamingText] = useState('');
  const [streamingTools, setStreamingTools] = useState<ToolPill[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const [voiceLang, setVoiceLang] = useState<VoiceLang>(() => getSavedVoiceLang());
  const [selectedVoiceName, setSelectedVoiceName] = useState<string>(() => getSavedVoiceName() || 'Charon');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [continuousMode, setContinuousMode] = useState<boolean>(() => getSavedContinuousMode());
  const [speakingMsgId, setSpeakingMsgId] = useState<number | null>(null);

  const engineSnap = useVoiceEngine();
  const captureRef = useRef<VoiceCaptureController | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const continuousModeRef = useRef(continuousMode);
  const toggleVoiceInputRef = useRef<() => void>(() => {});
  const autoListenTimerRef = useRef<number | null>(null);

  useEffect(() => {
    continuousModeRef.current = continuousMode;
  }, [continuousMode]);

  useEffect(() => {
    const refreshVoices = () => setVoices(getAvailableVoices(voiceLang));
    refreshVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = refreshVoices;
    }
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.onvoiceschanged = null;
      }
    };
  }, [voiceLang]);

  // Only clean up microphone capture and pending SSE abort on unmount.
  // DO NOT call stopSpeaking() here so voice responses finish uninterrupted even if the view switches!
  useEffect(() => {
    return () => {
      captureRef.current?.cancel();
      streamAbortRef.current?.abort();
      if (autoListenTimerRef.current !== null) {
        window.clearTimeout(autoListenTimerRef.current);
      }
    };
  }, []);

  // Keep local speakingMsgId aligned with the singleton engine state
  useEffect(() => {
    if (engineSnap.state === 'speaking' || engineSnap.state === 'reconnecting' || engineSnap.state === 'processing') {
      if (engineSnap.messageId !== null) setSpeakingMsgId(engineSnap.messageId);
    } else {
      setSpeakingMsgId(null);
    }
  }, [engineSnap.state, engineSnap.messageId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setLastFailedPrompt(null);
    authFetch(`/api/businesses/${business.id}/ai/messages`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load conversation history.');
        if (!active) return;
        setMessages(data.messages ?? []);
        if (data.quota) {
          setQuota(data.quota);
          onQuotaChange(data.quota.used, data.quota.limit);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load OSCAR.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [business.id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming, streamingText, listening]);

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter((m) => m.content.toLowerCase().includes(q));
  }, [messages, searchQuery]);

  function changeLang(next: VoiceLang) {
    setVoiceLang(next);
    saveVoiceLang(next);
    if (listening || transcribing) {
      captureRef.current?.cancel();
      captureRef.current = null;
      setListening(false);
      setTranscribing(false);
      setInterimText('');
      voiceEngine.setConversationState('idle');
    }
  }

  function stopGeneration() {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    setStreaming(false);
    setStatusLabel('');
    if (streamingText.trim()) {
      setMessages((prev) => [
        ...prev,
        {
          id: -Date.now(),
          role: 'assistant',
          content: streamingText.trim(),
          createdAt: new Date().toISOString(),
        },
      ]);
    }
    setStreamingText('');
    setStreamingTools([]);
  }

  async function sendPrompt(textToSend?: string, spokenOrigin = false) {
    const content = (textToSend ?? prompt).trim();
    if (!content || streaming) return;

    if (autoListenTimerRef.current !== null) {
      window.clearTimeout(autoListenTimerRef.current);
      autoListenTimerRef.current = null;
    }

    // Unlock audio on user gesture & explicitly interrupt any prior speech
    void unlockVoiceAudio();
    stopSpeaking('user_interrupt');
    setSpeakingMsgId(null);

    setError(null);
    setLastFailedPrompt(null);
    setPrompt('');
    setStreaming(true);
    setStreamingText('');
    setStreamingTools([]);
    setStatusLabel(voiceLang === 'hi-IN' ? 'OSCAR सोच रहा है…' : 'OSCAR is thinking…');
    voiceEngine.setConversationState('processing');

    // Optimistic user bubble
    const tempUserId = -Date.now();
    setMessages((prev) => [
      ...prev,
      { id: tempUserId, role: 'user', content, createdAt: new Date().toISOString() },
    ]);

    const abortController = new AbortController();
    streamAbortRef.current = abortController;
    const timeoutId = window.setTimeout(() => abortController.abort(), 45_000);

    let accumulated = '';
    let gotDone = false;

    try {
      const res = await authFetch(`/api/businesses/${business.id}/ai/chat/stream`, {
        method: 'POST',
        body: JSON.stringify({ prompt: content, language: voiceLang }),
        signal: abortController.signal,
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Request failed (status ${res.status}).`);
      }

      await readSseStream(res, (ev) => {
        const type = String(ev.type || '');
        if (type === 'user_saved' && ev.userMessage) {
          const saved = ev.userMessage as AiChatMessage;
          setMessages((prev) => prev.map((m) => (m.id === tempUserId ? saved : m)));
        } else if (type === 'status' && typeof ev.label === 'string') {
          setStatusLabel(ev.label);
        } else if (type === 'tool' && ev.tool) {
          const pill = ev.tool as ToolPill;
          setStreamingTools((prev) => [...prev, pill]);
        } else if (type === 'navigate' && typeof ev.section === 'string') {
          onNavigate?.(ev.section as DashboardSection);
        } else if (type === 'delta' && typeof ev.text === 'string') {
          accumulated += ev.text;
          setStreamingText(accumulated);
          setStatusLabel('');
        } else if (type === 'done') {
          gotDone = true;
          if (ev.assistantMessage) {
            const savedBot = ev.assistantMessage as AiChatMessage;
            const actions = Array.isArray(ev.toolActions) ? (ev.toolActions as ToolPill[]) : [];
            setMessages((prev) => [...prev, savedBot]);
            if (actions.length > 0) {
              setToolMap((prev) => ({ ...prev, [savedBot.id]: actions }));
            }
            if (autoSpeak && (spokenOrigin || continuousModeRef.current) && savedBot.content) {
              const started = speakText(savedBot.content, voiceLang, {
                messageId: savedBot.id,
                voiceName: selectedVoiceName,
                onStart: () => setSpeakingMsgId(savedBot.id),
                onEnd: () => {
                  setSpeakingMsgId(null);
                  // Auto-resume listening only after the FULL spoken response completes!
                  if (continuousModeRef.current) {
                    autoListenTimerRef.current = window.setTimeout(() => {
                      autoListenTimerRef.current = null;
                      if (continuousModeRef.current) {
                        toggleVoiceInputRef.current();
                      }
                    }, 350);
                  }
                },
                onError: (msg) => {
                  setSpeakingMsgId(null);
                  setError(msg);
                },
              });
              if (!started) {
                voiceEngine.setConversationState('completed');
              }
            } else {
              voiceEngine.setConversationState('completed');
            }
          }
          if (ev.quota && typeof ev.quota === 'object') {
            const q = ev.quota as { used: number; limit: number };
            setQuota(q);
            onQuotaChange(q.used, q.limit);
          }
        } else if (type === 'error' && typeof ev.error === 'string') {
          throw new Error(ev.error);
        }
      });

      if (!gotDone && accumulated.trim() && !abortController.signal.aborted) {
        setMessages((prev) => [
          ...prev,
          { id: -Date.now() - 1, role: 'assistant', content: accumulated.trim(), createdAt: new Date().toISOString() },
        ]);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        if (!accumulated.trim()) {
          setError(
            voiceLang === 'hi-IN'
              ? 'जवाब रोक दिया गया या समय समाप्त हो गया।'
              : 'Response stopped or timed out. Tap Retry to ask again.',
          );
          setLastFailedPrompt(content);
          voiceEngine.setConversationState('idle');
        }
      } else {
        setMessages((prev) => prev.filter((m) => m.id !== tempUserId));
        setError(
          err instanceof Error
            ? err.message
            : voiceLang === 'hi-IN'
              ? 'OSCAR से संपर्क नहीं हो सका। कृपया पुनः प्रयास करें।'
              : 'Could not reach OSCAR right now. Please try again.',
        );
        setLastFailedPrompt(content);
        voiceEngine.setConversationState('unavailable');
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

  function toggleVoiceInput() {
    if (autoListenTimerRef.current !== null) {
      window.clearTimeout(autoListenTimerRef.current);
      autoListenTimerRef.current = null;
    }
    if (listening) {
      captureRef.current?.stop();
      return;
    }
    if (transcribing) {
      captureRef.current?.cancel();
      captureRef.current = null;
      setTranscribing(false);
      voiceEngine.setConversationState('idle');
      return;
    }
    // Unlock audio on user gesture & intentionally interrupt OSCAR speech when user speaks
    void unlockVoiceAudio();
    stopSpeaking('user_interrupt');
    setSpeakingMsgId(null);
    setError(null);
    setInterimText('');
    setListening(true);
    voiceEngine.setConversationState('listening');

    captureRef.current = startVoiceCapture({
      lang: voiceLang,
      onInterim: (t) => setInterimText(t),
      onTranscribing: () => {
        setListening(false);
        setTranscribing(true);
        voiceEngine.setConversationState('processing');
      },
      onFinal: (spoken) => {
        captureRef.current = null;
        setListening(false);
        setTranscribing(false);
        setInterimText('');
        if (spoken) {
          setPrompt(spoken);
          void sendPrompt(spoken, true);
        } else {
          voiceEngine.setConversationState('idle');
        }
      },
      onError: (msg) => {
        captureRef.current = null;
        setListening(false);
        setTranscribing(false);
        setInterimText('');
        setError(msg);
        voiceEngine.setConversationState('idle');
      },
    });
  }

  toggleVoiceInputRef.current = toggleVoiceInput;

  function handleReadAloud(msg: AiChatMessage) {
    if (speakingMsgId === msg.id) {
      stopSpeaking('user_cancel');
      setSpeakingMsgId(null);
      return;
    }
    void unlockVoiceAudio();
    setError(null);
    speakText(msg.content, voiceLang, {
      messageId: msg.id,
      voiceName: selectedVoiceName,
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
    window.setTimeout(() => setCopiedId(null), 1600);
  }

  async function handleClearOrNewChat() {
    if (autoListenTimerRef.current !== null) {
      window.clearTimeout(autoListenTimerRef.current);
      autoListenTimerRef.current = null;
    }
    setError(null);
    setLastFailedPrompt(null);
    streamAbortRef.current?.abort();
    stopSpeaking('user_cancel');
    setSpeakingMsgId(null);
    setSearchQuery('');
    try {
      const res = await authFetch(`/api/businesses/${business.id}/ai/messages`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Unable to clear history.');
      setMessages([]);
      setToolMap({});
    } catch {
      setError('Unable to start a new conversation right now.');
    }
  }

  const effectiveVoiceState = listening
    ? 'listening'
    : transcribing || streaming
      ? 'processing'
      : engineSnap.state;
  const voiceStatusText = getVoiceStateLabel(effectiveVoiceState, voiceLang, {
    index: engineSnap.chunkIndex,
    total: engineSnap.chunkTotal,
  });

  return (
    <div className="flex flex-col h-[calc(100vh-9.5rem)] min-h-[560px] rounded-xl border border-[#222733] bg-[#14171E] overflow-hidden">
      {/* Header */}
      <div className="px-5 py-3.5 border-b border-[#222733] flex flex-wrap items-center justify-between gap-3 bg-[#0D0F12]">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="font-mono text-sm font-bold text-[#EDEFF5]">OSCAR</h3>
            <span className="text-xs text-[#7E8696]">·</span>
            <span
              className={cn(
                'font-mono text-[11px] truncate',
                effectiveVoiceState === 'listening'
                  ? 'text-emerald-400'
                  : effectiveVoiceState === 'speaking'
                    ? 'text-blue-400'
                    : effectiveVoiceState === 'reconnecting'
                      ? 'text-amber-400'
                      : effectiveVoiceState === 'unavailable'
                        ? 'text-red-400'
                        : effectiveVoiceState === 'processing'
                          ? 'text-violet-400'
                          : 'text-[#7E8696]',
              )}
            >
              {voiceStatusText}
            </span>
          </div>
          <p className="text-[11px] text-[#7E8696] truncate">
            {business.name} · English, Hindi &amp; Hinglish ·{' '}
            {engineSnap.engine === 'neural'
              ? 'Natural neural voice'
              : engineSnap.engine === 'browser'
                ? 'Device voice fallback'
                : 'Uninterrupted speech'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <VoiceLanguageToggle value={voiceLang} onChange={changeLang} />

          <select
            value={selectedVoiceName}
            onChange={(e) => {
              setSelectedVoiceName(e.target.value);
              saveVoiceName(e.target.value);
            }}
            aria-label="Select voice"
            className="hidden sm:block h-8 max-w-[150px] rounded-md border border-[#222733] bg-[#14171E] px-2 text-[11px] text-[#EDEFF5]"
          >
            <optgroup label="Natural Voices">
              {NEURAL_VOICE_OPTIONS.map((v) => (
                <option key={v.value} value={v.value}>
                  {v.label}
                </option>
              ))}
            </optgroup>
            {voices.length > 0 && (
              <optgroup label="Device Fallback Voices">
                {voices.map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name.replace(/Google |Microsoft /g, '')}
                  </option>
                ))}
              </optgroup>
            )}
          </select>

          <button
            type="button"
            onClick={() => {
              const next = !continuousMode;
              setContinuousMode(next);
              saveContinuousMode(next);
              if (next) void unlockVoiceAudio();
            }}
            title="Hands-free continuous conversation: automatically listen after OSCAR finishes speaking"
            className={cn(
              'h-8 px-2.5 inline-flex items-center gap-1.5 rounded-md border text-[11px] font-medium transition-colors',
              continuousMode
                ? 'border-emerald-500/40 bg-emerald-950/60 text-emerald-300'
                : 'border-[#222733] bg-[#14171E] text-[#7E8696] hover:text-[#EDEFF5]',
            )}
          >
            <Mic className="w-3 h-3" />
            <span className="hidden lg:inline">{continuousMode ? 'Hands-free' : 'Push-to-talk'}</span>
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
            title={autoSpeak ? 'Mute automatic voice replies' : 'Read voice replies aloud'}
            className={cn(
              'h-8 px-2.5 inline-flex items-center gap-1.5 rounded-md border text-xs font-medium transition-colors',
              autoSpeak
                ? 'border-[#2563EB]/50 bg-[#2563EB]/15 text-blue-300'
                : 'border-[#222733] bg-[#14171E] text-[#7E8696]',
            )}
          >
            {autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span className="hidden md:inline">{autoSpeak ? 'Voice On' : 'Voice Off'}</span>
          </button>

          <div className="flex items-center gap-1 border-r border-[#222733] pr-2 mr-0.5">
            <button
              type="button"
              onClick={() => setResearchModalTab('research')}
              title="Live cited expert research (CA, CFA, CS, tax, law)"
              className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-md border border-[#222733] bg-[#14171E] text-xs text-[#EDEFF5] hover:border-[#2563EB]/60 hover:text-white transition-colors"
            >
              <Globe className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden xl:inline">Research</span>
            </button>
            <button
              type="button"
              onClick={() => setResearchModalTab('calculator')}
              title="Deterministic financial calculator (Ratios, DCF, NPV/IRR, Break-Even, Bonds, Z-Score)"
              className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-md border border-[#222733] bg-[#14171E] text-xs text-[#EDEFF5] hover:border-[#2563EB]/60 hover:text-white transition-colors"
            >
              <Calculator className="w-3.5 h-3.5 text-blue-400" />
              <span className="hidden xl:inline">Calc</span>
            </button>
            <button
              type="button"
              onClick={() => setResearchModalTab('knowledge')}
              title="Workspace & global knowledge base documents"
              className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-md border border-[#222733] bg-[#14171E] text-xs text-[#EDEFF5] hover:border-[#2563EB]/60 hover:text-white transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5 text-violet-400" />
              <span className="hidden xl:inline">Docs</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setShowSearch((s) => !s);
              if (showSearch) setSearchQuery('');
            }}
            aria-label="Search conversation"
            className={cn(
              'h-8 w-8 rounded-md border inline-flex items-center justify-center transition-colors',
              showSearch ? 'border-[#2563EB]/50 bg-[#2563EB]/15 text-blue-300' : 'border-[#222733] bg-[#14171E] text-[#7E8696] hover:text-white',
            )}
          >
            <Search className="w-3.5 h-3.5" />
          </button>

          <span className="font-mono text-xs text-[#7E8696] tabular-nums hidden sm:inline">
            {quota.used}/{quota.limit}
          </span>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClearOrNewChat}
              className="h-8 px-2.5 inline-flex items-center gap-1 rounded-md border border-[#222733] bg-[#14171E] text-xs text-[#EDEFF5] hover:bg-[#1B202B]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">New chat</span>
            </button>
          )}
        </div>
      </div>

      {/* Optional Conversation Search Bar */}
      {showSearch && (
        <div className="px-5 py-2.5 border-b border-[#222733] bg-[#0D0F12] flex items-center gap-2">
          <Search className="w-3.5 h-3.5 text-[#7E8696]" />
          <input
            type="text"
            autoFocus
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search messages in this conversation…"
            className="flex-1 bg-transparent text-xs text-[#EDEFF5] outline-none placeholder:text-[#7E8696]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-[#7E8696] hover:text-white"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Transcript */}
      <div className="flex-1 overflow-y-auto px-5 py-6 space-y-5 bg-[#0D0F12]">
        {loading ? (
          <div className="py-12 text-center font-mono text-sm text-[#7E8696]">Loading conversation…</div>
        ) : filteredMessages.length === 0 && !streaming ? (
          <div className="max-w-2xl mx-auto py-8">
            <h4 className="text-lg font-semibold text-[#EDEFF5]">
              {searchQuery
                ? 'No messages match your search'
                : voiceLang === 'hi-IN'
                  ? 'नमस्ते! मैं OSCAR हूँ — कैसे मदद करूँ?'
                  : 'Hey! I’m OSCAR — how can I help today?'}
            </h4>
            {!searchQuery && (
              <>
                <p className="text-sm text-[#7E8696] mt-1.5 leading-relaxed">
                  {voiceLang === 'hi-IN'
                    ? 'मुझसे हिंदी, इंग्लिश या हिंग्लिश में बात करें या बोलकर पूछें। मैं लाइव डेटा देख सकता हूँ, टास्क बना सकता हूँ और पेज खोल सकता हूँ।'
                    : 'Talk or type naturally in English, Hindi, or Hinglish. I can check live metrics, create tasks, open workspace pages, and follow multi-turn conversations.'}
                </p>
                <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {SUGGESTIONS[voiceLang].map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => void sendPrompt(item)}
                      className="text-left p-4 rounded-xl border border-[#222733] bg-[#14171E] hover:border-[#2563EB]/60 hover:bg-[#1B202B] text-xs text-[#EDEFF5] leading-relaxed transition-colors"
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        ) : (
          filteredMessages.map((msg) => {
            const tools = toolMap[msg.id] ?? [];
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={cn(
                  'max-w-3xl rounded-xl px-5 py-3.5 text-sm leading-relaxed',
                  isUser
                    ? 'ml-auto bg-[#2563EB] text-white'
                    : 'mr-auto bg-[#14171E] text-[#EDEFF5] border border-[#222733]',
                )}
              >
                <div className="flex items-center justify-between gap-4 mb-1.5">
                  <div className="flex items-center gap-2">
                    <p className={cn('font-mono text-[11px] font-medium', isUser ? 'text-white/80' : 'text-[#7E8696]')}>
                      {isUser ? (voiceLang === 'hi-IN' ? 'आप' : 'You') : 'OSCAR'}
                    </p>
                    <span className={cn('font-mono text-[10px] tabular-nums', isUser ? 'text-white/60' : 'text-[#7E8696]')}>
                      {formatTime(msg.createdAt)}
                    </span>
                  </div>
                  {!isUser && (
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleCopy(msg)}
                        aria-label="Copy response"
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#7E8696] hover:text-white"
                      >
                        {copiedId === msg.id ? <Check className="w-3.5 h-3.5 text-[#10B981]" /> : <Copy className="w-3.5 h-3.5" />}
                        <span className="hidden sm:inline">{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReadAloud(msg)}
                        className={cn(
                          'inline-flex items-center gap-1 text-[11px] font-medium transition-colors',
                          speakingMsgId === msg.id ? 'text-blue-400' : 'text-[#7E8696] hover:text-white',
                        )}
                      >
                        {speakingMsgId === msg.id ? (
                          <>
                            <VoiceWaveform active tone="blue" bars={3} className="h-3.5" />
                            <span>Stop</span>
                          </>
                        ) : (
                          <>
                            <Volume2 className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">{voiceLang === 'hi-IN' ? 'सुनें' : 'Listen'}</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>

                {tools.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {tools.map((t, idx) => (
                      <span
                        key={`${t.name}-${idx}`}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#1B202B] border border-[#343C4E] text-[10px] font-medium text-[#EDEFF5]"
                      >
                        <Wrench className="w-2.5 h-2.5 text-blue-400" />
                        {t.summary || t.name.replace(/_/g, ' ')}
                      </span>
                    ))}
                  </div>
                )}

                <FormattedMessage content={msg.content} />
                {!isUser && (msg.citations?.length || msg.researchMeta) ? (
                  <CitationsList
                    citations={msg.citations}
                    researchMeta={msg.researchMeta}
                    variant="dark"
                  />
                ) : null}
              </div>
            );
          })
        )}

        {/* Active streaming bubble */}
        {streaming && (
          <div className="mr-auto max-w-3xl rounded-xl px-5 py-3.5 text-sm leading-relaxed bg-[#14171E] text-[#EDEFF5] border border-[#222733]">
            <div className="flex items-center justify-between gap-4 mb-1.5">
              <span className="font-mono text-[11px] font-medium text-blue-400 inline-flex items-center gap-1.5">
                <Loader2 className="w-3 h-3 animate-spin" />
                {statusLabel || 'OSCAR'}
              </span>
              <button
                type="button"
                onClick={stopGeneration}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#7E8696] hover:text-red-400"
              >
                <Square className="w-3 h-3 fill-current" />
                Stop
              </button>
            </div>
            {streamingTools.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-2">
                {streamingTools.map((t, idx) => (
                  <span
                    key={`${t.name}-${idx}`}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#1B202B] border border-[#343C4E] text-[10px] font-medium text-[#EDEFF5]"
                  >
                    <Wrench className="w-2.5 h-2.5 text-blue-400" />
                    {t.summary || t.name.replace(/_/g, ' ')}
                  </span>
                ))}
              </div>
            )}
            {streamingText ? (
              <FormattedMessage content={streamingText} />
            ) : (
              <div className="flex items-center gap-1 py-1">
                <span className="w-1.5 h-1.5 rounded-full bg-[#7E8696] animate-bounce" />
                <span className="w-1.5 h-1.5 rounded-full bg-[#7E8696] animate-bounce [animation-delay:0.15s]" />
                <span className="w-1.5 h-1.5 rounded-full bg-[#7E8696] animate-bounce [animation-delay:0.3s]" />
              </div>
            )}
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Live Voice Listening / Speaking / Reconnecting / Status Bar */}
      {(listening ||
        transcribing ||
        engineSnap.state === 'speaking' ||
        engineSnap.state === 'reconnecting' ||
        engineSnap.state === 'completed' ||
        engineSnap.state === 'unavailable') && (
        <div
          className={cn(
            'mx-4 mb-2 px-4 py-2.5 rounded-lg border flex items-center justify-between gap-4',
            listening
              ? 'bg-emerald-950/60 border-emerald-800/70'
              : transcribing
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
          <div className="flex items-center gap-3 min-w-0">
            {(listening || transcribing || engineSnap.state === 'speaking') && (
              <VoiceWaveform
                active
                tone={listening ? 'emerald' : transcribing ? 'violet' : 'blue'}
                bars={5}
                className="h-4"
              />
            )}
            <div className="min-w-0">
              <p
                className={cn(
                  'font-mono text-[11px] font-semibold',
                  listening
                    ? 'text-emerald-300'
                    : transcribing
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
                {voiceStatusText}
              </p>
              {interimText ? <p className="text-xs text-emerald-100 truncate">{interimText}</p> : null}
            </div>
          </div>
          {listening ? (
            <button
              type="button"
              onClick={toggleVoiceInput}
              className="h-7 px-3 rounded-md bg-emerald-600 text-white text-xs font-medium shrink-0"
            >
              {voiceLang === 'hi-IN' ? 'भेजें' : 'Done'}
            </button>
          ) : engineSnap.state === 'speaking' || engineSnap.state === 'reconnecting' ? (
            <button
              type="button"
              onClick={() => stopSpeaking('user_interrupt')}
              className="h-7 px-3 rounded-md border border-[#343C4E] bg-[#1B202B] text-white text-xs font-medium shrink-0 inline-flex items-center gap-1 hover:bg-[#222733]"
            >
              <Square className="w-2.5 h-2.5 fill-current" />
              {voiceLang === 'hi-IN' ? 'रोकें' : 'Interrupt'}
            </button>
          ) : null}
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendPrompt();
        }}
        className="border-t border-[#222733] p-4 bg-[#14171E] space-y-2.5"
      >
        {error ? (
          <div className="rounded-lg bg-red-950/60 border border-red-900/70 px-3.5 py-2 flex items-center justify-between gap-3 text-xs text-red-200">
            <span className="truncate">{error}</span>
            <div className="flex items-center gap-2 shrink-0">
              {lastFailedPrompt && (
                <button
                  type="button"
                  onClick={() => void sendPrompt(lastFailedPrompt)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-red-900/50 border border-red-800 font-medium text-white hover:bg-red-900"
                >
                  <RotateCcw className="w-3 h-3" />
                  Retry
                </button>
              )}
              <button
                type="button"
                onClick={() => setError(null)}
                aria-label="Dismiss error"
                className="text-red-300/80 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : null}

        <div className="flex items-end gap-2.5">
          <button
            type="button"
            onClick={toggleVoiceInput}
            aria-label={listening ? 'Stop voice input' : 'Start voice input'}
            title={voiceLang === 'hi-IN' ? 'बोलकर पूछें' : 'Speak your question'}
            className={cn(
              'h-[62px] w-14 shrink-0 rounded-xl border inline-flex items-center justify-center transition-all',
              listening
                ? 'border-emerald-500 bg-emerald-600 text-white shadow-md shadow-emerald-600/25'
                : transcribing
                  ? 'border-violet-500 bg-violet-600 text-white shadow-md shadow-violet-600/25'
                  : 'border-[#222733] bg-[#0D0F12] text-[#EDEFF5] hover:border-[#2563EB]',
            )}
          >
            {listening ? <MicOff className="w-5 h-5" /> : transcribing ? <Loader2 className="w-5 h-5 animate-spin" /> : <Mic className="w-5 h-5" />}
          </button>
          <Textarea
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendPrompt();
              }
            }}
            placeholder={
              voiceLang === 'hi-IN'
                ? 'OSCAR से कुछ भी पूछें, टास्क बनवाएँ या बोलें…'
                : 'Ask OSCAR anything, check live data, or speak a command…'
            }
            className="resize-none flex-1"
          />
          {streaming ? (
            <Button type="button" variant="secondary" onClick={stopGeneration} className="h-[62px] px-5">
              <Square className="w-4 h-4 fill-current" />
              Stop
            </Button>
          ) : (
            <Button type="submit" disabled={!prompt.trim()} className="h-[62px] px-5">
              <Send className="w-4 h-4" />
              {voiceLang === 'hi-IN' ? 'भेजें' : 'Send'}
            </Button>
          )}
        </div>
        {messages.length > 0 && (
          <div className="flex items-center justify-between text-[11px] text-[#8A94A3]">
            <span>Enter to send · Shift+Enter for new line</span>
            <button
              type="button"
              onClick={handleClearOrNewChat}
              className="inline-flex items-center gap-1 hover:text-[#DC2626] transition-colors"
            >
              <Trash2 className="w-3 h-3" />
              Clear chat
            </button>
          </div>
        )}
      </form>

      {researchModalTab && (
        <ResearchToolsModal
          business={business}
          initialTab={researchModalTab}
          onClose={() => setResearchModalTab(null)}
        />
      )}
    </div>
  );
}
