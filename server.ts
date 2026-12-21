import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI, type GenerateContentConfig } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

// The SDK retries 429/5xx responses by default (5 attempts with exponential
// backoff, ~30s before a 429 even surfaces). Keep a single attempt so a busy
// quota fails fast and the client can offer its retry button right away.
const GEMINI_HTTP_OPTIONS = {
  headers: { 'User-Agent': 'aistudio-build' },
  retryOptions: { attempts: 1 },
};

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: GEMINI_HTTP_OPTIONS,
});

// Audio transcription and TTS require v1beta (SDK 3.0+ defaults to v1).
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: GEMINI_HTTP_OPTIONS,
});

const ALLOWED_VOICES = new Set(['Kore', 'Puck', 'Zephyr', 'Fenrir']);

const VOICE_PROFILES: Record<string, { name: string; role: string; style: string }> = {
  Kore: {
    name: 'Ms. Clara',
    role: 'Warm elementary English teacher',
    style: 'Warm, gentle, clear, encouraging elementary school English teacher speaking at a friendly pace',
  },
  Puck: {
    name: 'Coach Liam',
    role: 'Energetic youth soccer coach',
    style: 'Upbeat, energetic, supportive youth soccer coach speaking clearly with bright enthusiasm',
  },
  Zephyr: {
    name: 'Ms. Maya',
    role: 'Friendly mentor and teammate buddy',
    style: 'Friendly, cheerful, approachable young English mentor speaking clearly and naturally',
  },
  Fenrir: {
    name: 'Coach Marcus',
    role: 'Steady European academy head coach',
    style: 'Calm, encouraging, confident European youth football academy coach speaking clearly and warmly',
  },
};

const LEVEL_GUIDES: Record<number, string> = {
  1: 'Elementary grades 2-3 textbook level (very short, simple sentences of 4-7 words, basic words like hello, like, want, pass, here, good, yes, no, water, sorry).',
  2: 'Elementary grades 3-4 level (simple everyday sentences of 6-10 words, polite requests with can I / please, simple questions and feelings).',
  3: 'Elementary grades 4-5 level (practical multi-word expressions, simple past/future, giving short reasons with because, soccer tactics words like press, cover, switch, mark).',
  4: 'Elementary grade 6+ real-world abroad level (natural friendly dialogue, two short sentences connected smoothly, expressing opinions, goals, game reflection, polite problem-solving).',
};

const MAX_HISTORY_TURNS = 14;
// Chat and evaluation run on the official fast model through models.generateContent.
const FAST_MODEL = 'gemini-2.5-flash';
// Legacy safety net, tried at most once and only when the fast model itself is
// rejected (never on 429, so a busy quota never doubles up requests).
const LEGACY_FALLBACK_MODEL = 'gemini-helium';
// Output is reply(1-2 sentences) + Korean meaning + short tip + 3 suggestions.
// Keep the cap light (450 tokens) so generation itself stays fast.
const CHAT_MAX_OUTPUT_TOKENS = 450;
const EVAL_MAX_OUTPUT_TOKENS = 2048;
const CHAT_REQUEST_TIMEOUT_MS = 20000;
const CHAT_STREAM_TIMEOUT_MS = 25000;
const EVAL_REQUEST_TIMEOUT_MS = 30000;

// "reply" is intentionally the FIRST property so streamed JSON text contains the
// English line before anything else — the client can show and speak it right away.
const CHAT_SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string' },
    koreanMeaning: { type: 'string' },
    tip: { type: 'string' },
    readyToFinish: { type: 'boolean' },
    suggestions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          en: { type: 'string' },
          ko: { type: 'string' },
        },
        required: ['en', 'ko'],
      },
    },
  },
  required: ['reply', 'koreanMeaning', 'tip', 'readyToFinish', 'suggestions'],
};

const EVAL_SCHEMA = {
  type: 'object',
  properties: {
    passed: { type: 'boolean' },
    score: { type: 'integer' },
    stars: { type: 'integer' },
    praiseEffort: { type: 'string' },
    praiseGrowth: { type: 'string' },
    weakSummary: { type: 'string' },
    weakFixes: {
      type: 'array',
      items: { type: 'string' },
    },
    practicePhrases: {
      type: 'array',
      items: { type: 'string' },
    },
    teacherClosing: { type: 'string' },
  },
  required: [
    'passed',
    'score',
    'stars',
    'praiseEffort',
    'praiseGrowth',
    'weakSummary',
    'weakFixes',
    'practicePhrases',
    'teacherClosing',
  ],
};

