import { authFetch } from './firebase';
import type { DashboardSection } from '../types';
import {
  cleanTextForSpeech,
  getAvailableVoices,
  getSavedContinuousMode,
  getSavedVoiceLang,
  getSavedVoiceName,
  isSpeechSynthesisSupported,
  saveContinuousMode,
  saveVoiceLang,
  saveVoiceName,
  splitIntoSpeechChunks,
  voiceEngine,
  type NeuralVoiceName,
  type SpeakOptions,
  type VoiceConversationState,
  type VoiceDiagnosticEntry,
  type VoiceEngineSnapshot,
  type VoiceLang,
} from './voice-engine';

export {
  cleanTextForSpeech,
  getAvailableVoices,
  getSavedContinuousMode,
  getSavedVoiceLang,
  getSavedVoiceName,
  isSpeechSynthesisSupported,
  saveContinuousMode,
  saveVoiceLang,
  saveVoiceName,
  splitIntoSpeechChunks,
  voiceEngine,
  type NeuralVoiceName,
  type SpeakOptions,
  type VoiceConversationState,
  type VoiceDiagnosticEntry,
  type VoiceEngineSnapshot,
  type VoiceLang,
};

export function unlockVoiceAudio(): Promise<void> {
  return voiceEngine.unlockAudio();
}

export function getVoiceDiagnostics(): VoiceDiagnosticEntry[] {
  return voiceEngine.getDiagnostics();
}

export interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionResultEvent) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

interface SpeechRecognitionResultItem {
  isFinal?: boolean;
  0: { transcript: string };
}

interface SpeechRecognitionResultEvent {
  resultIndex?: number;
  results: ArrayLike<SpeechRecognitionResultItem>;
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
}

export function isMediaRecorderSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined'
  );
}

export function isAnyVoiceInputSupported(): boolean {
  return isSpeechRecognitionSupported() || isMediaRecorderSupported();
}

export function createSpeechRecognition(lang: VoiceLang): BrowserSpeechRecognition | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
  if (!Ctor) return null;
  const rec = new Ctor();
  rec.continuous = false;
  rec.interimResults = true;
  rec.lang = lang;
  return rec;
}

export function speakText(
  rawText: string,
  lang: VoiceLang,
  callbacks?: SpeakOptions,
): boolean {
  return voiceEngine.speak(rawText, lang, callbacks);
}

export function stopSpeaking(
  reason: 'user_interrupt' | 'user_cancel' | 'new_turn' | 'error' = 'user_cancel',
): void {
  voiceEngine.stop(reason);
}

// ---------------------------------------------------------------------------
// Dual-engine voice capture (SpeechRecognition + MediaRecorder AI fallback)
// ---------------------------------------------------------------------------

export interface VoiceCaptureController {
  mode: 'speech' | 'recorder';
  stop: () => void;
  cancel: () => void;
}

export interface StartVoiceCaptureOptions {
  lang: VoiceLang;
  preferRecorder?: boolean;
  maxDurationMs?: number;
  onInterim?: (text: string) => void;
  onTranscribing?: () => void;
  onFinal: (transcript: string) => void;
  onError: (message: string) => void;
  onModeChange?: (mode: 'speech' | 'recorder') => void;
}

function getPermissionErrorMessage(lang: VoiceLang): string {
  return lang === 'hi-IN'
    ? 'माइक्रोफ़ोन की अनुमति नहीं मिली। ब्राउज़र में माइक allow करें और फिर प्रयास करें।'
    : 'Microphone permission was denied. Allow microphone access in your browser and try again.';
}

function getGenericVoiceErrorMessage(lang: VoiceLang): string {
  return lang === 'hi-IN'
    ? 'आवाज़ स्पष्ट नहीं सुनी जा सकी। कृपया माइक के पास बोलें या टाइप करें।'
    : 'Could not hear you clearly. Please speak closer to the mic or type instead.';
}

function pickRecorderMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg'];
  for (const mime of candidates) {
    if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

function startRecorderCapture(
  opts: StartVoiceCaptureOptions,
  cancelledRef: { current: boolean },
): VoiceCaptureController {
  opts.onModeChange?.('recorder');
  let recorder: MediaRecorder | null = null;
  let stream: MediaStream | null = null;
  let autoStopTimer: number | null = null;
  const chunks: BlobPart[] = [];

  const cleanupStream = () => {
    if (autoStopTimer) {
      window.clearTimeout(autoStopTimer);
      autoStopTimer = null;
    }
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
      stream = null;
    }
  };

  navigator.mediaDevices
    .getUserMedia({ audio: true })
    .then((mediaStream) => {
      if (cancelledRef.current) {
        for (const track of mediaStream.getTracks()) track.stop();
        return;
      }
      stream = mediaStream;
      const mimeType = pickRecorderMimeType();
      recorder = mimeType ? new MediaRecorder(mediaStream, { mimeType }) : new MediaRecorder(mediaStream);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = async () => {
        const finalMime = recorder?.mimeType || mimeType || 'audio/webm';
        cleanupStream();
        if (cancelledRef.current) return;
        const blob = new Blob(chunks, { type: finalMime });
        if (blob.size < 400) {
          opts.onError(getGenericVoiceErrorMessage(opts.lang));
          return;
        }
        opts.onTranscribing?.();
        try {
          const audioBase64 = await blobToBase64(blob);
          const res = await authFetch('/api/voice/transcribe', {
            method: 'POST',
            body: JSON.stringify({ audioBase64, mimeType: finalMime, language: opts.lang }),
          });
          const data = await res.json().catch(() => ({}));
          if (cancelledRef.current) return;
          if (!res.ok || !data?.transcript) {
            opts.onError(data?.error || getGenericVoiceErrorMessage(opts.lang));
            return;
          }
          opts.onFinal(String(data.transcript).trim());
        } catch {
          if (!cancelledRef.current) {
            opts.onError(
              opts.lang === 'hi-IN'
                ? 'आवाज़ ट्रांसक्राइब करने में समस्या आई। कृपया पुनः प्रयास करें।'
                : 'Could not transcribe audio right now. Please try again or type instead.',
            );
          }
        }
      };

      recorder.onerror = () => {
        cleanupStream();
        if (!cancelledRef.current) opts.onError(getGenericVoiceErrorMessage(opts.lang));
      };

      recorder.start(250);
      autoStopTimer = window.setTimeout(() => {
        if (recorder && recorder.state === 'recording') {
          recorder.stop();
        }
      }, opts.maxDurationMs ?? 15_000);
    })
    .catch((err) => {
      cleanupStream();
      if (cancelledRef.current) return;
      const errName = err instanceof Error ? err.name : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        opts.onError(getPermissionErrorMessage(opts.lang));
      } else {
        opts.onError(getGenericVoiceErrorMessage(opts.lang));
      }
    });

  return {
    mode: 'recorder',
    stop: () => {
      if (recorder && recorder.state === 'recording') {
        recorder.stop();
      } else {
        cancelledRef.current = true;
        cleanupStream();
      }
    },
    cancel: () => {
      cancelledRef.current = true;
      if (recorder && recorder.state === 'recording') {
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
      cleanupStream();
    },
  };
}

