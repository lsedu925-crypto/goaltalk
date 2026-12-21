import type { VoiceId } from '../types';

/**
 * Voice playback engine.
 * - 'fast': instant in-browser English voice (speechSynthesis). 0 ms network wait.
 * - 'ai':   studio Gemini TTS voices (/api/tts), cached in memory after the first time.
 * When 'fast' is not available (no English voice, or blocked before a user gesture)
 * playback automatically falls back to the AI voice.
 */
export type VoiceEngine = 'fast' | 'ai';

const ENGINE_STORAGE_KEY = 'goaltalk_voice_engine_v1';
const TTS_CACHE_MAX = 60;

// AI (Gemini TTS) memory cache + in-flight de-duplication so the same line is never
// requested twice (e.g. auto-play + manual click, or a quick replay).
const ttsCache = new Map<string, string>();
const inflight = new Map<string, Promise<string>>();

let currentAudio: HTMLAudioElement | null = null;
let currentCancel: (() => void) | null = null;

export function isBrowserVoiceSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  );
}

export function getVoiceEngine(): VoiceEngine {
  if (!isBrowserVoiceSupported()) return 'ai';
  try {
    const saved = window.localStorage.getItem(ENGINE_STORAGE_KEY);
    if (saved === 'fast' || saved === 'ai') return saved;
  } catch {
    // ignore storage errors
  }
  return 'fast';
}

export function setVoiceEngine(engine: VoiceEngine): void {
  try {
    window.localStorage.setItem(ENGINE_STORAGE_KEY, engine);
  } catch {
    // ignore storage errors
  }
}

/** Nudges the browser to load its speech voices early (first call can be async). */
export function warmUpBrowserVoices(): void {
  if (!isBrowserVoiceSupported()) return;
  try {
    const synth = window.speechSynthesis;
    if (synth.getVoices().length === 0) {
      synth.addEventListener('voiceschanged', () => undefined, { once: true });
    }
  } catch {
    // ignore
  }
}

export function stopSpeaking(): void {
  if (currentAudio) {
    currentAudio.pause();
    try {
      currentAudio.currentTime = 0;
    } catch {
      // ignore
    }
    currentAudio = null;
  }
  if (isBrowserVoiceSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
  const cancel = currentCancel;
  currentCancel = null;
  if (cancel) cancel();
}

interface BrowserVoiceProfile {
  gender: 'female' | 'male';
  locale: 'en-US' | 'en-GB';
  pitch: number;
  rate: number;
}

const BROWSER_PROFILES: Record<VoiceId, BrowserVoiceProfile> = {
  Kore: { gender: 'female', locale: 'en-US', pitch: 1.05, rate: 0.92 },
  Puck: { gender: 'male', locale: 'en-US', pitch: 0.85, rate: 1.04 },
  Zephyr: { gender: 'female', locale: 'en-US', pitch: 1.2, rate: 1.0 },
  Fenrir: { gender: 'male', locale: 'en-GB', pitch: 0.72, rate: 0.9 },
};

const FEMALE_HINTS = [
  'samantha', 'karen', 'moira', 'tessa', 'victoria', 'fiona', 'kate', 'serena', 'allison',
  'ava', 'susan', 'zoe', 'jenny', 'aria', 'zira', 'hazel', 'heera', 'female', 'google us english',
];
const MALE_HINTS = [
  'male', 'daniel', 'alex', 'fred', 'aaron', 'arthur', 'gordon', 'oliver', 'david', 'mark',
  'tom', 'george', 'ryan', 'guy', 'christopher', 'eric',
];

function getBrowserVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!isBrowserVoiceSupported()) return Promise.resolve([]);
  const synth = window.speechSynthesis;
  const immediate = synth.getVoices();
  if (immediate.length > 0) return Promise.resolve(immediate);

  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      try {
        synth.removeEventListener('voiceschanged', done);
      } catch {
        // ignore
      }
      resolve(synth.getVoices());
    };
    const timer = window.setTimeout(done, 450);
    try {
      synth.addEventListener('voiceschanged', done);
    } catch {
      // very old Safari: fall back to the timeout
    }
  });
}

function pickEnglishVoice(
  voices: SpeechSynthesisVoice[],
  voiceId: VoiceId
): SpeechSynthesisVoice | null {
  const profile = BROWSER_PROFILES[voiceId] || BROWSER_PROFILES.Kore;
  const english = voices.filter((v) => (v.lang || '').toLowerCase().startsWith('en'));
  if (english.length === 0) return null;

  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -Infinity;
  for (const v of english) {
    const name = (v.name || '').toLowerCase();
    const lang = (v.lang || '').toLowerCase();
    let score = 0;
    if (lang.startsWith(profile.locale.toLowerCase())) score += 12;
    const matchesGender = (profile.gender === 'female' ? FEMALE_HINTS : MALE_HINTS).some((h) =>
      name.includes(h)
    );
    const matchesOpposite = (profile.gender === 'female' ? MALE_HINTS : FEMALE_HINTS).some((h) =>
      name.includes(h)
    );
    if (matchesGender) score += 25;
    else if (matchesOpposite) score -= 25;
    if (name.includes('google')) score += 6;
    if (name.includes('premium') || name.includes('enhanced') || name.includes('siri')) score += 4;
    if (v.localService) score += 1;
    if (v.default) score += 2;
    if (score > bestScore) {
      bestScore = score;
      best = v;
    }
  }
  return best;
}

