import { useEffect, useState } from 'react';
import { voiceEngine, type VoiceEngineSnapshot } from './voice-engine';

export function useVoiceEngine(): VoiceEngineSnapshot {
  const [snapshot, setSnapshot] = useState<VoiceEngineSnapshot>(() => voiceEngine.getSnapshot());

  useEffect(() => {
    return voiceEngine.subscribe(setSnapshot);
  }, []);

  return snapshot;
}
