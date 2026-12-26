import React from 'react';
import { Mic, MicOff, Volume2 } from 'lucide-react';
import { cn } from '../../lib/utils';
import type { VoiceConversationState, VoiceLang } from '../../lib/voice';

export type VoiceModeState = 'idle' | 'listening' | 'processing' | 'speaking';

export function getVoiceStateLabel(
  state: VoiceConversationState,
  lang: VoiceLang,
  progress?: { index: number; total: number },
): string {
  const suffix =
    state === 'speaking' && progress && progress.total > 1
      ? ` (${progress.index}/${progress.total})`
      : '';
  if (lang === 'hi-IN') {
    switch (state) {
      case 'listening':
        return 'OSCAR सुन रहा है…';
      case 'processing':
        return 'OSCAR सोच रहा है…';
      case 'speaking':
        return `OSCAR बोल रहा है${suffix}`;
      case 'completed':
        return 'OSCAR का जवाब पूरा हुआ';
      case 'reconnecting':
        return 'पुनः कनेक्ट हो रहा है…';
      case 'unavailable':
        return 'वॉइस अभी अस्थायी रूप से उपलब्ध नहीं है';
      default:
        return 'तैयार है';
    }
  }
  switch (state) {
    case 'listening':
      return 'OSCAR is listening';
    case 'processing':
      return 'OSCAR is thinking';
    case 'speaking':
      return `OSCAR is speaking${suffix}`;
    case 'completed':
      return 'OSCAR has finished';
    case 'reconnecting':
      return 'Reconnecting';
    case 'unavailable':
      return 'Voice temporarily unavailable';
    default:
      return 'Standing by';
  }
}

export function VoiceLanguageToggle({
  value,
  onChange,
  darkAware = true,
  className,
}: {
  value: VoiceLang;
  onChange: (lang: VoiceLang) => void;
  darkAware?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'inline-flex items-center p-0.5 rounded-lg border text-[11px] font-medium shrink-0',
        darkAware
          ? 'bg-[#F1F3F7] dark:bg-[#0D0F12] border-[#DCE1EA] dark:border-[#222733]'
          : 'bg-[#F1F3F7] border-[#DCE1EA]',
        className,
      )}
      role="group"
      aria-label="Voice language"
    >
      <button
        type="button"
        onClick={() => onChange('en-US')}
        className={cn(
          'px-2 py-1 rounded-md transition-colors whitespace-nowrap',
          value === 'en-US'
            ? darkAware
              ? 'bg-white dark:bg-[#1B202B] text-[#0B0F19] dark:text-[#EDEFF5] shadow-[0_1px_2px_rgba(11,15,25,0.08)]'
              : 'bg-white text-[#0B0F19] shadow-[0_1px_2px_rgba(11,15,25,0.08)]'
            : darkAware
              ? 'text-[#647082] dark:text-[#7E8696] hover:text-[#0B0F19] dark:hover:text-white'
              : 'text-[#647082] hover:text-[#0B0F19]',
        )}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => onChange('hi-IN')}
        className={cn(
          'px-2 py-1 rounded-md transition-colors whitespace-nowrap',
          value === 'hi-IN'
            ? darkAware
              ? 'bg-white dark:bg-[#1B202B] text-[#0B0F19] dark:text-[#EDEFF5] shadow-[0_1px_2px_rgba(11,15,25,0.08)]'
              : 'bg-white text-[#0B0F19] shadow-[0_1px_2px_rgba(11,15,25,0.08)]'
            : darkAware
              ? 'text-[#647082] dark:text-[#7E8696] hover:text-[#0B0F19] dark:hover:text-white'
              : 'text-[#647082] hover:text-[#0B0F19]',
        )}
      >
        हिंदी
      </button>
    </div>
  );
}

export function VoiceWaveform({
  active = false,
  tone = 'blue',
  bars = 5,
  className,
}: {
  active?: boolean;
  tone?: 'blue' | 'emerald' | 'violet';
  bars?: number;
  className?: string;
}) {
  const colorClass =
    tone === 'emerald'
      ? 'bg-emerald-500'
      : tone === 'violet'
        ? 'bg-violet-500'
        : 'bg-[#2563EB]';
  const heights = ['h-3', 'h-5', 'h-7', 'h-5', 'h-3', 'h-6', 'h-4'];

  return (
    <div className={cn('inline-flex items-center gap-1 h-8', className)} aria-hidden="true">
      {Array.from({ length: bars }).map((_, idx) => (
        <span
          key={idx}
          className={cn(
            'w-1 rounded-full transition-all',
            heights[idx % heights.length],
            active ? `${colorClass} voice-eq-bar` : 'bg-[#CBD5E1] h-1.5',
          )}
          style={active ? { animationDelay: `${idx * 0.12}s` } : undefined}
        />
      ))}
    </div>
  );
}

export function VoiceOrbButton({
  state,
  onClick,
  lang,
  disabled = false,
}: {
  state: VoiceModeState;
  onClick: () => void;
  lang: VoiceLang;
  disabled?: boolean;
}) {
  const isListening = state === 'listening';
  const isProcessing = state === 'processing';
  const isSpeaking = state === 'speaking';

  const label =
    lang === 'hi-IN'
      ? isListening
        ? 'रोकने के लिए टैप करें'
        : isProcessing
          ? 'समझ रहे हैं…'
          : isSpeaking
            ? 'बोल रहा है…'
            : 'बोलने के लिए टैप करें'
      : isListening
        ? 'Tap to stop listening'
        : isProcessing
          ? 'Parsing your voice…'
          : isSpeaking
            ? 'Speaking…'
            : 'Tap to speak';

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative flex items-center justify-center w-24 h-24">
        {(isListening || isSpeaking) && (
          <>
            <span
              className={cn(
                'absolute inset-1 rounded-full voice-pulse-ring',
                isListening ? 'bg-emerald-500/30' : 'bg-[#2563EB]/25',
              )}
            />
            <span
              className={cn(
                'absolute inset-1 rounded-full voice-pulse-ring-delayed',
                isListening ? 'bg-emerald-500/20' : 'bg-[#2563EB]/15',
              )}
            />
          </>
        )}
        <button
          type="button"
          onClick={onClick}
          disabled={disabled || isProcessing}
          aria-label={label}
          className={cn(
            'relative z-10 w-18 h-18 rounded-full flex items-center justify-center text-white transition-all duration-200 shadow-lg active:scale-95 disabled:opacity-60',
            isListening
              ? 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/30'
              : isProcessing
                ? 'bg-violet-600 shadow-violet-600/30'
                : isSpeaking
                  ? 'bg-[#2563EB] shadow-blue-600/30'
                  : 'bg-[#0B0F19] hover:bg-[#1E2536] shadow-slate-900/25',
          )}
        >
          {isListening ? (
            <MicOff className="w-7 h-7" />
          ) : isSpeaking ? (
            <Volume2 className="w-7 h-7" />
          ) : (
            <Mic className="w-7 h-7" />
          )}
        </button>
      </div>

      <VoiceWaveform
        active={isListening || isProcessing || isSpeaking}
        tone={isListening ? 'emerald' : isProcessing ? 'violet' : 'blue'}
        bars={7}
      />

      <p className="text-xs font-medium text-[#374151]">{label}</p>
    </div>
  );
}