type ChatMode = 'roleplay' | 'test' | 'free';

interface IncomingTurn {
  role: 'teacher' | 'student';
  text: string;
}

interface ChatRequest {
  mode: ChatMode;
  track: 'daily' | 'soccer';
  level: number;
  voiceId: string;
  scenarioTitle: string;
  scenarioRole: string;
  scenarioGoal: string;
  topic: string;
  nickname: string;
  keyPhrases: string[];
  history: IncomingTurn[];
  userMessage: string;
  isStart: boolean;
}

interface ChatSuggestion {
  en: string;
  ko: string;
}

interface ChatReply {
  reply: string;
  koreanMeaning: string;
  tip: string;
  readyToFinish: boolean;
  suggestions: ChatSuggestion[];
}

function safeJsonParse<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1)) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

/**
 * Best-effort recovery of a string value at `key` from JSON text that may be
 * cut off mid-string. Used when the structured output did not parse cleanly.
 */
function extractJsonStringField(raw: string, key: string): { value: string; closed: boolean } | null {
  const match = new RegExp(`"${key}"\\s*:\\s*"`).exec(raw);
  if (!match) return null;
  let i = match.index + match[0].length;
  let out = '';
  while (i < raw.length) {
    const ch = raw[i];
    if (ch === '\\') {
      const next = raw[i + 1];
      if (next === undefined) break;
      if (next === 'n') { out += '\n'; i += 2; continue; }
      if (next === 't') { out += '\t'; i += 2; continue; }
      if (next === 'r') { out += '\r'; i += 2; continue; }
      if (next === 'b') { out += '\b'; i += 2; continue; }
      if (next === 'f') { out += '\f'; i += 2; continue; }
      if (next === 'u') {
        const hex = raw.slice(i + 2, i + 6);
        if (hex.length < 4) break;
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

function extractTextFromSteps(steps: unknown): string {
  if (!Array.isArray(steps)) return '';
  let out = '';
  for (const step of steps) {
    const s = step as { type?: string; content?: Array<{ type?: string; text?: string }> } | null;
    if (s?.type === 'model_output' && Array.isArray(s.content)) {
      for (const part of s.content) {
        if (part?.type === 'text' && typeof part.text === 'string') out += part.text;
      }
    }
  }
  return out;
}

function getHttpStatus(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const status = (err as { status?: unknown }).status;
  return typeof status === 'number' ? status : undefined;
}

function errorMessageText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function getApiErrorStatus(err: unknown): { status: number; message: string } {
  const msg = errorMessageText(err);
  const httpStatus = getHttpStatus(err);
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || httpStatus === 401 || httpStatus === 403) {
    return { status: 403, message: 'AI 연결 설정을 확인해 주세요. (Settings > Secrets)' };
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429') || httpStatus === 429) {
    return { status: 429, message: '요청이 잠시 많아요. 몇 초 뒤에 다시 시도해 주세요.' };
  }
  const name = err instanceof Error ? err.name : '';
  if (name === 'TimeoutError' || name === 'AbortError' || /timed? ?out|timeout/i.test(msg)) {
    return { status: 504, message: '응답이 평소보다 늦어지고 있어요. 다시 시도해 주세요.' };
  }
  return { status: 500, message: '응답을 불러오는 중 문제가 생겼어요. 다시 시도해 주세요.' };
}

function clampText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, maxLen);
}

function sanitizeHistory(raw: unknown): IncomingTurn[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(-MAX_HISTORY_TURNS)
    .filter((item): item is IncomingTurn => {
      return (
        Boolean(item) &&
        typeof item === 'object' &&
        (item.role === 'teacher' || item.role === 'student') &&
        typeof item.text === 'string' &&
        item.text.trim().length > 0
      );
    })
    .map((item) => ({
      role: item.role,
      text: item.text.trim().slice(0, 500),
    }));
}

function parseChatRequest(body: Record<string, unknown> | undefined): ChatRequest {
  const rawMode = body?.mode;
  const mode: ChatMode = rawMode === 'test' ? 'test' : rawMode === 'free' ? 'free' : 'roleplay';
  return {
    mode,
    track: body?.track === 'soccer' ? 'soccer' : 'daily',
    level: Math.min(4, Math.max(1, Number(body?.level) || 1)),
    voiceId: typeof body?.voiceId === 'string' && ALLOWED_VOICES.has(body.voiceId) ? body.voiceId : 'Kore',
    scenarioTitle: clampText(body?.scenarioTitle, 100) || (mode === 'free' ? 'Free Talk' : 'English Practice'),
    scenarioRole: clampText(body?.scenarioRole, 200) || 'friendly English conversation partner',
    scenarioGoal: clampText(body?.scenarioGoal, 200) || 'practice natural conversation',
    topic: clampText(body?.topic, 160),
    nickname: clampText(body?.nickname, 30) || 'Donghyun',
    keyPhrases: Array.isArray(body?.keyPhrases)
      ? (body.keyPhrases as unknown[]).slice(0, 8).map((p) => clampText(p, 120)).filter(Boolean)
      : [],
    history: sanitizeHistory(body?.history),
    userMessage: clampText(body?.userMessage, 400),
    isStart: Boolean(body?.isStart),
  };
}

function buildChatPrompt(req: ChatRequest): { systemInstruction: string; promptText: string } {
  const voiceInfo = VOICE_PROFILES[req.voiceId] || VOICE_PROFILES.Kore;
  const levelGuide = LEVEL_GUIDES[req.level] || LEVEL_GUIDES[1];
  const lines: string[] = [];

  lines.push(
    `You are ${voiceInfo.name}, a ${voiceInfo.role} talking with a 6th-grade Korean youth soccer player (nickname: "${req.nickname}") who dreams of living and playing soccer abroad.`
  );
  lines.push(`Difficulty Level ${req.level}/4: ${levelGuide}`);

  if (req.mode === 'free') {
    lines.push(
      `Mode: FREE TALK (자유 프리토킹) — there is no script. Topic: "${req.scenarioTitle}"${req.topic ? ` (${req.topic})` : ''}. Your role: ${req.scenarioRole}.`
    );
    lines.push(
      `Let ${req.nickname} lead. Talk naturally about anything they bring up — school, soccer, favorite players, travel, food, feelings, dreams. Share a short thought of your own, then ask one easy, fun follow-up question.`
    );
  } else if (req.mode === 'test') {
    lines.push(
      `Mode: Friendly Level-Up Speaking Test — "${req.scenarioTitle}". Your role: ${req.scenarioRole}. Goal: ${req.scenarioGoal}.`
    );
    lines.push(
      `Ask one clear, friendly question at a time to check whether ${req.nickname} can use the key expressions naturally. Never give a grade or score in the chat.`
    );
  } else {
    lines.push(
      `Track: ${req.track === 'soccer' ? 'Real Soccer English (coach, teammates, locker room, tactics, matches)' : 'Real Daily Life English (greetings, school, cafe, travel, friends)'}.`
    );
    lines.push(
      `Mode: Interactive Roleplay — "${req.scenarioTitle}". Your role: ${req.scenarioRole}. Goal: ${req.scenarioGoal}.`
    );
    lines.push(
      `Keep the scene alive, but stay flexible: if ${req.nickname} says something unexpected, off-script, or personal, welcome it and connect it back to the scene with a fun follow-up question.`
    );
  }

  if (req.keyPhrases.length > 0) {
    lines.push(
      `Handy expressions for this stage (use only when natural, never force them): ${req.keyPhrases.join(' | ')}`
    );
  }

  lines.push(
    `Rules:`,
    `- Return valid JSON. Put "reply" FIRST.`,
    `- "reply": warm, natural English at Level ${req.level}. 1-2 short sentences, usually ending with one easy question so ${req.nickname} can talk next. Stay in character; never mention AI, prompts, or rules.`,
    `- Follow ${req.nickname}'s lead. If they mix in Korean or ask in Korean, understand the meaning, answer it naturally, and gently model the English in "reply".`,
    `- If their grammar is imperfect or they only say a word, respond to the meaning first and keep the chat going. Never scold or lecture.`,
    `- "koreanMeaning": natural Korean translation of "reply".`,
    `- "tip": ONE short, warm Korean sentence — a little praise plus at most one easy expression or grammar hint.`,
    `- "suggestions": exactly 3 short English sentences ${req.nickname} could say next, each with Korean meaning in "ko".`,
    `- "readyToFinish": true only in test mode after ${req.nickname} has replied at least 3 times; otherwise false.`
  );

  const transcriptText = req.history
    .map((turn) => `${turn.role === 'teacher' ? voiceInfo.name : req.nickname}: ${turn.text}`)
    .join('\n');

  let promptText: string;
  if (req.isStart) {
    if (req.mode === 'free') {
      promptText = `Start a relaxed free-talk chat in character. Greet ${req.nickname} warmly and open the topic "${req.scenarioTitle}" with one easy, fun question.`;
    } else if (req.mode === 'test') {
      promptText = `Start the level-up conversation test warmly in character. Greet ${req.nickname} and invite them to reply.`;
    } else {
      promptText = `Start the roleplay scene warmly in character. Greet ${req.nickname} and invite them to reply.`;
    }
  } else {
    promptText = `Conversation so far:\n${transcriptText}\n\n${req.nickname} just said: "${req.userMessage}"\nRespond naturally in character and help ${req.nickname} keep talking.`;
  }

  return { systemInstruction: lines.join('\n'), promptText };
}

function fallbackChatReply(nickname: string): ChatReply {
  return {
    reply: `Hi ${nickname}! Let's practice together. Are you ready?`,
    koreanMeaning: `안녕 ${nickname}! 같이 연습해 보자. 준비됐니?`,
    tip: '먼저 편하게 영어로 한 문장 말해 보세요!',
    readyToFinish: false,
    suggestions: [
      { en: "Yes, I'm ready!", ko: '네, 준비됐어요!' },
      { en: 'Nice to meet you.', ko: '만나서 반가워요.' },
      { en: "Let's start!", ko: '시작해요!' },
    ],
  };
}

function parseChatReply(raw: string | undefined, nickname: string): ChatReply | null {
  const text = (raw || '').trim();
  if (!text) return null;

  const parsed = safeJsonParse<Record<string, unknown> | null>(text, null);
  let reply = '';
  let koreanMeaning = '';
  let tip = '';
  let readyToFinish = false;
  let suggestions: ChatSuggestion[] = [];

  if (parsed && typeof parsed === 'object') {
    reply = clampText(parsed.reply, 600);
    koreanMeaning = clampText(parsed.koreanMeaning, 600);
    tip = clampText(parsed.tip, 400);
    readyToFinish = Boolean(parsed.readyToFinish);
    if (Array.isArray(parsed.suggestions)) {
      suggestions = (parsed.suggestions as unknown[])
        .map((item) => {
          const obj = (item || {}) as Record<string, unknown>;
          return { en: clampText(obj.en, 160), ko: clampText(obj.ko, 160) };
        })
        .filter((item) => item.en.length > 0)
        .slice(0, 3);
    }
  }

  if (!reply) {
    const partial = extractJsonStringField(text, 'reply');
    if (partial && partial.value.trim()) reply = clampText(partial.value, 600);
  }
  if (!koreanMeaning) {
    const partial = extractJsonStringField(text, 'koreanMeaning');
    if (partial) koreanMeaning = clampText(partial.value, 600);
  }
  if (!tip) {
    const partial = extractJsonStringField(text, 'tip');
    if (partial) tip = clampText(partial.value, 400);
  }

  if (!reply) return null;
  if (suggestions.length === 0) {
    suggestions = fallbackChatReply(nickname).suggestions;
  }
  return { reply, koreanMeaning, tip, readyToFinish, suggestions };
}

// ---- Fast path: official gemini-2.5-flash through models.generateContent ----

function buildFastGenConfig(args: {
  systemInstruction: string;
  schema: unknown;
  maxOutputTokens: number;
  timeoutMs: number;
  abortSignal?: AbortSignal;
}): GenerateContentConfig {
  return {
    systemInstruction: args.systemInstruction,
    responseMimeType: 'application/json',
    responseSchema: args.schema,
    maxOutputTokens: args.maxOutputTokens,
    // No thinking budget for short JSON replies/reports: much lower latency.
    thinkingConfig: { thinkingBudget: 0 },
    // Exactly one HTTP request per turn (no hidden continuation hops).
    automaticContinuation: false,
    // One attempt only: a 429 fails fast instead of retrying with backoff.
    httpOptions: {
      timeout: args.timeoutMs,
      retryOptions: { attempts: 1 },
    },
    abortSignal: args.abortSignal,
  };
}

async function generateFastText(args: {
  systemInstruction: string;
  promptText: string;
  schema: unknown;
  maxOutputTokens: number;
  timeoutMs: number;
  abortSignal?: AbortSignal;
}): Promise<string> {
  const response = await ai.models.generateContent({
    model: FAST_MODEL,
    contents: args.promptText,
    config: buildFastGenConfig(args),
  });
  return response.text ?? '';
}

async function generateFastTextStream(args: {
  systemInstruction: string;
  promptText: string;
  schema: unknown;
  maxOutputTokens: number;
  timeoutMs: number;
  abortSignal?: AbortSignal;
}) {
  return ai.models.generateContentStream({
    model: FAST_MODEL,
    contents: args.promptText,
    config: buildFastGenConfig(args),
  });
}

// ---- Legacy safety net: gemini-helium via interactions.create ----
// Tried at most once, and only when gemini-2.5-flash is rejected/unavailable
// (never on 429, auth failure, timeout, or network error).

function shouldFallbackToLegacyModel(err: unknown): boolean {
  const msg = errorMessageText(err);
  const status = getHttpStatus(err);
  if (
    msg.includes('API_KEY_INVALID') ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('429')
  ) {
    return false;
  }
  if (status === 400 || status === 404) return true;
  if (status !== undefined && status >= 500 && status < 600) return true;
  return false;
}

function isThinkingLevelError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const mentionsThinking = /thinking_level|thinking level|minimal/i.test(msg);
  const looksInvalid = /INVALID_ARGUMENT|invalid|unsupported|not supported|400|unknown name|enum/i.test(msg);
  return mentionsThinking && looksInvalid;
}

