/**
 * Thin wrapper around the browser Web Speech API (SpeechRecognition / webkitSpeechRecognition).
 * When available, spoken English is turned into text live in the browser — no upload, no
 * server round trip. When it is not available (or the service fails), callers fall back to
 * MediaRecorder + /api/transcribe.
 */

export interface LiveRecognizerHandlers {
  /** Growing partial text while the student is still speaking. */
  onInterim: (text: string) => void;
  /** Final recognized text (called at most once). */
  onFinal: (text: string) => void;
  /** Error code from the engine: 'no-speech', 'not-allowed', 'network', 'service-not-allowed', 'aborted', … */
  onError: (error: string) => void;
  /** Recognition session finished (after final text, error, or silence). */
  onEnd: () => void;
}

export interface LiveRecognizer {
  start: () => void;
  stop: () => void;
  abort: () => void;
}

interface SpeechAlternativeLike {
  transcript: string;
}

interface SpeechResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechAlternativeLike | undefined;
}

interface SpeechResultEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((ev: SpeechResultEventLike) => void) | null;
  onerror: ((ev: { error?: string; message?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function isLiveRecognitionSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

export function createLiveRecognizer(
  handlers: LiveRecognizerHandlers,
  lang = 'en-US'
): LiveRecognizer | null {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) return null;

  let recognition: SpeechRecognitionLike;
  try {
    recognition = new Ctor();
  } catch {
    return null;
  }

  recognition.lang = lang;
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  let committed = false;
  let finalText = '';

  recognition.onresult = (ev) => {
    let interim = '';
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const result = ev.results[i];
      const text = result?.[0]?.transcript ?? '';
      if (result.isFinal) {
        const piece = text.trim();
        if (piece) finalText = finalText ? `${finalText} ${piece}` : piece;
      } else {
        interim += text;
      }
    }

    if (!committed) {
      const preview = `${finalText}${finalText && interim ? ' ' : ''}${interim}`.trim();
      if (preview) handlers.onInterim(preview);
    }

    if (finalText && !committed) {
      committed = true;
      const text = finalText.trim();
      finalText = '';
      if (text) handlers.onFinal(text);
      try {
        recognition.stop();
      } catch {
        // ignore
      }
    }
  };

  recognition.onerror = (ev) => {
    handlers.onError(ev?.error || 'unknown');
  };

  recognition.onend = () => {
    handlers.onEnd();
  };

  return {
    start() {
      try {
        recognition.start();
      } catch {
        handlers.onError('start-failed');
      }
    },
    stop() {
      try {
        recognition.stop();
      } catch {
        // ignore
      }
    },
    abort() {
      try {
        recognition.abort();
      } catch {
        // ignore
      }
    },
  };
}
