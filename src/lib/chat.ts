import type { SuggestionOption } from '../types';

export interface TeacherReply {
  reply: string;
  koreanMeaning: string;
  tip: string;
  readyToFinish: boolean;
  suggestions: SuggestionOption[];
}

export class ChatRequestError extends Error {
  status: number;

  constructor(message: string, status = 500) {
    super(message);
    this.name = 'ChatRequestError';
    this.status = status;
  }
}

export interface StreamHandlers {
  /** Called with growing partial text while the English `reply` is still streaming in. */
  onReplyDelta?: (partialText: string) => void;
  /** Called once, as soon as the English `reply` is complete (before the rest of the JSON arrives). */
  onReplyClosed?: (reply: string) => void;
}

function isAbortError(err: unknown): boolean {
  return Boolean(err) && (err as { name?: string }).name === 'AbortError';
}

function normalizeReply(data: unknown): TeacherReply {
  const obj = (data || {}) as Record<string, unknown>;
  const rawSuggestions = Array.isArray(obj.suggestions) ? (obj.suggestions as unknown[]) : [];
  return {
    reply: typeof obj.reply === 'string' ? obj.reply.trim() : '',
    koreanMeaning: typeof obj.koreanMeaning === 'string' ? obj.koreanMeaning.trim() : '',
    tip: typeof obj.tip === 'string' ? obj.tip.trim() : '',
    readyToFinish: Boolean(obj.readyToFinish),
    suggestions: rawSuggestions
      .map((item) => {
        const s = (item || {}) as Record<string, unknown>;
        return {
          en: typeof s.en === 'string' ? s.en.trim() : '',
          ko: typeof s.ko === 'string' ? s.ko.trim() : '',
        };
      })
      .filter((s) => s.en.length > 0)
      .slice(0, 3),
  };
}

/**
 * Reads a (possibly still incomplete) JSON string value for `key` out of streamed JSON text.
 * Returns null if the key has not started yet, `{ closed: false }` while it is still growing,
 * and `{ closed: true }` once the closing quote has arrived.
 */
export function extractPartialStringField(
  raw: string,
  key: string
): { value: string; closed: boolean } | null {
  const match = new RegExp(`"${key}"\\s*:\\s*"`).exec(raw);
  if (!match) return null;

  let i = match.index + match[0].length;
  let out = '';
  while (i < raw.length) {
    const ch = raw[i];
    if (ch === '\\') {
      const next = raw[i + 1];
      if (next === undefined) break; // escape sequence still arriving
      if (next === 'n') { out += '\n'; i += 2; continue; }
      if (next === 't') { out += '\t'; i += 2; continue; }
      if (next === 'r') { out += '\r'; i += 2; continue; }
      if (next === 'b') { out += '\b'; i += 2; continue; }
      if (next === 'f') { out += '\f'; i += 2; continue; }
      if (next === 'u') {
        const hex = raw.slice(i + 2, i + 6);
        if (hex.length < 4) break; // \uXXXX still arriving
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) { i += 2; continue; }
        out += String.fromCharCode(parseInt(hex, 16));
        i += 6;
        continue;
      }
      out += next;
      i += 2;
      continue;
    }
    if (ch === '"') return { value: out, closed: true };
    out += ch;
    i++;
  }
  return { value: out, closed: false };
}

/** Non-streaming turn request (used as a fallback and for simple cases). */
export async function requestTeacherTurn(
  payload: Record<string, unknown>,
  opts: { signal?: AbortSignal } = {}
): Promise<TeacherReply> {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: opts.signal,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ChatRequestError(data?.error || '선생님 답변을 불러오지 못했어요.', res.status);
  }
  return normalizeReply(data);
}

/**
 * Streaming turn request over NDJSON (`/api/chat/stream`).
 * - Resolves with the final reply once the `done` event arrives.
 * - Resolves with a recovered partial reply if the stream closed after the English line was complete.
 * - Resolves with null when the endpoint is missing or the connection failed before any data,
 *   so the caller can fall back to `requestTeacherTurn`.
 * - Throws ChatRequestError for API errors (rate limit, server error, …).
 */
export const FIRST_TEXT_TIMEOUT_MS = 8000;