const THINKING_LEVELS = ['minimal', 'low'] as const;
type ThinkingLevelName = (typeof THINKING_LEVELS)[number];

// Remember which thinking level this model accepted so every single turn does
// not pay a failed-request round trip (minimal → rejected → low → retry).
let preferredThinkingLevel: ThinkingLevelName | null = null;

function thinkingLevelQueue(): ThinkingLevelName[] {
  const queue: ThinkingLevelName[] = preferredThinkingLevel
    ? [preferredThinkingLevel, ...THINKING_LEVELS]
    : [...THINKING_LEVELS];
  return queue.filter((level, idx) => queue.indexOf(level) === idx);
}

async function createLegacyChatInteraction(args: {
  systemInstruction: string;
  promptText: string;
  maxOutputTokens?: number;
}) {
  let lastErr: unknown;
  for (const thinkingLevel of thinkingLevelQueue()) {
    try {
      const interaction = await ai.interactions.create(
        {
          model: LEGACY_FALLBACK_MODEL,
          system_instruction: args.systemInstruction,
          input: args.promptText,
          store: false,
          generation_config: {
            thinking_level: thinkingLevel,
            max_output_tokens: args.maxOutputTokens ?? CHAT_MAX_OUTPUT_TOKENS,
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: CHAT_SCHEMA,
          },
        },
        { timeout_ms: CHAT_REQUEST_TIMEOUT_MS, retries: { strategy: 'none' } }
      );
      preferredThinkingLevel = thinkingLevel;
      return interaction;
    } catch (err) {
      lastErr = err;
      if (!isThinkingLevelError(err)) throw err;
      if (preferredThinkingLevel === thinkingLevel) preferredThinkingLevel = null;
    }
  }
  throw lastErr;
}

