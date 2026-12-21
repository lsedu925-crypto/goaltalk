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

/**
 * Overall timeout for one teacher turn. Generous (22s) so a normal Gemini
 * response is never cut off early; the server makes exactly one call per turn.
 */
export const TEACHER_TURN_TIMEOUT_MS = 22000;

/**
 * Single `POST /api/chat` request — exactly ONE Gemini call per turn.
 * - Throws ChatRequestError(408) when the timeout elapses.
 * - Throws ChatRequestError(status) for API errors (429, 500, …).
 * - Rethrows AbortError when the caller aborts.
 */
async function postChatTurn(
  payload: Record<string, unknown>,
  opts: { signal?: AbortSignal; timeoutMs?: number } = {}
): Promise<TeacherReply> {
  const controller = new AbortController();
  let timedOut = false;
  const onExternalAbort = () => controller.abort();
  if (opts.signal) {
    if (opts.signal.aborted) controller.abort();
    else opts.signal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, opts.timeoutMs ?? TEACHER_TURN_TIMEOUT_MS);

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      throw new ChatRequestError(data?.error || '선생님 답변을 불러오지 못했어요.', res.status);
    }
    return normalizeReply(data);
  } catch (err) {
    if (timedOut) {
      throw new ChatRequestError(
        '선생님 응답이 평소보다 늦어지고 있어요. 아래 "다시 시도"를 눌러 주세요.',
        408
      );
    }
    if (isAbortError(err) || err instanceof ChatRequestError) throw err;
    throw new ChatRequestError('선생님 답변을 불러오지 못했어요. 다시 시도해 주세요.', 500);
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onExternalAbort);
  }
}

/** Single-shot turn request (used directly and as the fallback path). */
export async function requestTeacherTurn(
  payload: Record<string, unknown>,
  opts: { signal?: AbortSignal; timeoutMs?: number } = {}
): Promise<TeacherReply> {
  return postChatTurn(payload, opts);
}

/**
 * Sends one teacher turn with a single `POST /api/chat` call and reports the
 * completed English reply through `handlers.onReplyClosed` so the UI can show
 * and speak it right away. (No streaming, no delta callbacks.)
 */
export async function sendTeacherTurn(
  payload: Record<string, unknown>,
  handlers: StreamHandlers = {},
  opts: { signal?: AbortSignal; timeoutMs?: number } = {}
): Promise<TeacherReply> {
  const reply = await postChatTurn(payload, opts);
  if (reply.reply) handlers.onReplyClosed?.(reply.reply);
  return reply;
}

/**
 * Backwards-compatible wrapper used by ConversationStage.
 * Internally a single `POST /api/chat` call via `sendTeacherTurn` — the old
 * `/api/chat/stream` NDJSON path and its 8s first-text timeout are no longer
 * used by the client, so each turn makes exactly one Gemini request.
 */
export async function streamTeacherTurn(
  payload: Record<string, unknown>,
  handlers: StreamHandlers = {},
  opts: { signal?: AbortSignal; firstTextTimeoutMs?: number } = {}
): Promise<TeacherReply | null> {
  return sendTeacherTurn(payload, handlers, {
    signal: opts.signal,
    timeoutMs: opts.firstTextTimeoutMs ?? TEACHER_TURN_TIMEOUT_MS,
  });
}