export async function streamTeacherTurn(
  payload: Record<string, unknown>,
  handlers: StreamHandlers = {},
  opts: { signal?: AbortSignal; firstTextTimeoutMs?: number } = {}
): Promise<TeacherReply | null> {
  // Never leave the student staring at "preparing..." forever: if no usable
  // reply text has arrived within the timeout, abort and report a retryable error.
  const firstTextTimeoutMs = opts.firstTextTimeoutMs ?? FIRST_TEXT_TIMEOUT_MS;
  const controller = new AbortController();
  let timedOut = false;
  let sawText = false;
  const onExternalAbort = () => controller.abort();
  if (opts.signal) {
    if (opts.signal.aborted) controller.abort();
    else opts.signal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const firstTextTimer = setTimeout(() => {
    if (sawText) return;
    timedOut = true;
    controller.abort();
  }, firstTextTimeoutMs);
  const cleanup = () => {
    clearTimeout(firstTextTimer);
    opts.signal?.removeEventListener('abort', onExternalAbort);
  };
  const timeoutError = () =>
    new ChatRequestError(
      '선생님 응답이 평소보다 늦어지고 있어요. 아래 "다시 시도"를 눌러 주세요.',
      408
    );
  const markTextSeen = () => {
    if (sawText) return;
    sawText = true;
    clearTimeout(firstTextTimer);
  };

  let res: Response;
  try {
    res = await fetch('/api/chat/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (err) {
    cleanup();
    if (timedOut) throw timeoutError();
    if (isAbortError(err)) throw err;
    return null;
  }

  if (res.status === 404 || res.status === 405) {
    cleanup();
    return null;
  }
  if (!res.ok) {
    cleanup();
    const data = await res.json().catch(() => null);
    throw new ChatRequestError(data?.error || '선생님 답변을 불러오지 못했어요.', res.status);
  }
  if (!res.body) {
    cleanup();
    return null;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let raw = '';
  let replyClosed = false;
  let finalReply: TeacherReply | null = null;
  let streamError: ChatRequestError | null = null;

  const handleLine = (line: string) => {
    if (!line) return;
    let evt: Record<string, unknown>;
    try {
      evt = JSON.parse(line) as Record<string, unknown>;
    } catch {
      return;
    }
    if (!evt || typeof evt !== 'object') return;

    if (evt.type === 'delta' && typeof evt.text === 'string') {
      raw += evt.text;
      const partial = extractPartialStringField(raw, 'reply');
      if (!partial) return;
      if (partial.closed) {
        if (!replyClosed && partial.value.trim()) {
          markTextSeen();
          replyClosed = true;
          handlers.onReplyClosed?.(partial.value.trim());
        }
      } else if (!replyClosed && partial.value) {
        markTextSeen();
        handlers.onReplyDelta?.(partial.value);
      }
    } else if (evt.type === 'done') {
      const done = normalizeReply(evt);
      if (done.reply) markTextSeen();
      finalReply = done;
    } else if (evt.type === 'error') {
      streamError = new ChatRequestError(
        typeof evt.error === 'string' ? evt.error : '선생님 답변을 불러오지 못했어요.',
        Number(evt.status) || 500
      );
    }
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl = buffer.indexOf('\n');
      while (nl >= 0) {
        handleLine(buffer.slice(0, nl).trim());
        buffer = buffer.slice(nl + 1);
        nl = buffer.indexOf('\n');
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) handleLine(buffer.trim());
  } catch (err) {
    if (isAbortError(err)) {
      cleanup();
      if (timedOut && !sawText) throw timeoutError();
      throw err;
    }
    // Connection cut mid-stream: fall through and salvage what arrived.
  } finally {
    cleanup();
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }

  if (finalReply && (finalReply as TeacherReply).reply) return finalReply;

  const partialReply = extractPartialStringField(raw, 'reply');
  if (partialReply && partialReply.value.trim()) {
    const recovered: TeacherReply = {
      reply: partialReply.value.trim(),
      koreanMeaning: extractPartialStringField(raw, 'koreanMeaning')?.value.trim() || '',
      tip: extractPartialStringField(raw, 'tip')?.value.trim() || '',
      readyToFinish: false,
      suggestions: [],
    };
    if (!replyClosed) handlers.onReplyClosed?.(recovered.reply);
    return recovered;
  }

  if (streamError) throw streamError;
  return null;
}