async function createLegacyChatInteractionStream(args: { systemInstruction: string; promptText: string }) {
  let lastErr: unknown;
  for (const thinkingLevel of thinkingLevelQueue()) {
    try {
      const stream = await ai.interactions.create(
        {
          model: LEGACY_FALLBACK_MODEL,
          system_instruction: args.systemInstruction,
          input: args.promptText,
          store: false,
          stream: true,
          generation_config: {
            thinking_level: thinkingLevel,
            max_output_tokens: CHAT_MAX_OUTPUT_TOKENS,
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: CHAT_SCHEMA,
          },
        },
        { timeout_ms: CHAT_STREAM_TIMEOUT_MS, retries: { strategy: 'none' } }
      );
      preferredThinkingLevel = thinkingLevel;
      return stream;
    } catch (err) {
      lastErr = err;
      if (!isThinkingLevelError(err)) throw err;
      if (preferredThinkingLevel === thinkingLevel) preferredThinkingLevel = null;
    }
  }
  throw lastErr;
}

async function runLegacyChatStreaming(
  args: { systemInstruction: string; promptText: string },
  onDelta?: (text: string) => void
): Promise<string> {
  let raw = '';
  try {
    const stream = await createLegacyChatInteractionStream(args);
    for await (const event of stream) {
      if (event.event_type === 'step.delta') {
        const delta = event.delta;
        if (delta && delta.type === 'text' && typeof delta.text === 'string' && delta.text) {
          raw += delta.text;
          onDelta?.(delta.text);
        }
      } else if (event.event_type === 'interaction.completed') {
        if (!raw) {
          const full = extractTextFromSteps(event.interaction?.steps);
          if (full) {
            raw = full;
            onDelta?.(full);
          }
        }
      } else if (event.event_type === 'error') {
        throw new Error(event.error?.message || 'Interaction stream error');
      }
    }
  } catch (err) {
    if (!raw) throw err;
    console.warn('Legacy chat stream ended early; kept recovered reply.', err);
  }
  return raw;
}