/** Returns true when the browser voice finished playing, false when it could not be used. */
async function trySpeakWithBrowser(text: string, voiceId: VoiceId, slow: boolean): Promise<boolean> {
  if (!isBrowserVoiceSupported()) return false;
  const synth = window.speechSynthesis;
  // Keep the common path synchronous (voices already loaded) so mobile browsers
  // still treat speechSynthesis.speak() as part of the user's tap gesture.
  let voices = synth.getVoices();
  if (voices.length === 0) voices = await getBrowserVoices();
  const voice = pickEnglishVoice(voices, voiceId);
  if (!voice) return false;

  const profile = BROWSER_PROFILES[voiceId] || BROWSER_PROFILES.Kore;

  return new Promise<boolean>((resolve) => {
    const utterance = new window.SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = voice.lang || profile.locale;
    utterance.pitch = profile.pitch;
    utterance.rate = slow ? Math.max(0.45, profile.rate * 0.72) : profile.rate;

    let settled = false;
    let started = false;

    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(startTimer);
      window.clearTimeout(hardTimer);
      if (currentCancel === cancel) currentCancel = null;
      resolve(ok);
    };
    const cancel = () => finish(true);

    // If speech never starts (e.g. iOS blocks audio before a user gesture), fall back to AI voice.
    const startTimer = window.setTimeout(() => {
      if (!started) {
        try {
          synth.cancel();
        } catch {
          // ignore
        }
        finish(false);
      }
    }, 900);

    const hardTimer = window.setTimeout(
      () => {
        try {
          synth.cancel();
        } catch {
          // ignore
        }
        finish(started);
      },
      Math.max(6000, text.length * 160 + 5000)
    );

    utterance.onstart = () => {
      started = true;
      window.clearTimeout(startTimer);
    };
    utterance.onend = () => finish(true);
    utterance.onerror = (ev) => {
      const reason = (ev as SpeechSynthesisErrorEvent).error;
      if (reason === 'canceled' || reason === 'interrupted') finish(started);
      else finish(false);
    };

    currentCancel = cancel;
    try {
      if (synth.speaking || synth.pending) synth.cancel();
      if (synth.paused) synth.resume();
      synth.speak(utterance);
    } catch {
      finish(false);
    }
  });
}

async function fetchAiAudioDataUrl(text: string, voiceId: VoiceId, slow: boolean): Promise<string> {
  const cacheKey = `${voiceId}:${slow ? 'slow' : 'normal'}:${text}`;
  const cached = ttsCache.get(cacheKey);
  if (cached) return cached;

  const pendingInFlight = inflight.get(cacheKey);
  if (pendingInFlight) return pendingInFlight;

  const promise = (async () => {
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, voiceId, slow }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.audioBase64) {
      throw new Error(data?.error || '음성을 재생하지 못했어요.');
    }
    const dataUrl = `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`;
    ttsCache.set(cacheKey, dataUrl);
    if (ttsCache.size > TTS_CACHE_MAX) {
      const oldestKey = ttsCache.keys().next().value;
      if (oldestKey) ttsCache.delete(oldestKey);
    }
    return dataUrl;
  })().finally(() => {
    inflight.delete(cacheKey);
  });

  inflight.set(cacheKey, promise);
  return promise;
}

function playAudioDataUrl(dataUrl: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const audio = new Audio(dataUrl);
    currentAudio = audio;
    let settled = false;

    const finish = () => {
      if (settled) return;
      settled = true;
      if (currentAudio === audio) currentAudio = null;
      if (currentCancel === cancel) currentCancel = null;
    };
    const cancel = () => {
      try {
        audio.pause();
      } catch {
        // ignore
      }
      finish();
      resolve();
    };

    audio.onended = () => {
      finish();
      resolve();
    };
    audio.onerror = () => {
      finish();
      reject(new Error('오디오 재생 중 오류가 발생했어요.'));
    };

    currentCancel = cancel;
    audio.play().catch((err) => {
      finish();
      reject(err instanceof Error ? err : new Error('음성을 재생하지 못했어요.'));
    });
  });
}

export async function speakWithTeacherVoice(
  text: string,
  voiceId: VoiceId,
  options?: { slow?: boolean; engine?: VoiceEngine }
): Promise<void> {
  const cleanText = text.trim();
  if (!cleanText) return;

  stopSpeaking();

  const slow = Boolean(options?.slow);
  const engine = options?.engine || getVoiceEngine();

  if (engine === 'fast') {
    const spoke = await trySpeakWithBrowser(cleanText, voiceId, slow);
    if (spoke) return;
    // No browser voice or it was blocked → seamlessly use the AI voice instead.
  }

  const dataUrl = await fetchAiAudioDataUrl(cleanText, voiceId, slow);
  await playAudioDataUrl(dataUrl);
}

/** Warms the AI voice cache in the background (no-op for the instant browser voice). */
export function prefetchTeacherVoice(
  text: string,
  voiceId: VoiceId,
  options?: { slow?: boolean; engine?: VoiceEngine }
): void {
  const cleanText = text.trim();
  if (!cleanText) return;
  const engine = options?.engine || getVoiceEngine();
  if (engine === 'fast') {
    warmUpBrowserVoices();
    return;
  }
  void fetchAiAudioDataUrl(cleanText, voiceId, Boolean(options?.slow)).catch(() => {
    // Prefetch is best-effort; ignore failures.
  });
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('녹음 파일을 읽지 못했어요.'));
    reader.readAsDataURL(blob);
  });
}

export async function transcribeAudioBlob(blob: Blob): Promise<string> {
  const audioBase64 = await blobToBase64(blob);
  const res = await fetch('/api/transcribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      audioBase64,
      mimeType: blob.type || 'audio/webm',
    }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error || '음성을 글자로 바꾸지 못했어요.');
  }
  return typeof data?.text === 'string' ? data.text.trim() : '';
}