export function startVoiceCapture(opts: StartVoiceCaptureOptions): VoiceCaptureController {
  const cancelledRef = { current: false };
  const canUseRecorder = isMediaRecorderSupported();
  const canUseSpeech = isSpeechRecognitionSupported();

  if (!canUseRecorder && !canUseSpeech) {
    opts.onError(
      opts.lang === 'hi-IN'
        ? 'इस ब्राउज़र में वॉइस इनपुट उपलब्ध नहीं है। कृपया टाइप करके संदेश भेजें।'
        : 'Voice input is not supported in this browser. Please type your message instead.',
    );
    return { mode: 'speech', stop: () => {}, cancel: () => {} };
  }

  // Prefer server-side recorder if explicitly requested or SpeechRecognition is absent
  if ((opts.preferRecorder && canUseRecorder) || (!canUseSpeech && canUseRecorder)) {
    return startRecorderCapture(opts, cancelledRef);
  }

  // Primary: native SpeechRecognition with automatic fallback to MediaRecorder on iframe/service errors
  let activeFallback: VoiceCaptureController | null = null;
  let fellBack = false;
  let finalText = '';
  let handledError = false;

  const rec = createSpeechRecognition(opts.lang);
  if (!rec) {
    return startRecorderCapture(opts, cancelledRef);
  }

  opts.onModeChange?.('speech');

  rec.onresult = (ev) => {
    if (cancelledRef.current || fellBack) return;
    let combined = '';
    for (let i = 0; i < ev.results.length; i += 1) {
      combined += ev.results[i]?.[0]?.transcript ?? '';
    }
    finalText = combined.trim();
    opts.onInterim?.(finalText);
  };

  rec.onerror = (ev) => {
    if (cancelledRef.current || fellBack) return;
    const code = ev.error ?? '';
    if (code === 'not-allowed') {
      handledError = true;
      opts.onError(getPermissionErrorMessage(opts.lang));
      return;
    }
    if (
      canUseRecorder &&
      (code === 'service-not-allowed' || code === 'network' || code === 'language-not-supported' || code === 'audio-capture')
    ) {
      // Seamless automatic fallback to MediaRecorder + Gemini server transcription
      fellBack = true;
      activeFallback = startRecorderCapture(opts, cancelledRef);
      return;
    }
    if (code === 'aborted') {
      handledError = true;
      return;
    }
    handledError = true;
    opts.onError(getGenericVoiceErrorMessage(opts.lang));
  };

  rec.onend = () => {
    if (cancelledRef.current || fellBack || handledError) return;
    if (finalText) {
      opts.onFinal(finalText);
    } else if (canUseRecorder) {
      // If SpeechRecognition ended empty immediately (e.g., blocked silently inside iframe), surface a helpful message
      opts.onError(getGenericVoiceErrorMessage(opts.lang));
    } else {
      opts.onError(getGenericVoiceErrorMessage(opts.lang));
    }
  };

  try {
    rec.start();
  } catch {
    if (canUseRecorder) {
      fellBack = true;
      activeFallback = startRecorderCapture(opts, cancelledRef);
    } else {
      opts.onError(getGenericVoiceErrorMessage(opts.lang));
    }
  }

  return {
    get mode(): 'speech' | 'recorder' {
      return activeFallback ? activeFallback.mode : 'speech';
    },
    stop: () => {
      if (activeFallback) activeFallback.stop();
      else {
        try {
          rec.stop();
        } catch {
          // ignore
        }
      }
    },
    cancel: () => {
      cancelledRef.current = true;
      if (activeFallback) activeFallback.cancel();
      else {
        try {
          rec.abort?.();
          rec.stop();
        } catch {
          // ignore
        }
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Direct Voice Navigation Commands (English & Hindi / Hinglish)
// ---------------------------------------------------------------------------

const NAV_PATTERNS: Array<{ section: DashboardSection; labelEn: string; labelHi: string; patterns: RegExp[] }> = [
  {
    section: 'investments',
    labelEn: 'Savings & Investments',
    labelHi: 'बचत और निवेश',
    patterns: [/\b(saving|savings|investment|investments|invest|sip|fd|mutual fund)\b/i, /(बचत|निवेश|एफडी|म्यूचुअल फंड)/],
  },
  {
    section: 'finance',
    labelEn: 'Finance',
    labelHi: 'फाइनेंस',
    patterns: [/\b(finance|ledger|expense|expenses|revenue|accounting|profit|p&l)\b/i, /(फाइनेंस|हिसाब|खर्च|आय|लेनदेन)/],
  },
  {
    section: 'marketing',
    labelEn: 'Marketing Studio',
    labelHi: 'मार्केटिंग स्टूडियो',
    patterns: [/\b(marketing|campaign|campaigns|ads?|social media)\b/i, /(मार्केटिंग|प्रचार|विज्ञापन|कैंपेन)/],
  },
  {
    section: 'crm',
    labelEn: 'CRM & Customers',
    labelHi: 'CRM और ग्राहक',
    patterns: [/\b(crm|customer|customers|clients?|leads?|pipeline)\b/i, /(ग्राहक|लीड|क्लाइंट)/],
  },
  {
    section: 'tasks',
    labelEn: 'Tasks & Team',
    labelHi: 'कार्य और टीम',
    patterns: [/\b(tasks?|todo|to-do|team)\b/i, /(टास्क|कार्य|काम|टीम)/],
  },
  {
    section: 'support',
    labelEn: 'Support',
    labelHi: 'सपोर्ट',
    patterns: [/\b(support|tickets?|helpdesk)\b/i, /(सपोर्ट|टिकट|मदद)/],
  },
  {
    section: 'analytics',
    labelEn: 'Analytics',
    labelHi: 'एनालिटिक्स',
    patterns: [/\b(analytics|reports?|charts?|metrics?)\b/i, /(एनालिटिक्स|रिपोर्ट|चार्ट)/],
  },
  {
    section: 'settings',
    labelEn: 'Settings',
    labelHi: 'सेटिंग्स',
    patterns: [/\b(settings?|preferences?|profile|billing|plan)\b/i, /(सेटिंग|सेटिंग्स|प्लान)/],
  },
  {
    section: 'assistant',
    labelEn: 'AI Assistant',
    labelHi: 'AI सहायक',
    patterns: [/\b(ai assistant|full assistant|assistant page)\b/i, /(सहायक पेज|असिस्टेंट)/],
  },
  {
    section: 'overview',
    labelEn: 'Overview',
    labelHi: 'ओवरव्यू',
    patterns: [/\b(overview|home|dashboard)\b/i, /(ओवरव्यू|होम|डैशबोर्ड)/],
  },
];

export function matchVoiceNavigationCommand(
  rawText: string,
): { section: DashboardSection; labelEn: string; labelHi: string } | null {
  const text = rawText.trim();
  if (!text) return null;
  const hasNavIntent = /\b(open|go to|show|take me to|navigate to|switch to)\b/i.test(text) || /(खोलो|खोलें|दिखाओ|दिखाएं|जाओ|चलें)/.test(text);
  if (!hasNavIntent) return null;
  for (const item of NAV_PATTERNS) {
    if (item.patterns.some((re) => re.test(text))) {
      return { section: item.section, labelEn: item.labelEn, labelHi: item.labelHi };
    }
  }
  return null;
}