async function runChatUnary(req: ChatRequest): Promise<ChatReply> {
  const { systemInstruction, promptText } = buildChatPrompt(req);
  let raw: string;
  try {
    raw = await generateFastText({
      systemInstruction,
      promptText,
      schema: CHAT_SCHEMA,
      maxOutputTokens: CHAT_MAX_OUTPUT_TOKENS,
      timeoutMs: CHAT_REQUEST_TIMEOUT_MS,
    });
  } catch (err) {
    if (!shouldFallbackToLegacyModel(err)) throw err;
    console.warn('gemini-2.5-flash failed; trying legacy gemini-helium once.', err);
    const interaction = await createLegacyChatInteraction({
      systemInstruction,
      promptText,
      maxOutputTokens: CHAT_MAX_OUTPUT_TOKENS,
    });
    raw = interaction.output_text ?? '';
  }
  return parseChatReply(raw, req.nickname) || fallbackChatReply(req.nickname);
}

async function runChatStreaming(
  req: ChatRequest,
  onDelta?: (text: string) => void,
  abortSignal?: AbortSignal
): Promise<ChatReply> {
  // Exactly ONE Gemini call per turn. No parallel unary fallback: a slow first
  // byte must never double the request count and trigger a 429.
  const { systemInstruction, promptText } = buildChatPrompt(req);
  let raw = '';
  let useLegacy = false;
  try {
    const stream = await generateFastTextStream({
      systemInstruction,
      promptText,
      schema: CHAT_SCHEMA,
      maxOutputTokens: CHAT_MAX_OUTPUT_TOKENS,
      timeoutMs: CHAT_STREAM_TIMEOUT_MS,
      abortSignal,
    });
    for await (const chunk of stream) {
      const text = chunk.text;
      if (text) {
        raw += text;
        onDelta?.(text);
      }
    }
  } catch (err) {
    if (!raw && shouldFallbackToLegacyModel(err)) {
      console.warn('gemini-2.5-flash stream failed; trying legacy gemini-helium once.', err);
      useLegacy = true;
    } else if (!raw) {
      throw err;
    } else {
      console.warn('Chat stream ended early; kept recovered reply.', err);
    }
  }
  if (useLegacy) {
    raw = await runLegacyChatStreaming({ systemInstruction, promptText }, onDelta);
  }
  const reply = parseChatReply(raw, req.nickname);
  if (!reply) throw new Error('Chat stream returned no usable reply.');
  return reply;
}

