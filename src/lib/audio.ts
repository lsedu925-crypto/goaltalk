import type { VoiceId } from '../types';

const ttsCache = new Map<string, string>();
let currentAudio: HTMLAudioElement | null = null;

export function stopSpeaking(): void {
  if (currentAudio) {
    currentAudio.pause();
    currentAudio.currentTime = 0;
    currentAudio = null;
  }
}

export async function speakWithTeacherVoice(
  text: string,
  voiceId: VoiceId,
  options?: { slow?: boolean }
): Promise<void> {
  const cleanText = text.trim();
  if (!cleanText) return;

  stopSpeaking();

  const slow = Boolean(options?.slow);
  const cacheKey = `${voiceId}:${slow ? 'slow' : 'normal'}:${cleanText}`;
  let dataUrl = ttsCache.get(cacheKey);

  if (!dataUrl) {
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: cleanText, voiceId, slow }),
    });
    const data = await res.json();
    if (!res.ok || !data?.audioBase64) {
      throw new Error(data?.error || '음성을 재생하지 못했어요.');
    }
    dataUrl = `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`;
    if (ttsCache.size > 60) {
      const oldestKey = ttsCache.keys().next().value;
      if (oldestKey) ttsCache.delete(oldestKey);
    }
    ttsCache.set(cacheKey, dataUrl);
  }

  return new Promise<void>((resolve, reject) => {
    const audio = new Audio(dataUrl);
    currentAudio = audio;
    audio.onended = () => {
      if (currentAudio === audio) currentAudio = null;
      resolve();
    };
    audio.onerror = () => {
      if (currentAudio === audio) currentAudio = null;
      reject(new Error('오디오 재생 중 오류가 발생했어요.'));
    };
    audio.play().catch((err) => {
      if (currentAudio === audio) currentAudio = null;
      reject(err);
    });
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
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || '음성을 글자로 바꾸지 못했어요.');
  }
  return typeof data.text === 'string' ? data.text.trim() : '';
}