// In-memory TTS cache so repeated lines (replays, refreshes, prefetches) are instant.
const TTS_CACHE_MAX = 80;
const ttsCache = new Map<string, { audioBase64: string; mimeType: string }>();

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // 1) AI Teacher / Coach Roleplay, Free Talk & Level-Up Test Turn (single JSON response)
  app.post('/api/chat', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const chatReq = parseChatRequest(req.body);
    try {
      const reply = await runChatUnary(chatReq);
      res.json(reply);
    } catch (err) {
      const mapped = getApiErrorStatus(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 1b) Streaming chat (NDJSON). The model streams JSON text with "reply" first, so the
  // client can display and speak the English line as soon as that field closes, while
  // the Korean meaning, tip, and suggestions finish arriving.
  app.post('/api/chat/stream', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const chatReq = parseChatRequest(req.body);
    res.status(200);
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    try {
      res.socket?.setNoDelay(true);
    } catch {
      // ignore
    }

    let finished = false;
    let clientClosed = false;
    const clientAbort = new AbortController();
    res.on('close', () => {
      clientClosed = true;
      // Stop the upstream Gemini stream when the client disconnects.
      clientAbort.abort();
    });

    const send = (payload: unknown) => {
      if (finished || clientClosed) return;
      try {
        res.write(`${JSON.stringify(payload)}\n`);
      } catch {
        clientClosed = true;
      }
    };

    send({ type: 'start' });
    try {
      const reply = await runChatStreaming(chatReq, (text) => send({ type: 'delta', text }), clientAbort.signal);
      send({ type: 'done', ...reply });
    } catch (err) {
      const mapped = getApiErrorStatus(err);
      send({ type: 'error', error: mapped.message, status: mapped.status });
    } finally {
      finished = true;
      try {
        res.end();
      } catch {
        // connection already closed
      }
    }
  });

  // 2) Level-Up Conversation Test Evaluation (Detailed Korean Praise + Weak Points)
  app.post('/api/evaluate', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const track = req.body?.track === 'soccer' ? 'soccer' : 'daily';
    const level = Math.min(4, Math.max(1, Number(req.body?.level) || 1));
    const voiceId = ALLOWED_VOICES.has(req.body?.voiceId) ? req.body.voiceId : 'Kore';
    const nickname = clampText(req.body?.nickname, 30) || 'Donghyun';
    const scenarioTitle = clampText(req.body?.scenarioTitle, 100) || 'Level Test';
    const history = sanitizeHistory(req.body?.history);

    if (history.filter((t) => t.role === 'student').length === 0) {
      res.status(400).json({ error: '최소 한 번 이상 영어로 대답한 뒤에 결과를 받을 수 있어요.' });
      return;
    }

    const voiceInfo = VOICE_PROFILES[voiceId] || VOICE_PROFILES.Kore;
    const transcript = history
      .map((turn) => `${turn.role === 'teacher' ? voiceInfo.name : nickname}: ${turn.text}`)
      .join('\n');

    const systemInstruction = [
      `You are ${voiceInfo.name}, a warm, deeply encouraging English teacher/coach evaluating a 6th-grade Korean youth soccer player (${nickname}) after a Level ${level} (${track === 'soccer' ? 'Soccer English' : 'Daily Life English'}) conversation test on "${scenarioTitle}".`,
      `Write all feedback sections in friendly, easy-to-understand Korean for an elementary 6th grader (avoid scary academic jargon).`,
      `Be generous and specific with praise about:`,
      `1. "praiseEffort": 구체적으로 어떤 노력(끝까지 답하려 한 태도, 질문 이해, 자신감 등)이 훌륭했는지 칭찬해 주세요.`,
      `2. "praiseGrowth": 대화 속에서 잘 사용한 영어 표현, 어휘, 문장 완성도 등 실력이 늘어난 부분을 콕 집어 칭찬해 주세요.`,
      `3. "weakSummary": 어떤 표현이나 문법/발화 부분을 어려워했고 보완하면 좋을지 쉽고 다정하게 정리해 주세요.`,
      `4. "weakFixes": 1~4 items formatted as "학생이 말하거나 아쉬웠던 표현 -> 더 자연스러운 영어 표현 (짧은 한국어 이유)"`,
      `5. "practicePhrases": 3 short, super useful English phrases to practice next, formatted as "English phrase — 한국어 뜻"`,
      `6. "teacherClosing": 따뜻한 영어 응원 한마디와 한국어 해석.`,
      `Set "passed" to true if the student communicated the main idea across turns (be encouraging: score >= 65 passes). If the student barely answered or had major misunderstandings, set passed=false with score 45-64 and super warm encouragement to retry.`,
      `Keep each section concise (1-2 sentences) and return valid JSON matching the schema.`,
    ].join('\n');

    try {
      const rawReport = await generateFastText({
        systemInstruction,
        promptText: `Here is the level test conversation transcript:\n\n${transcript}\n\nEvaluate ${nickname}'s performance now.`,
        schema: EVAL_SCHEMA,
        maxOutputTokens: EVAL_MAX_OUTPUT_TOKENS,
        timeoutMs: EVAL_REQUEST_TIMEOUT_MS,
      });

      const parsed = safeJsonParse(rawReport, {
        passed: true,
        score: 80,
        stars: 2,
        praiseEffort: '어려운 질문에도 포기하지 않고 끝까지 영어로 대답하려는 태도가 정말 멋졌어요!',
        praiseGrowth: '상대방의 말을 이해하고 핵심 단어를 잘 이어 말한 부분이 눈에 띄게 좋아졌어요.',
        weakSummary: '조금 더 긴 완전한 문장으로 답하는 연습을 하면 훨씬 자연스러워질 거예요.',
        weakFixes: ['짧은 단어로만 답하기 -> 완전한 한 문장으로 말해 보기 (예: Yes, I like soccer.)'],
        practicePhrases: [
          'Yes, I got it! — 네, 이해했어요!',
          'Can you say that again? — 다시 한번 말해 주실 수 있나요?',
          "Let's do our best! — 최선을 다해 봐요!",
        ],
        teacherClosing: "Great effort today! You're getting better every day. — 오늘 정말 수고했어요! 매일 더 좋아지고 있어요.",
      });

      const score = Math.min(100, Math.max(0, Math.round(Number(parsed.score) || 75)));
      const stars = Math.min(3, Math.max(1, Math.round(Number(parsed.stars) || (score >= 85 ? 3 : score >= 70 ? 2 : 1))));

      res.json({
        passed: Boolean(parsed.passed),
        score,
        stars,
        teacherName: voiceInfo.name,
        praiseEffort: clampText(parsed.praiseEffort, 580),
        praiseGrowth: clampText(parsed.praiseGrowth, 580),
        weakSummary: clampText(parsed.weakSummary, 780),
        weakFixes: Array.isArray(parsed.weakFixes)
          ? parsed.weakFixes.slice(0, 6).map((s: unknown) => clampText(s, 220)).filter(Boolean)
          : [],
        practicePhrases: Array.isArray(parsed.practicePhrases)
          ? parsed.practicePhrases.slice(0, 6).map((s: unknown) => clampText(s, 220)).filter(Boolean)
          : [],
        teacherClosing: clampText(parsed.teacherClosing, 380),
      });
    } catch (err) {
      const mapped = getApiErrorStatus(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 3) Gemini TTS Teacher / Coach Voice Playback (4 Selectable Voices)
  app.post('/api/tts', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const text = clampText(req.body?.text, 500);
    const voiceId = ALLOWED_VOICES.has(req.body?.voiceId) ? req.body.voiceId : 'Kore';
    const slow = Boolean(req.body?.slow);

    if (!text) {
      res.status(400).json({ error: '읽을 문장을 입력해 주세요.' });
      return;
    }

    const cacheKey = `${voiceId}:${slow ? 'slow' : 'normal'}:${text}`;
    const cached = ttsCache.get(cacheKey);
    if (cached) {
      res.setHeader('X-TTS-Cache', 'hit');
      res.json({
        audioBase64: cached.audioBase64,
        mimeType: cached.mimeType,
        voiceId,
      });
      return;
    }

    const voiceInfo = VOICE_PROFILES[voiceId] || VOICE_PROFILES.Kore;
    const style = slow
      ? `${voiceInfo.style}, speaking slowly and extra clearly for an English learner`
      : voiceInfo.style;

    try {
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text,
            annotations: [
              {
                type: 'speech_metadata',
                style,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'en-US',
              voice: voiceId,
            },
          ],
        },
        store: false,
      });

      const audioData = interaction.output_audio?.data;
      if (!audioData) {
        res.status(502).json({ error: '음성 데이터를 생성하지 못했어요.' });
        return;
      }

      ttsCache.set(cacheKey, { audioBase64: audioData, mimeType: 'audio/wav' });
      if (ttsCache.size > TTS_CACHE_MAX) {
        const oldestKey = ttsCache.keys().next().value;
        if (oldestKey) ttsCache.delete(oldestKey);
      }

      res.setHeader('X-TTS-Cache', 'miss');
      res.json({
        audioBase64: audioData,
        mimeType: 'audio/wav',
        voiceId,
      });
    } catch (err) {
      const mapped = getApiErrorStatus(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 4) Gemini Audio Transcription for Student Microphone Speech
  app.post('/api/transcribe', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const audioBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64 : '';
    const mimeType = clampText(req.body?.mimeType, 60) || 'audio/webm';

    if (!audioBase64 || audioBase64.length > 8_000_000) {
      res.status(400).json({ error: '녹음된 음성을 확인해 주세요.' });
      return;
    }

    try {
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: audioBase64,
            mime_type: mimeType,
          },
          {
            type: 'text',
            text: 'Transcribe the student speaking English accurately. Output only the spoken English text with simple punctuation. If nothing clear was spoken, output an empty string.',
          },
        ],
        store: false,
      });

      res.json({
        text: (interaction.output_text || '').trim(),
      });
    } catch (err) {
      const mapped = getApiErrorStatus(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // Mount Vite middleware in dev, static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GoalTalk server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
